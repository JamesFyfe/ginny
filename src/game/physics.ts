/**
 * Rigid contacts for the helicopter.
 *
 * The flight model still integrates thrust and attitude in open air. Near the
 * ground, Rapier moves the body so every touching foot is pushed out at once.
 * Rocks use the convex hull of each mesh, with the same placement as the
 * rendered instances. The rover is a few boxes. The ground is heightfield tiles,
 * loaded around the craft as it flies and dropped once it is well clear.
 */
import RAPIER from '@dimforge/rapier3d-compat'
import { rockAssets } from '../config/rocks.ts'
import { flightTuning, roverWheels } from '../config/tuning.ts'
import { padRideTuning, roverPadTuning } from '../config/rover.ts'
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
import { heightTile, tileKey, tilesAround, tileSize } from './heightTiles.ts'
import type { RockMesh } from './tube.ts'
import type { Obstacle } from './obstacles.ts'
import { eulerToQuat, localToWorld, quatToEuler, type Quat } from './quat.ts'
import { rockOrientation } from './rocks.ts'
import { carryWithRover, onRoverPad, overRoverPad, padCentre, type RoverBody } from './roverPad.ts'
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
  /** Moves the rover's body as it drives. No-op in a world without the rover. */
  setRover(position: Vec3, orientation: Quat): void
  /**
   * Ginny standing (or touching down) on Percy's deck pad rides with it: moves her by
   * however far the rover has moved and turned since the last call. In the air just over
   * it, she is moved along but not turned. Call once a step of `dt` seconds, before
   * anything else moves her. Returns the pad's velocity over the ground, m/s, or null when
   * she is not with it; in the air, take it off her own velocity for the step.
   */
  carry(state: ContactBody & { airborne: boolean; touching: boolean; crashed: boolean }, dt: number): { x: number; z: number } | null
  /**
   * Percy's deck pad is open (padDeploy.ts): only then is it there to land on. Folded
   * away, its collision is off and the deck below is what she meets. Starts open.
   */
  setPadOpen(open: boolean): void
  /** The meteorite has hit (crater.ts): its rim is there to land on. Starts gone. */
  setCrater(there: boolean): void
  /** The first surface straight down from `from`, within `depth` metres, or null. For finding free ground (unstick.ts). */
  surfaceUnder(from: Vec3, depth: number, terrain: TerrainSampler): { y: number; surface: SurfaceId } | null
  /**
   * Nothing at all, ground included, inside a cylinder of `radius` standing over `base`, from
   * `bottom` to `top` metres up. It leans as `lean` does, or stands upright.
   */
  columnClear(base: Vec3, bottom: number, top: number, radius: number, terrain: TerrainSampler, lean?: Quat): boolean
  /** The point is below the ground, or in the rock over the lava tube: straight up, the first thing is the ground's underside. */
  underground(point: Vec3, terrain: TerrainSampler): boolean
  /** The middle of a part of her (body, blade tip, strut) is inside a rock or Percy. Touching one is not. */
  embedded(state: ContactBody, terrain: TerrainSampler): boolean
  free(): void
}

/** `pad` is Ginny's landing pad on Percy's deck: its top lands like the ground, its sides are Percy. */
export type SurfaceId = 'ground' | 'rock' | 'rover' | 'pad'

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

/**
 * A few boxes around the body, belly, RTG and wheels, and the standing mast with its head (wide
 * enough for any way the head turns). Not a mesh hull. The pad is its own block.
 */
const roverBoxes = [
  { x: 0, y: 0.55, z: 0.04, hx: 1.15, hy: 0.28, hz: 1.2 },
  { x: 0, y: 1.08, z: 0.14, hx: 0.8, hy: 0.42, hz: 1.05 },
  { x: 0, y: 1.16, z: 1.25, hx: 0.58, hy: 0.46, hz: 0.5 },
  { x: 0.55, y: 1.65, z: -0.72, hx: 0.08, hy: 0.18, hz: 0.08 },
  { x: 0.56, y: 2.0, z: -0.72, hx: 0.32, hy: 0.2, hz: 0.32 },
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

/** Ground tiles within this many metres of the craft are always loaded. */
const groundReach = 24
/** Loaded tiles farther than this from the craft are dropped. Wider than the reach so edges do not churn. */
const groundKeep = tileSize * 1.5
/**
 * Rock colliders stream in cells much smaller than the ground tiles. A tile holds over a
 * thousand rocks, and building their hulls together dropped several frames at each crossing.
 */
export const rockCellSize = 8
/** Rock cells within this many metres of the craft are always loaded. */
const rockReach = 16
/** In flight, cells this near are built at once and the rest within rockReach one at a time, this many steps apart. */
const rockNow = 8
const rockEvery = 4
/** Rock cells whose centre is farther than this are dropped. Wider than the reach so edges do not churn. */
const rockKeep = rockReach + rockCellSize * 1.5
/** A question about a place this near the last one loaded needs no more loading: well inside rockReach. */
const queryReach = rockReach * 0.6
/** The same while cells further out are still to be built. */
const queryNow = rockNow * 0.4
const rotorNames = new Set(['rotor_upper', 'rotor_lower'])
const legNames = new Set<string>(['leg_01', 'leg_02', 'leg_03', 'leg_04'])
/** How far up `underground` looks: more rock than there is over any part of the lava tube. */
const undergroundReach = 120
const identityRotation = { x: 0, y: 0, z: 0, w: 1 }
const probeBalls = new Map<number, RAPIER.Ball>()

function probeBall(radius: number): RAPIER.Ball {
  let ball = probeBalls.get(radius)
  if (!ball) {
    ball = new RAPIER.Ball(radius)
    probeBalls.set(radius, ball)
  }
  return ball
}

let started: Promise<void> | null = null
let libraryPromise: Promise<CollisionLibrary> | null = null

export function initRapier(): Promise<void> {
  started ??= RAPIER.init()
  return started
}

export function loadCollisionLibrary(): Promise<CollisionLibrary> {
  libraryPromise ??= initRapier().then(buildLibrary)
  return libraryPromise
}

type FixedShape = Obstacle | (RockMesh & { kind: 'mesh'; surface: SurfaceId; /** Not there until setCrater. */ crater?: boolean })

export function createPrimitiveSolids(obstacles: readonly FixedShape[]): SolidWorld {
  return new Simulation(obstacles, null)
}

/** One rock as the scatter places it. */
export type RockPlacement = {
  asset: number
  x: number
  z: number
  yaw: number
  tilt: number
  roll: number
  scale: number
  sink: number
}

/** Rocks inside a rectangle, max edges exclusive. Called as cells stream in around the craft. */
export type RockSource = (bounds: { minX: number; maxX: number; minZ: number; maxZ: number }) => readonly RockPlacement[]

/**
 * `rocks` is either a fixed list, all built now, or a source the world reads one
 * small cell at a time as the craft moves.
 */
export function createMeshSolids(
  terrain: TerrainSampler,
  rocks: readonly RockPlacement[] | RockSource,
  assets: readonly { role: string; file?: string; radius?: number }[],
  rover: { x: number; z: number; yaw: number },
  library: CollisionLibrary,
  /** Fixed surfaces beside the ground and rocks, such as the lava tube's roof. */
  fixed: readonly FixedShape[] = [],
): SolidWorld {
  return new Simulation(fixed, { terrain, rocks, assets, rover, library })
}

class Simulation {
  private readonly world: RAPIER.World
  private readonly fixed: RAPIER.RigidBody
  private readonly craft: RAPIER.RigidBody
  private readonly craftColliders: CraftCollider[]
  private roverBody: RAPIER.RigidBody | null = null
  private padCollider: RAPIER.Collider | null = null
  private crater: RAPIER.Collider | null = null
  /** The rover's body as last placed, and as it was when Ginny was last carried. */
  private roverNow: RoverBody | null = null
  private roverCarried: RoverBody | null = null
  /** The pad's velocity over the ground, m/s, and the time since Percy last moved, s. */
  private padVelocity = { x: 0, z: 0 }
  private sincePadMoved = 0
  private readonly surfaces = new Map<number, SurfaceId>()
  private readonly ground = new Map<string, RAPIER.Collider>()
  /** Rock colliders per rock cell, streamed around the craft when the rocks come from a source. */
  private readonly rockCells = new Map<string, { tx: number; tz: number; colliders: RAPIER.Collider[] }>()
  private rockSource: {
    read: RockSource
    terrain: TerrainSampler
    assets: readonly { role: string; file?: string; radius?: number }[]
    library: CollisionLibrary
  } | null = null
  private groundSampler: TerrainSampler | null = null
  /** The rover has moved since the world last stepped, so shape queries would still find it at the old place. */
  private roverStale = false
  /** Where the ground and rocks were last loaded round. */
  private loadedAt: { x: number; z: number; reach: number } | null = null
  /** Steps since a rock cell further out was last built. */
  private rockWait = 0
  private mass = -1
  private inertia = -1
  private friction = -1
  private legFriction = -1

  constructor(
    primitives: readonly FixedShape[],
    meshes: {
      terrain: TerrainSampler
      rocks: readonly RockPlacement[] | RockSource
      assets: readonly { role: string; file?: string; radius?: number }[]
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
      this.addObstacles(primitives)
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
    this.rockWait += 1
    this.ensureGround(terrain, state.position, true)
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
    this.roverStale = false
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
    this.ensureGround(terrain, state.position)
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
    this.ensureGround(terrain, state.position, true)
    const gaps = this.footGapList(state)
    if (gaps.length === 0) return 1
    return Math.min(...gaps)
  }

  footGaps(state: ContactBody, terrain: TerrainSampler): number[] {
    this.ensureGround(terrain, state.position, true)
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

  setRover(position: Vec3, orientation: Quat): void {
    if (!this.roverBody) return
    // Kinematic, moved a few millimetres a frame: a teleport each change is enough. The next
    // kinematic pose too, or the next step slides its colliders back toward a stale one.
    this.roverBody.setTranslation(position, true)
    this.roverBody.setRotation(orientation, true)
    this.roverBody.setNextKinematicTranslation(position)
    this.roverBody.setNextKinematicRotation(orientation)
    // Queries before the next step (probes, foot gaps) must see it where it now is.
    this.world.propagateModifiedBodyPositionsToColliders()
    this.roverStale = true
    this.roverNow = { position: { ...position }, orientation: { ...orientation } }
    // The first placement is where it starts, not a move to carry her through.
    this.roverCarried ??= this.roverNow
  }

  carry(state: ContactBody & { airborne: boolean; touching: boolean; crashed: boolean }, dt: number): { x: number; z: number } | null {
    const from = this.roverCarried
    const to = this.roverNow
    if (!from || !to) return null
    this.roverCarried = to
    const driving = this.trackPad(from, to, dt)
    if (state.crashed) {
      this.padVelocity = { x: 0, z: 0 }
      return null
    }
    const free = state.airborne && !state.touching
    if (!(free ? overRoverPad(from, state.position) : onRoverPad(from, state.position))) return null
    if (from === to) return this.padVelocity
    const moved = carryWithRover(state, from, to)
    if (free) {
      if (!driving) return null
      state.position = { x: moved.position.x, y: state.position.y, z: moved.position.z }
      return this.padVelocity
    }
    state.position = moved.position
    state.orientation = moved.orientation
    const euler = quatToEuler(moved.orientation)
    state.pitch = euler.pitch
    state.yaw = euler.yaw
    state.roll = euler.roll
    return this.padVelocity
  }

  /**
   * Follows the pad's velocity. Percy moves once a frame and a frame is several steps (or
   * none), so it is measured from move to move. False if it jumped: a sleep or a restart.
   */
  private trackPad(from: RoverBody, to: RoverBody, dt: number): boolean {
    this.sincePadMoved += dt
    const { velocitySmoothing, stoppedAfter, jumpMetres } = padRideTuning
    if (from === to) {
      if (this.sincePadMoved > stoppedAfter) this.padVelocity = { x: 0, z: 0 }
      return true
    }
    const seconds = this.sincePadMoved
    this.sincePadMoved = 0
    const a = padCentre(from)
    const b = padCentre(to)
    if (!(seconds > 0) || Math.hypot(b.x - a.x, b.z - a.z) > jumpMetres) {
      this.padVelocity = { x: 0, z: 0 }
      return false
    }
    const follow = 1 - Math.exp(-seconds / velocitySmoothing)
    this.padVelocity = {
      x: this.padVelocity.x + ((b.x - a.x) / seconds - this.padVelocity.x) * follow,
      z: this.padVelocity.z + ((b.z - a.z) / seconds - this.padVelocity.z) * follow,
    }
    return true
  }

  setPadOpen(open: boolean): void {
    if (!this.padCollider || this.padCollider.isEnabled() === open) return
    this.padCollider.setEnabled(open)
    // Shape queries skip or find it only after the next step.
    this.roverStale = true
  }

  setCrater(there: boolean): void {
    if (!this.crater || this.crater.isEnabled() === there) return
    this.crater.setEnabled(there)
    this.roverStale = true
  }

  surfaceUnder(from: Vec3, depth: number, terrain: TerrainSampler): { y: number; surface: SurfaceId } | null {
    this.freshen(terrain, from)
    const hit = this.castRay(from, -1, depth)
    return hit && { y: from.y - hit.distance, surface: hit.surface }
  }

  columnClear(base: Vec3, bottom: number, top: number, radius: number, terrain: TerrainSampler, lean: Quat = identityRotation): boolean {
    const half = (top - bottom) / 2
    if (!(half > 0)) return true
    const centre = localToWorld(base, lean, { x: 0, y: bottom + half, z: 0 })
    this.freshen(terrain, centre)
    const shape = new RAPIER.Cylinder(half, radius)
    return !this.world.intersectionWithShape(centre, lean, shape, undefined, undefined, undefined, this.craft)
  }

  underground(point: Vec3, terrain: TerrainSampler): boolean {
    this.freshen(terrain, point)
    return this.castRay(point, 1, undergroundReach)?.surface === 'ground'
  }

  embedded(state: ContactBody, terrain: TerrainSampler): boolean {
    this.freshen(terrain, state.position)
    const points = [bodyProbe.local, ...legShafts.map((shaft) => shaft.at), ...rotorProbes.map((probe) => probe.at)]
    return points.some((at) => {
      let inside = false
      this.world.intersectionsWithPoint(
        localToWorld(state.position, state.orientation, at),
        (collider) => {
          const surface = this.surfaces.get(collider.handle)
          inside = surface != null && surface !== 'ground'
          return !inside
        },
        undefined,
        undefined,
        undefined,
        this.craft,
      )
      return inside
    })
  }

  /** Before asking about a place: its ground and rocks are loaded, and Percy is where it was last put. */
  private freshen(terrain: TerrainSampler, at: Vec3) {
    // A search asks about hundreds of places close together: what was loaded for one does for the next.
    const from = this.loadedAt
    const near = from && this.groundSampler === terrain && Math.hypot(at.x - from.x, at.z - from.z) < from.reach
    if (!near) this.ensureGround(terrain, at)
    if (this.roverStale) this.refresh()
  }

  private castRay(from: Vec3, up: 1 | -1, reach: number): { distance: number; surface: SurfaceId } | null {
    const ray = new RAPIER.Ray(from, { x: 0, y: up, z: 0 })
    const hit = this.world.castRay(ray, reach, true, undefined, undefined, undefined, this.craft)
    const surface = hit && this.surfaces.get(hit.collider.handle)
    return surface ? { distance: hit.timeOfImpact, surface } : null
  }

  free(): void {
    this.world.free()
  }

  private addObstacles(obstacles: readonly FixedShape[]) {
    for (const obstacle of obstacles) {
      if (obstacle.kind === 'mesh') {
        const collider = this.track(RAPIER.ColliderDesc.trimesh(obstacle.positions, obstacle.indices), obstacle.surface)
        if (obstacle.crater) {
          collider.setEnabled(false)
          this.crater = collider
        }
        continue
      }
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
    rocks: readonly RockPlacement[] | RockSource
    assets: readonly { role: string; file?: string; radius?: number }[]
    rover: { x: number; z: number; yaw: number }
    library: CollisionLibrary
  }) {
    if (typeof meshes.rocks === 'function') {
      this.rockSource = { read: meshes.rocks, terrain: meshes.terrain, assets: meshes.assets, library: meshes.library }
    } else {
      for (const rock of meshes.rocks) {
        const collider = this.addRock(rock, meshes.terrain, meshes.assets, meshes.library)
        if (collider) this.surfaces.set(collider.handle, 'rock')
      }
    }
    const roverBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(meshes.rover.x, meshes.terrain.height(meshes.rover.x, meshes.rover.z), meshes.rover.z)
        .setRotation(eulerToQuat(0, meshes.rover.yaw, 0)),
    )
    const addRover = (desc: RAPIER.ColliderDesc) => {
      const collider = this.world.createCollider(surfaceDesc(desc), roverBody)
      this.surfaces.set(collider.handle, 'rover')
    }
    this.roverBody = roverBody
    for (const box of roverBoxes) {
      addRover(RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz).setTranslation(box.x, box.y, box.z))
    }
    for (const wheel of roverWheels) {
      addRover(RAPIER.ColliderDesc.cuboid(0.19, 0.26, 0.28).setTranslation(wheel.x, 0.26, wheel.z))
    }
    // Ginny's pad: a disc from above the RTG up to the pad's top, so its top is the landing surface.
    const pad = roverPadTuning
    const padHalfHeight = (pad.y - pad.baseY) / 2
    const padCollider = this.world.createCollider(
      surfaceDesc(RAPIER.ColliderDesc.cylinder(padHalfHeight, pad.radius)).setTranslation(pad.x, pad.baseY + padHalfHeight, pad.z),
      roverBody,
    )
    this.surfaces.set(padCollider.handle, 'pad')
    this.padCollider = padCollider
  }

  /** Convex hull of the rock's mesh at its scattered pose. Pebbles stay visual. */
  private addRock(
    rock: RockPlacement,
    terrain: TerrainSampler,
    assets: readonly { role: string; file?: string; radius?: number }[],
    library: CollisionLibrary,
  ): RAPIER.Collider | null {
    const asset = assets[rock.asset]
    if (!asset?.file || asset.role === 'pebble') return null
    const hull = library.rocks.get(asset.file)
    if (!hull) return null
    const scaled = scaleHull(hull, rock.scale)
    const desc = RAPIER.ColliderDesc.convexMesh(scaled.vertices, scaled.indices)
    if (!desc) return null
    const height = terrain.surfaceHeight ?? terrain.height
    const ground = height(rock.x, rock.z)
    const footprint = (asset.radius ?? 0.5) * rock.scale
    desc
      .setTranslation(rock.x, ground - rock.sink, rock.z)
      .setRotation(rockOrientation(rock, height, footprint, ground))
    return this.world.createCollider(surfaceDesc(desc), this.fixed)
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

  private track(desc: RAPIER.ColliderDesc, surface: SurfaceId): RAPIER.Collider {
    const collider = this.world.createCollider(surfaceDesc(desc), this.fixed)
    this.surfaces.set(collider.handle, surface)
    return collider
  }

  /**
   * Keeps heightfield tiles loaded under and around the craft. The map is
   * kilometres across, so one field for all of it would be millions of cells.
   * `flying`: rocks further out may follow over the next steps, so no frame builds them all.
   */
  private ensureGround(terrain: TerrainSampler, at: Vec3, flying = false) {
    let changed = false
    if (this.groundSampler !== terrain) {
      for (const key of [...this.ground.keys()]) this.dropTile(key)
      this.groundSampler = terrain
      changed = true
    }
    for (const [key, collider] of this.ground) {
      const centre = collider.translation()
      if (Math.abs(centre.x - at.x) > groundKeep || Math.abs(centre.z - at.z) > groundKeep) {
        this.dropTile(key)
        changed = true
      }
    }
    const rocks = this.ensureRocks(at, flying)
    if (rocks.changed) changed = true
    this.loadedAt = { x: at.x, z: at.z, reach: rocks.whole ? queryReach : queryNow }
    for (const { tx, tz } of tilesAround(at.x, at.z, groundReach)) {
      const key = tileKey(tx, tz)
      if (this.ground.has(key)) continue
      const tile = heightTile(terrain, tx, tz)
      const cells = tile.points - 1
      const desc = RAPIER.ColliderDesc.heightfield(cells, cells, tile.heights, { x: tileSize, y: 1, z: tileSize })
        .setTranslation(tile.originX + tileSize / 2, 0, tile.originZ + tileSize / 2)
      const collider = this.world.createCollider(surfaceDesc(desc).setRestitution(0), this.fixed)
      this.surfaces.set(collider.handle, 'ground')
      this.ground.set(key, collider)
      changed = true
    }
    if (changed) this.refresh()
  }

  private dropTile(key: string) {
    const collider = this.ground.get(key)
    if (!collider) return
    this.surfaces.delete(collider.handle)
    this.world.removeCollider(collider, false)
    this.ground.delete(key)
  }

  /**
   * Rock colliders follow the craft: built for every cell within reach (`flying`: those
   * further out a few steps apart, and `whole` once they are all there), dropped past
   * the keep distance. They sit on the sampler the world was
   * created with, as the scene places them.
   */
  private ensureRocks(at: Vec3, flying: boolean): { changed: boolean; whole: boolean } {
    const source = this.rockSource
    if (!source) return { changed: false, whole: true }
    let changed = false
    let whole = true
    for (const [key, cell] of this.rockCells) {
      const cx = (cell.tx + 0.5) * rockCellSize
      const cz = (cell.tz + 0.5) * rockCellSize
      if (Math.abs(cx - at.x) > rockKeep || Math.abs(cz - at.z) > rockKeep) {
        this.dropRockCell(key)
        changed = true
      }
    }
    for (const { tx, tz } of tilesAround(at.x, at.z, rockReach, rockCellSize)) {
      const key = tileKey(tx, tz)
      if (this.rockCells.has(key)) continue
      const minX = tx * rockCellSize
      const minZ = tz * rockCellSize
      const away = Math.max(minX - at.x, at.x - minX - rockCellSize, minZ - at.z, at.z - minZ - rockCellSize)
      if (flying && away > rockNow) {
        if (this.rockWait < rockEvery) {
          whole = false
          continue
        }
        this.rockWait = 0
      }
      const colliders: RAPIER.Collider[] = []
      for (const rock of source.read({ minX, maxX: minX + rockCellSize, minZ, maxZ: minZ + rockCellSize })) {
        const collider = this.addRock(rock, source.terrain, source.assets, source.library)
        if (!collider) continue
        this.surfaces.set(collider.handle, 'rock')
        colliders.push(collider)
      }
      this.rockCells.set(key, { tx, tz, colliders })
      changed = true
    }
    return { changed, whole }
  }

  private dropRockCell(key: string) {
    const cell = this.rockCells.get(key)
    if (!cell) return
    for (const collider of cell.colliders) {
      this.surfaces.delete(collider.handle)
      this.world.removeCollider(collider, false)
    }
    this.rockCells.delete(key)
  }

  /** Cells whose rocks are loaded now. For tests and debugging. */
  rockCellKeys(): string[] {
    return [...this.rockCells.keys()]
  }

  /** Ground tiles loaded now. For tests and debugging. */
  groundTiles(): string[] {
    return [...this.ground.keys()]
  }

  private refresh() {
    const enabled = this.craft.isEnabled()
    this.craft.setEnabled(false)
    const dt = this.world.timestep
    this.world.timestep = 1 / 120
    this.world.step()
    this.roverStale = false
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
    if (this.friction === tuning.contactFriction && this.legFriction === tuning.legFriction) return
    for (const part of this.craftColliders) {
      const leg = legNames.has(part.probe)
      part.collider.setFriction(leg ? tuning.legFriction : tuning.contactFriction)
      // The ground is grippy; Min keeps it from averaging the skids back up.
      part.collider.setFrictionCombineRule(leg ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average)
      part.collider.setRestitution(tuning.contactRestitution)
    }
    this.friction = tuning.contactFriction
    this.legFriction = tuning.legFriction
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
    // projectPoint is unbounded: far from the ground it searches more and more of the
    // heightfield. A probe only counts within its radius, so check that first.
    const touching = this.world.intersectionWithShape(
      center,
      identityRotation,
      probeBall(radius),
      undefined,
      undefined,
      undefined,
      this.craft,
    )
    if (!touching) return null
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
        if (impact.solidCause === 'none' || crashCause(hit.surface) === 'rover') impact.solidCause = crashCause(hit.surface)
      }
      if (friction > 0) impact.friction[hit.probe] = (impact.friction[hit.probe] ?? 0) + friction
      if (closing > bestClose) {
        bestClose = closing
        impact.cause = crashCause(hit.surface)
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
    if (!hit) {
      // The ray only reaches a few metres. A miss means the feet are well clear,
      // so measure from the terrain under them rather than from the world datum:
      // crater floors sit below y = 0, and using height above the datum made
      // assisted flight treat that air as ground.
      const ground = this.groundSampler?.height(center.x, center.z)
      return ground == null ? Number.POSITIVE_INFINITY : center.y - radius - ground
    }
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
  // Rocks and the pad: a flat top lands like the ground; a side is a wall.
  return normalY <= 0.72
}

/** The pad is part of Percy when something goes wrong on it. */
function crashCause(surface: SurfaceId): Impact['cause'] {
  return surface === 'pad' ? 'rover' : surface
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
