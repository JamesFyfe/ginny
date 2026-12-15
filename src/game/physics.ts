/**
 * Rigid contacts for the helicopter.
 *
 * The flight model still integrates thrust and attitude in open air. Near the
 * ground, Rapier moves the body so every touching foot is pushed out at once.
 * Rocks use the convex hull of each mesh, with the same placement as the
 * rendered instances. The rover is a few boxes. The ground is a heightfield.
 */
import RAPIER from '@dimforge/rapier3d-compat'
import { rockAssets } from '../config/rocks.ts'
import { flightTuning, roverWheels } from '../config/tuning.ts'
import { modelFiles } from '../config/models.ts'
import type { ContactBody, Impact, SurfaceTuning } from './contact.ts'
import {
  bodyProbe,
  feet,
  footCenter,
  footRadius,
  legShafts,
  partSpecs,
  rotorProbeRadius,
  rotorProbes,
  type LegId,
  type ProbeId,
} from './craft.ts'
import { meshesFromGlb, readModel, type MeshCloud } from './glbMesh.ts'
import type { Obstacle } from './obstacles.ts'
import { eulerToQuat, eulerXYZToQuat, localToWorld, quatToEuler, type Quat } from './quat.ts'
import type { TerrainSampler } from './terrain.ts'
import { add, cross, dot, type Vec3 } from './vec.ts'

export type SolidAttitude = 'locked' | 'dynamic'

export type SpherePush = {
  normal: Vec3
  penetration: number
}

export type SolidWorld = {
  step(
    state: ContactBody,
    dt: number,
    tuning: SurfaceTuning,
    terrain: TerrainSampler,
    attitude: SolidAttitude,
  ): Impact
  settle(state: ContactBody, terrain: TerrainSampler, tuning: SurfaceTuning & { gravity: number }): void
  clearance(state: ContactBody, terrain: TerrainSampler): number
  footGaps(state: ContactBody, terrain: TerrainSampler): number[]
  signedDistance(point: Vec3): number
  pushSphere(center: Vec3, radius: number): SpherePush | null
  free(): void
}

type SurfaceId = 'ground' | 'rock' | 'rover'

type Hull = {
  vertices: Float32Array
  indices: Uint32Array
}

type DronePart = {
  name: string
  vertices: Float32Array
}

export type CollisionLibrary = {
  rocks: ReadonlyMap<string, Hull>
  drone: readonly DronePart[]
}

/** A few boxes around the body, belly, RTG and wheels. Not a mesh hull. */
const roverBoxes = [
  { x: 0, y: 0.55, z: 0.04, hx: 1.15, hy: 0.28, hz: 1.2 },
  { x: 0, y: 1.08, z: 0.14, hx: 0.8, hy: 0.42, hz: 1.05 },
  { x: 0, y: 1.16, z: 1.25, hx: 0.58, hy: 0.46, hz: 0.5 },
] as const

type CraftCollider = {
  collider: RAPIER.Collider
  probe: ProbeId
  part: string | null
}

type ProbeHit = {
  probe: ProbeId
  normal: Vec3
  penetration: number
  surface: SurfaceId
  point: Vec3
}

const groundExtent = 320
const groundSpacing = 1
const rotorNames = new Set(['rotor_upper', 'rotor_lower'])
const legNames = new Set<string>(['leg_01', 'leg_02', 'leg_03', 'leg_04'])

let started: Promise<void> | null = null
let libraryPromise: Promise<CollisionLibrary> | null = null

const heightCache = new WeakMap<
  TerrainSampler,
  { nrows: number; ncols: number; heights: Float32Array; scale: { x: number; y: number; z: number } }
>()

export function initRapier(): Promise<void> {
  started ??= RAPIER.init()
  return started
}

export function loadCollisionLibrary(): Promise<CollisionLibrary> {
  libraryPromise ??= initRapier().then(buildLibrary)
  return libraryPromise
}

export function createPrimitiveSolids(obstacles: readonly Obstacle[]): SolidWorld {
  return new Simulation(obstacles, null)
}

export function createMeshSolids(
  terrain: TerrainSampler,
  rocks: readonly {
    asset: number
    x: number
    z: number
    yaw: number
    tilt: number
    roll: number
    scale: number
    sink: number
  }[],
  assets: readonly { role: string; file?: string }[],
  rover: { x: number; z: number; yaw: number },
  library: CollisionLibrary,
): SolidWorld {
  return new Simulation([], { terrain, rocks, assets, rover, library })
}

class Simulation {
  private readonly world: RAPIER.World
  private readonly fixed: RAPIER.RigidBody
  private readonly craft: RAPIER.RigidBody
  private readonly craftColliders: CraftCollider[]
  private readonly surfaces = new Map<number, SurfaceId>()
  private ground: RAPIER.Collider | null = null
  private groundSampler: TerrainSampler | null = null
  private mass = -1
  private inertia = -1
  private friction = -1

  constructor(
    primitives: readonly Obstacle[],
    meshes: {
      terrain: TerrainSampler
      rocks: readonly {
        asset: number
        x: number
        z: number
        yaw: number
        tilt: number
        roll: number
        scale: number
        sink: number
      }[]
      assets: readonly { role: string; file?: string }[]
      rover: { x: number; z: number; yaw: number }
      library: CollisionLibrary
    } | null,
  ) {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
    world.numSolverIterations = 8
    world.numInternalPgsIterations = 2
    world.maxCcdSubsteps = 3
    world.integrationParameters.contact_natural_frequency = 60
    world.integrationParameters.normalizedAllowedLinearError = 0.0004
    world.integrationParameters.normalizedPredictionDistance = 0.006
    this.world = world
    this.fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    this.craft = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setLinearDamping(0)
        .setAngularDamping(0)
        .setAdditionalSolverIterations(6),
    )
    this.craftColliders = []
    if (meshes) {
      this.addMeshWorld(meshes)
      this.addDrone(meshes.library.drone)
    } else {
      this.addObstacles(primitives)
      this.addPrimitiveDrone()
    }
    this.syncMass(flightTuning)
    this.refresh()
  }

  step(
    state: ContactBody,
    dt: number,
    tuning: SurfaceTuning,
    terrain: TerrainSampler,
    attitude: SolidAttitude,
  ): Impact {
    this.ensureGround(terrain)
    this.syncMass(tuning)
    this.syncFriction(tuning)
    this.syncCraft(state)
    const held = {
      orientation: { ...state.orientation },
      pitch: state.pitch,
      yaw: state.yaw,
      roll: state.roll,
    }
    this.writePose(state, attitude === 'dynamic' ? state.spin : { x: 0, y: 0, z: 0 })
    const incoming = { ...state.velocity }
    const incomingSpin = attitude === 'dynamic' ? { ...state.spin } : { x: 0, y: 0, z: 0 }
    const probes = this.measureProbes(state)
    this.world.timestep = dt
    this.world.step()
    this.readPose(state)
    const impact = this.collectImpact(state, probes, incoming, incomingSpin)
    if (attitude === 'locked' && impact.contacts === 0) {
      state.orientation = held.orientation
      state.pitch = held.pitch
      state.yaw = held.yaw
      state.roll = held.roll
      state.spin = { x: 0, y: 0, z: 0 }
      this.craft.setRotation(held.orientation, false)
      this.craft.setAngvel({ x: 0, y: 0, z: 0 }, false)
    }
    return impact
  }

  settle(state: ContactBody, terrain: TerrainSampler, tuning: SurfaceTuning & { gravity: number }): void {
    this.ensureGround(terrain)
    this.syncMass(tuning)
    this.syncFriction(tuning)
    this.syncCraft(state)
    const gaps = this.footGapList(state)
    const resting = gaps.length > 0 && gaps.every((gap) => gap > -0.006 && gap < 0.008)
    if (resting) {
      this.writePose(state, { x: 0, y: 0, z: 0 })
      state.velocity = { x: 0, y: 0, z: 0 }
      state.spin = { x: 0, y: 0, z: 0 }
      return
    }
    this.writePose(state, { x: 0, y: 0, z: 0 })
    this.craft.setEnabledRotations(true, false, true, true)
    this.world.gravity = { x: 0, y: -tuning.gravity, z: 0 }
    this.world.timestep = 1 / 60
    for (let step = 0; step < 16; step += 1) {
      this.world.step()
      const velocity = this.craft.linvel()
      const spin = this.craft.angvel()
      if (
        step > 3 &&
        Math.hypot(velocity.x, velocity.y, velocity.z) < 0.04 &&
        Math.hypot(spin.x, spin.y, spin.z) < 0.08
      ) {
        break
      }
    }
    this.world.gravity = { x: 0, y: 0, z: 0 }
    this.craft.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.craft.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.craft.setEnabledRotations(true, true, true, true)
    this.readPose(state)
    state.velocity = { x: 0, y: 0, z: 0 }
    state.spin = { x: 0, y: 0, z: 0 }
  }

  clearance(state: ContactBody, terrain: TerrainSampler): number {
    this.ensureGround(terrain)
    const gaps = this.footGapList(state)
    if (gaps.length === 0) return 1
    return Math.min(...gaps)
  }

  footGaps(state: ContactBody, terrain: TerrainSampler): number[] {
    this.ensureGround(terrain)
    return feet.map((foot) => this.gapUnder(localToWorld(state.position, state.orientation, footCenter(foot.at)), footRadius))
  }

  signedDistance(point: Vec3): number {
    const projection = this.world.projectPoint(point, true, undefined, undefined, undefined, this.craft)
    if (!projection) return Number.POSITIVE_INFINITY
    const distance = Math.hypot(
      point.x - projection.point.x,
      point.y - projection.point.y,
      point.z - projection.point.z,
    )
    return projection.isInside ? -distance : distance
  }

  pushSphere(center: Vec3, radius: number): SpherePush | null {
    const hit = this.projectSphere(center, radius)
    if (!hit) return null
    return { normal: hit.normal, penetration: hit.penetration }
  }

  free(): void {
    this.world.free()
  }

  private addObstacles(obstacles: readonly Obstacle[]) {
    for (const obstacle of obstacles) {
      const desc =
        obstacle.kind === 'sphere'
          ? RAPIER.ColliderDesc.ball(obstacle.radius).setTranslation(obstacle.x, obstacle.y, obstacle.z)
          : RAPIER.ColliderDesc.cuboid(obstacle.hx, obstacle.hy, obstacle.hz)
              .setTranslation(obstacle.cx, obstacle.cy, obstacle.cz)
              .setRotation(eulerToQuat(0, obstacle.yaw, 0))
      this.track(desc, obstacle.surface)
    }
  }

  private addMeshWorld(meshes: {
    terrain: TerrainSampler
    rocks: readonly {
      asset: number
      x: number
      z: number
      yaw: number
      tilt: number
      roll: number
      scale: number
      sink: number
    }[]
    assets: readonly { role: string; file?: string }[]
    rover: { x: number; z: number; yaw: number }
    library: CollisionLibrary
  }) {
    for (const rock of meshes.rocks) {
      const asset = meshes.assets[rock.asset]
      if (!asset?.file || asset.role === 'pebble') continue
      const hull = meshes.library.rocks.get(asset.file)
      if (!hull) continue
      const scaled = scaleHull(hull, rock.scale)
      const desc = RAPIER.ColliderDesc.convexMesh(scaled.vertices, scaled.indices)
      if (!desc) continue
      const ground = meshes.terrain.height(rock.x, rock.z)
      desc
        .setTranslation(rock.x, ground - rock.sink, rock.z)
        .setRotation(eulerXYZToQuat(rock.tilt, rock.yaw, rock.roll))
      this.track(desc, 'rock')
    }
    const roverBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(meshes.rover.x, meshes.terrain.height(meshes.rover.x, meshes.rover.z), meshes.rover.z)
        .setRotation(eulerToQuat(0, meshes.rover.yaw, 0)),
    )
    const addRover = (desc: RAPIER.ColliderDesc) => {
      const collider = this.world.createCollider(surfaceDesc(desc), roverBody)
      this.surfaces.set(collider.handle, 'rover')
    }
    for (const box of roverBoxes) {
      addRover(RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz).setTranslation(box.x, box.y, box.z))
    }
    for (const wheel of roverWheels) {
      addRover(RAPIER.ColliderDesc.cuboid(0.19, 0.26, 0.28).setTranslation(wheel.x, 0.26, wheel.z))
    }
  }

  private addPrimitiveDrone() {
    for (const foot of feet) {
      const center = footCenter(foot.at)
      this.addCraft(
        RAPIER.ColliderDesc.ball(footRadius).setTranslation(center.x, center.y, center.z),
        foot.id,
        foot.id,
      )
    }
    for (const foot of feet) {
      const spec = partSpecs[foot.id]
      this.addSegment(spec.origin, footCenter(foot.at), 0.014, foot.id, foot.id)
    }
    this.addCraft(
      RAPIER.ColliderDesc.ball(bodyProbe.radius).setTranslation(
        bodyProbe.local.x,
        bodyProbe.local.y,
        bodyProbe.local.z,
      ),
      'body',
      'body',
    )
    this.addRotor('rotor_upper', 0.42, 0.62, 0.035)
    this.addRotor('rotor_lower', 0.32, 0.62, 0.035)
  }

  private addDrone(parts: readonly DronePart[]) {
    for (const part of parts) {
      if (rotorNames.has(part.name)) {
        const disc = rotorDisc(part.vertices)
        this.addRotor(part.name as 'rotor_upper' | 'rotor_lower', disc.y, disc.radius, disc.halfHeight)
        continue
      }
      const hull = bakeHull(part.vertices)
      if (!hull) continue
      const desc = RAPIER.ColliderDesc.convexMesh(hull.vertices, hull.indices)
      if (!desc) continue
      const probe: ProbeId = legNames.has(part.name) ? (part.name as LegId) : 'body'
      this.addCraft(desc, probe, part.name)
    }
  }

  private addRotor(id: 'rotor_upper' | 'rotor_lower', y: number, radius: number, halfHeight: number) {
    this.addCraft(RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(0, y, 0), id, id)
  }

  private addSegment(from: Vec3, to: Vec3, radius: number, probe: ProbeId, part: string) {
    const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
    const span = Math.hypot(delta.x, delta.y, delta.z)
    const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 }
    if (span <= radius * 2.2) {
      this.addCraft(RAPIER.ColliderDesc.ball(radius).setTranslation(center.x, center.y, center.z), probe, part)
      return
    }
    const half = Math.max(0.001, span / 2 - radius)
    this.addCraft(
      RAPIER.ColliderDesc.capsule(half, radius)
        .setTranslation(center.x, center.y, center.z)
        .setRotation(quatFromY(delta)),
      probe,
      part,
    )
  }

  private addCraft(desc: RAPIER.ColliderDesc, probe: ProbeId, part: string) {
    const collider = this.world.createCollider(surfaceDesc(desc), this.craft)
    this.craftColliders.push({ collider, probe, part })
  }

  private track(desc: RAPIER.ColliderDesc, surface: SurfaceId) {
    const collider = this.world.createCollider(surfaceDesc(desc), this.fixed)
    this.surfaces.set(collider.handle, surface)
  }

  private ensureGround(terrain: TerrainSampler) {
    if (this.groundSampler === terrain) return
    if (this.ground) {
      this.surfaces.delete(this.ground.handle)
      this.world.removeCollider(this.ground, false)
      this.ground = null
    }
    const field = groundField(terrain)
    const desc = RAPIER.ColliderDesc.heightfield(field.nrows, field.ncols, field.heights, field.scale)
    this.ground = this.world.createCollider(surfaceDesc(desc).setRestitution(0), this.fixed)
    this.surfaces.set(this.ground.handle, 'ground')
    this.groundSampler = terrain
    this.refresh()
  }

  private refresh() {
    const enabled = this.craft.isEnabled()
    this.craft.setEnabled(false)
    const dt = this.world.timestep
    this.world.timestep = 1 / 120
    this.world.step()
    this.world.timestep = dt
    this.craft.setEnabled(enabled)
  }

  private syncMass(tuning: SurfaceTuning) {
    if (this.mass === tuning.mass && this.inertia === tuning.inertia) return
    this.craft.setAdditionalMassProperties(
      tuning.mass,
      { x: 0, y: 0.2, z: 0 },
      { x: tuning.inertia, y: tuning.inertia * 1.15, z: tuning.inertia },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    )
    this.mass = tuning.mass
    this.inertia = tuning.inertia
  }

  private syncFriction(tuning: SurfaceTuning) {
    if (this.friction === tuning.contactFriction) return
    for (const part of this.craftColliders) {
      part.collider.setFriction(tuning.contactFriction)
      part.collider.setRestitution(tuning.contactRestitution)
    }
    this.friction = tuning.contactFriction
  }

  private syncCraft(state: ContactBody) {
    const broken = new Set(state.damage.brokenLegs)
    const loose = new Set(state.damage.debris.map((piece) => piece.part))
    for (const part of this.craftColliders) {
      const shed = part.part !== null && loose.has(part.part as (typeof state.damage.debris)[number]['part'])
      const snapped = legNames.has(part.probe) && broken.has(part.probe as LegId)
      part.collider.setEnabled(!state.damage.apart && !shed && !snapped)
    }
  }

  private writePose(state: ContactBody, spin: Vec3) {
    this.craft.setTranslation(state.position, true)
    this.craft.setRotation(state.orientation, true)
    this.craft.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.craft.setAngvel(spin, true)
    this.craft.setLinvel(state.velocity, true)
  }

  private readPose(state: ContactBody) {
    const translation = this.craft.translation()
    const rotation = this.craft.rotation()
    const velocity = this.craft.linvel()
    const spin = this.craft.angvel()
    state.position = { x: translation.x, y: translation.y, z: translation.z }
    state.velocity = { x: velocity.x, y: velocity.y, z: velocity.z }
    state.spin = { x: spin.x, y: spin.y, z: spin.z }
    state.orientation = { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }
    const euler = quatToEuler(state.orientation)
    state.pitch = euler.pitch
    state.yaw = euler.yaw
    state.roll = euler.roll
  }

  private measureProbes(state: ContactBody): ProbeHit[] {
    if (state.damage.apart) return []
    const hits: ProbeHit[] = []
    const broken = new Set(state.damage.brokenLegs)
    const loose = new Set(state.damage.debris.map((piece) => piece.part))
    for (const foot of feet) {
      if (broken.has(foot.id) || loose.has(foot.id)) continue
      const hit = this.projectSphere(localToWorld(state.position, state.orientation, footCenter(foot.at)), footRadius)
      if (hit) hits.push({ ...hit, probe: foot.id })
    }
    for (const shaft of legShafts) {
      if (broken.has(shaft.id) || loose.has(shaft.id)) continue
      const hit = this.projectSphere(localToWorld(state.position, state.orientation, shaft.at), shaft.radius)
      if (hit) hits.push({ ...hit, probe: shaft.id })
    }
    if (!loose.has('body')) {
      const hit = this.projectSphere(localToWorld(state.position, state.orientation, bodyProbe.local), bodyProbe.radius)
      if (hit) hits.push({ ...hit, probe: 'body' })
    }
    for (const probe of rotorProbes) {
      if (loose.has(probe.id)) continue
      const hit = this.projectSphere(localToWorld(state.position, state.orientation, probe.at), rotorProbeRadius)
      if (hit) hits.push({ ...hit, probe: probe.id })
    }
    return hits
  }

  private projectSphere(center: Vec3, radius: number): Omit<ProbeHit, 'probe'> | null {
    const projection = this.world.projectPoint(center, true, undefined, undefined, undefined, this.craft)
    if (!projection) return null
    const surface = this.surfaces.get(projection.collider.handle)
    if (!surface) return null
    const offset = {
      x: center.x - projection.point.x,
      y: center.y - projection.point.y,
      z: center.z - projection.point.z,
    }
    const distance = Math.hypot(offset.x, offset.y, offset.z)
    const point = { x: projection.point.x, y: projection.point.y, z: projection.point.z }
    if (projection.isInside) {
      const normal =
        distance > 1e-5
          ? { x: -offset.x / distance, y: -offset.y / distance, z: -offset.z / distance }
          : { x: 0, y: 1, z: 0 }
      return { normal, penetration: radius + distance, surface, point }
    }
    if (distance >= radius || distance < 1e-6) return null
    return {
      normal: { x: offset.x / distance, y: offset.y / distance, z: offset.z / distance },
      penetration: radius - distance,
      surface,
      point,
    }
  }

  private collectImpact(
    state: ContactBody,
    probes: readonly ProbeHit[],
    velocity: Vec3,
    spin: Vec3,
  ): Impact {
    const impact = blankImpact(Math.hypot(velocity.x, velocity.z))
    let bestClose = 0
    const note = (hit: ProbeHit, closing: number, friction: number) => {
      impact.contacts += 1
      const previousClose = impact.closing[hit.probe] ?? 0
      if (closing > previousClose) impact.closing[hit.probe] = closing
      const sunk = impact.penetration[hit.probe] ?? 0
      if (hit.penetration > sunk) impact.penetration[hit.probe] = hit.penetration
      if (isSolid(hit.surface, hit.normal.y)) {
        const solid = impact.solidPenetration[hit.probe] ?? 0
        if (hit.penetration > solid) impact.solidPenetration[hit.probe] = hit.penetration
        if (impact.solidCause === 'none' || hit.surface === 'rover') impact.solidCause = hit.surface
      }
      if (friction > 0) impact.friction[hit.probe] = (impact.friction[hit.probe] ?? 0) + friction
      if (closing > bestClose) {
        bestClose = closing
        impact.cause = hit.surface
      }
    }
    for (const hit of probes) note(hit, closingSpeed(state.position, velocity, spin, hit.point, hit.normal), 0)

    for (const part of this.craftColliders) {
      if (!part.collider.isEnabled()) continue
      this.world.contactPairsWith(part.collider, (other) => {
        const surface = this.surfaces.get(other.handle)
        if (!surface) return
        this.world.contactPair(part.collider, other, (manifold, flipped) => {
          const raw = manifold.normal()
          const normal = flipped
            ? { x: raw.x, y: raw.y, z: raw.z }
            : { x: -raw.x, y: -raw.y, z: -raw.z }
          const count = manifold.numContacts()
          for (let index = 0; index < count; index += 1) {
            const distance = manifold.contactDist(index)
            if (distance > 0.02) continue
            const tangent = Math.hypot(
              manifold.contactTangentImpulseX(index),
              manifold.contactTangentImpulseY(index),
            )
            const slip = pointSpeed(state.position, velocity, spin, state.position, normal)
            note(
              {
                probe: part.probe,
                normal,
                penetration: Math.max(0, -distance),
                surface,
                point: state.position,
              },
              closingSpeed(state.position, velocity, spin, state.position, normal),
              slip > 1 ? Math.min(0.08, tangent) : 0,
            )
          }
        })
      })
    }
    impact.supportingFeet = this.footGapList(state).filter((gap) => gap < 0.03).length
    if (impact.contacts === 0) impact.cause = 'ground'
    return impact
  }

  private footGapList(state: ContactBody): number[] {
    if (state.damage.apart) return []
    const broken = new Set(state.damage.brokenLegs)
    const loose = new Set(state.damage.debris.map((piece) => piece.part))
    const gaps: number[] = []
    for (const foot of feet) {
      if (broken.has(foot.id) || loose.has(foot.id)) continue
      const center = localToWorld(state.position, state.orientation, footCenter(foot.at))
      gaps.push(this.gapUnder(center, footRadius))
    }
    return gaps
  }

  private gapUnder(center: Vec3, radius: number): number {
    const origin = { x: center.x, y: center.y + 2.5, z: center.z }
    const hit = this.world.castRay(
      new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 }),
      6,
      true,
      undefined,
      undefined,
      undefined,
      this.craft,
    )
    if (!hit) return center.y - radius
    return center.y - radius - (origin.y - hit.timeOfImpact)
  }
}

function surfaceDesc(desc: RAPIER.ColliderDesc): RAPIER.ColliderDesc {
  return desc
    .setFriction(flightTuning.contactFriction)
    .setRestitution(flightTuning.contactRestitution)
    .setDensity(0)
}

function blankImpact(slide: number): Impact {
  return {
    stop: {},
    friction: {},
    closing: {},
    penetration: {},
    solidPenetration: {},
    slide,
    cause: 'ground',
    solidCause: 'none',
    supportingFeet: 0,
    contacts: 0,
  }
}

function isSolid(surface: SurfaceId, normalY: number): boolean {
  if (surface === 'ground') return false
  if (surface === 'rover') return true
  return normalY <= 0.72
}

function closingSpeed(origin: Vec3, velocity: Vec3, spin: Vec3, point: Vec3, normal: Vec3): number {
  return Math.max(0, -dot(pointSpeedVector(origin, velocity, spin, point), normal))
}

function pointSpeed(origin: Vec3, velocity: Vec3, spin: Vec3, point: Vec3, normal: Vec3): number {
  const speed = pointSpeedVector(origin, velocity, spin, point)
  const along = dot(speed, normal)
  return Math.hypot(speed.x - normal.x * along, speed.y - normal.y * along, speed.z - normal.z * along)
}

function pointSpeedVector(origin: Vec3, velocity: Vec3, spin: Vec3, point: Vec3): Vec3 {
  return add(velocity, cross(spin, { x: point.x - origin.x, y: point.y - origin.y, z: point.z - origin.z }))
}

function quatFromY(dir: Vec3): Quat {
  const span = Math.hypot(dir.x, dir.y, dir.z)
  if (span < 1e-6) return { x: 0, y: 0, z: 0, w: 1 }
  const y = dir.y / span
  if (y > 0.99999) return { x: 0, y: 0, z: 0, w: 1 }
  if (y < -0.99999) return { x: 1, y: 0, z: 0, w: 0 }
  const axis = { x: dir.z / span, y: 0, z: -dir.x / span }
  const axisSpan = Math.hypot(axis.x, axis.z) || 1
  const sine = Math.sqrt((1 - y) / 2)
  return {
    x: (axis.x / axisSpan) * sine,
    y: 0,
    z: (axis.z / axisSpan) * sine,
    w: Math.sqrt((1 + y) / 2),
  }
}

function groundField(terrain: TerrainSampler) {
  const cached = heightCache.get(terrain)
  if (cached) return cached
  // Rapier counts cells, and the height sample at column c, row r is stored at c * (nrows + 1) + r.
  const segments = Math.round((groundExtent * 2) / groundSpacing)
  const points = segments + 1
  const heights = new Float32Array(points * points)
  const span = segments * groundSpacing
  const origin = -span / 2
  for (let col = 0; col < points; col += 1) {
    const x = origin + col * groundSpacing
    for (let row = 0; row < points; row += 1) {
      heights[col * points + row] = terrain.height(x, origin + row * groundSpacing)
    }
  }
  const field = { nrows: segments, ncols: segments, heights, scale: { x: span, y: 1, z: span } }
  heightCache.set(terrain, field)
  return field
}

function scaleHull(hull: Hull, scale: number): Hull {
  if (Math.abs(scale - 1) < 1e-6) return hull
  const vertices = new Float32Array(hull.vertices.length)
  for (let index = 0; index < vertices.length; index += 1) vertices[index] = hull.vertices[index] * scale
  return { vertices, indices: hull.indices }
}

function rotorDisc(vertices: Float32Array): { y: number; radius: number; halfHeight: number } {
  let minY = Infinity
  let maxY = -Infinity
  let radius = 0
  for (let index = 0; index < vertices.length; index += 3) {
    minY = Math.min(minY, vertices[index + 1])
    maxY = Math.max(maxY, vertices[index + 1])
    radius = Math.max(radius, Math.hypot(vertices[index], vertices[index + 2]))
  }
  return {
    y: (minY + maxY) / 2,
    radius: Math.max(0.2, radius),
    halfHeight: Math.max(0.012, (maxY - minY) / 2),
  }
}

async function buildLibrary(): Promise<CollisionLibrary> {
  const rocks = new Map<string, Hull>()
  for (const asset of rockAssets) {
    if (asset.role === 'pebble') continue
    const clouds = meshesFromGlb(await readModel(asset.file))
    const hull = bakeHull(mergeClouds(clouds))
    if (hull) rocks.set(asset.file, hull)
  }
  const drone = meshesFromGlb(await readModel(modelFiles.ingenuity), [
    'leg_01',
    'leg_02',
    'leg_03',
    'leg_04',
    'rotor_upper',
    'rotor_lower',
    'solar_panel',
    'parts_01',
    'parts_02',
    'body',
  ]).map((cloud) => ({ name: cloud.name, vertices: cloud.vertices }))
  return { rocks, drone }
}

function mergeClouds(clouds: readonly MeshCloud[]): Float32Array {
  let count = 0
  for (const cloud of clouds) count += cloud.vertices.length
  const merged = new Float32Array(count)
  let offset = 0
  for (const cloud of clouds) {
    merged.set(cloud.vertices, offset)
    offset += cloud.vertices.length
  }
  return merged
}

function bakeHull(points: Float32Array): Hull | null {
  const decimated = limitPoints(points)
  if (decimated.length < 12) return null
  const desc = RAPIER.ColliderDesc.convexHull(decimated)
  if (!desc) return null
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  const collider = world.createCollider(desc, body)
  const vertices = new Float32Array(collider.vertices())
  const rawIndices = collider.indices()
  const indices = rawIndices ? new Uint32Array(rawIndices) : new Uint32Array()
  world.free()
  if (vertices.length < 12 || indices.length < 3) return null
  return { vertices, indices }
}

function limitPoints(points: Float32Array): Float32Array {
  let spacing = 0.008
  let decimated = decimate(points, spacing)
  while (decimated.length / 3 > 800 && spacing < 0.06) {
    spacing *= 1.55
    decimated = decimate(points, spacing)
  }
  return decimated
}

function decimate(points: Float32Array, spacing: number): Float32Array {
  const seen = new Set<string>()
  const kept: number[] = []
  const inverse = 1 / spacing
  for (let index = 0; index < points.length; index += 3) {
    const key = `${Math.round(points[index] * inverse)},${Math.round(points[index + 1] * inverse)},${Math.round(points[index + 2] * inverse)}`
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(points[index], points[index + 1], points[index + 2])
  }
  return Float32Array.from(kept)
}
