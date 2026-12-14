import {
  bodyProbe,
  feet,
  footCenter,
  footRadius,
  legShafts,
  rotorProbeRadius,
  rotorProbes,
  type CrashCause,
  type LegId,
  type ProbeId,
} from './craft.ts'
import { sphereHit, type Obstacle, type ObstacleIndex } from './obstacles.ts'
import { eulerToQuat, integrateQuat, localToWorld, quatToEuler, spinBetween, type Quat } from './quat.ts'
import type { TerrainSampler } from './terrain.ts'
import { add, clamp, cross, dot, sub, type Vec3 } from './vec.ts'

export type SurfaceTuning = {
  mass: number
  inertia: number
  contactFriction: number
  contactRestitution: number
}

export type ContactBody = {
  position: Vec3
  velocity: Vec3
  spin: Vec3
  orientation: Quat
  pitch: number
  yaw: number
  roll: number
  damage: { brokenLegs: readonly LegId[]; apart: boolean; debris: readonly { part: string }[] }
}

export type Impact = {
  stop: Partial<Record<ProbeId, number>>
  friction: Partial<Record<ProbeId, number>>
  closing: Partial<Record<ProbeId, number>>
  penetration: Partial<Record<ProbeId, number>>
  /** Deepest overlap with a rock or the rover. Flat plates are not included. */
  solidPenetration: Partial<Record<ProbeId, number>>
  slide: number
  cause: CrashCause
  solidCause: CrashCause
  supportingFeet: number
  contacts: number
}

type Contact = {
  probe: ProbeId
  leg?: LegId
  normal: Vec3
  penetration: number
  point: Vec3
  surface: CrashCause
  solid: boolean
  obstacle?: Obstacle
}

const iterations = 8

export function emptyImpact(slide: number): Impact {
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

export function resolveContacts(
  state: ContactBody,
  dt: number,
  tuning: SurfaceTuning,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex,
  ground = true,
): Impact {
  const nearby = obstacles.query(state.position.x, state.position.z, 3.5)
  const contacts = gatherContacts(state, dt, terrain, nearby, ground)
  const impact = emptyImpact(Math.hypot(state.velocity.x, state.velocity.z))
  impact.contacts = contacts.length
  impact.supportingFeet = countSupport(state, terrain, nearby)
  let bestClose = 0
  for (const contact of contacts) {
    const closing = Math.max(0, -approachSpeed(state, contact))
    const previous = impact.closing[contact.probe] ?? 0
    if (closing > previous) impact.closing[contact.probe] = closing
    const sunk = impact.penetration[contact.probe] ?? 0
    if (contact.penetration > sunk) impact.penetration[contact.probe] = contact.penetration
    if (contact.solid) {
      const sunkSolid = impact.solidPenetration[contact.probe] ?? 0
      if (contact.penetration > sunkSolid) impact.solidPenetration[contact.probe] = contact.penetration
      if (impact.solidCause === 'none' || contact.surface === 'rover') impact.solidCause = contact.surface
    }
    if (closing > bestClose) {
      bestClose = closing
      impact.cause = contact.surface
    }
  }

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    for (const contact of contacts) solveOne(state, contact, dt, tuning, impact, iteration === 0)
  }
  separateDeepest(state, contacts, tuning)
  ejectSolid(state, contacts)
  return impact
}

/** How far the lowest intact foot pad sits above the ground. Negative is dug in. */
export function footClearance(state: ContactBody, terrain: TerrainSampler): number {
  if (state.damage.apart) return 1
  let clearance = Number.POSITIVE_INFINITY
  const broken = new Set(state.damage.brokenLegs)
  for (const foot of feet) {
    if (broken.has(foot.id)) continue
    const center = localToWorld(state.position, state.orientation, footCenter(foot.at))
    clearance = Math.min(clearance, center.y - terrain.height(center.x, center.z) - footRadius)
  }
  return Number.isFinite(clearance) ? clearance : 1
}

/**
 * Pitch and roll that put the rotor axis along `up`, keeping the current heading.
 * `up` is the ground normal the skids should match.
 */
export function attitudeFromUp(up: Vec3, yaw: number): { pitch: number; roll: number } {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const x = up.x * cos - up.z * sin
  const z = up.x * sin + up.z * cos
  return {
    roll: Math.asin(clamp(-x, -1, 1)),
    pitch: Math.atan2(z, up.y),
  }
}

/** Sit the skids on the ground under the craft and adopt the local slope. */
export function restOnSurface(
  state: ContactBody,
  terrain: TerrainSampler,
): void {
  const yaw = state.yaw
  let pitch = state.pitch
  let roll = state.roll
  for (let pass = 0; pass < 4; pass += 1) {
    state.pitch = pitch
    state.roll = roll
    state.yaw = yaw
    state.orientation = eulerToQuat(pitch, yaw, roll)
    let ySum = 0
    let nx = 0
    let ny = 0
    let nz = 0
    let count = 0
    for (const foot of feet) {
      const world = localToWorld(state.position, state.orientation, foot.at)
      const height = terrain.height(world.x, world.z)
      const normal = terrain.normal(world.x, world.z)
      const offsetY = localToWorld({ x: 0, y: 0, z: 0 }, state.orientation, foot.at).y
      ySum += height - offsetY
      nx += normal.x
      ny += normal.y
      nz += normal.z
      count += 1
    }
    if (count === 0) break
    state.position.y = ySum / count
    const length = Math.hypot(nx, ny, nz) || 1
    const attitude = attitudeFromUp({ x: nx / length, y: ny / length, z: nz / length }, yaw)
    pitch = attitude.pitch
    roll = attitude.roll
  }
  state.pitch = pitch
  state.roll = roll
  state.yaw = yaw
  state.orientation = eulerToQuat(pitch, yaw, roll)
}

export function integrateOrientation(
  state: { orientation: Quat; spin: Vec3; pitch: number; yaw: number; roll: number },
  dt: number,
) {
  state.orientation = integrateQuat(state.orientation, state.spin, dt)
  const euler = quatToEuler(state.orientation)
  state.pitch = euler.pitch
  state.yaw = euler.yaw
  state.roll = euler.roll
}

export function spinFromRates(state: {
  pitch: number
  yaw: number
  roll: number
  pitchRate: number
  rollRate: number
  yawRate: number
}): Vec3 {
  const q0 = eulerToQuat(state.pitch, state.yaw, state.roll)
  const q1 = eulerToQuat(
    state.pitch + state.pitchRate * 0.002,
    state.yaw + state.yawRate * 0.002,
    state.roll + state.rollRate * 0.002,
  )
  return spinBetween(q0, q1, 0.002)
}

export function ratesFromSpin(state: { orientation: Quat; spin: Vec3 }): {
  pitch: number
  roll: number
  yaw: number
} {
  const q1 = integrateQuat(state.orientation, state.spin, 0.002)
  const e0 = quatToEuler(state.orientation)
  const e1 = quatToEuler(q1)
  const step = 0.002
  return {
    pitch: angleDelta(e1.pitch, e0.pitch) / step,
    yaw: angleDelta(e1.yaw, e0.yaw) / step,
    roll: angleDelta(e1.roll, e0.roll) / step,
  }
}

export function syncOrientation(state: {
  pitch: number
  yaw: number
  roll: number
  orientation: Quat
}) {
  state.orientation = eulerToQuat(state.pitch, state.yaw, state.roll)
}

function pushSwept(
  contacts: Contact[],
  probe: ProbeId,
  leg: LegId | undefined,
  center: Vec3,
  radius: number,
  nearby: readonly Obstacle[],
  state: ContactBody,
  dt: number,
) {
  pushObstacles(contacts, probe, leg, center, radius, nearby)
  const travel = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z) * dt
  if (travel < 0.04) return
  pushObstacles(
    contacts,
    probe,
    leg,
    {
      x: center.x - state.velocity.x * dt,
      y: center.y - state.velocity.y * dt,
      z: center.z - state.velocity.z * dt,
    },
    radius,
    nearby,
  )
}

function gatherContacts(
  state: ContactBody,
  dt: number,
  terrain: TerrainSampler,
  nearby: readonly Obstacle[],
  ground: boolean,
): Contact[] {
  if (state.damage.apart) return []
  const contacts: Contact[] = []
  const broken = new Set(state.damage.brokenLegs)
  const loose = new Set(state.damage.debris.map((piece) => piece.part))
  for (const foot of feet) {
    if (broken.has(foot.id) || loose.has(foot.id)) continue
    const center = localToWorld(state.position, state.orientation, footCenter(foot.at))
    if (ground) pushTerrain(contacts, foot.id, foot.id, center, footRadius, terrain)
    pushSwept(contacts, foot.id, foot.id, center, footRadius, nearby, state, dt)
  }
  for (const shaft of legShafts) {
    if (broken.has(shaft.id) || loose.has(shaft.id)) continue
    const center = localToWorld(state.position, state.orientation, shaft.at)
    pushSwept(contacts, shaft.id, shaft.id, center, shaft.radius, nearby, state, dt)
  }
  const body = localToWorld(state.position, state.orientation, bodyProbe.local)
  if (ground && !loose.has('body')) pushTerrain(contacts, 'body', undefined, body, bodyProbe.radius, terrain)
  if (!loose.has('body')) pushSwept(contacts, 'body', undefined, body, bodyProbe.radius, nearby, state, dt)
  for (const probe of rotorProbes) {
    if (loose.has(probe.id)) continue
    const center = localToWorld(state.position, state.orientation, probe.at)
    pushTerrain(contacts, probe.id, undefined, center, rotorProbeRadius, terrain)
    pushSwept(contacts, probe.id, undefined, center, rotorProbeRadius, nearby, state, dt)
  }
  return contacts
}

function pushTerrain(
  contacts: Contact[],
  probe: ProbeId,
  leg: LegId | undefined,
  center: Vec3,
  radius: number,
  terrain: TerrainSampler,
) {
  const ground = terrain.height(center.x, center.z)
  const penetration = radius - (center.y - ground)
  if (penetration <= 0.002) return
  const normal = terrain.normal(center.x, center.z)
  const next: Contact = {
    probe,
    leg,
    normal,
    penetration,
    point: { x: center.x, y: ground, z: center.z },
    surface: 'ground',
    solid: false,
  }
  if (probe === 'rotor_upper' || probe === 'rotor_lower' || probe === 'body') {
    const existing = contacts.find((contact) => contact.probe === probe && contact.surface === 'ground')
    if (existing) {
      if (penetration > existing.penetration) Object.assign(existing, next)
      return
    }
  }
  contacts.push(next)
}

function pushObstacles(
  contacts: Contact[],
  probe: ProbeId,
  leg: LegId | undefined,
  center: Vec3,
  radius: number,
  nearby: readonly Obstacle[],
) {
  for (const obstacle of nearby) {
    const hit = sphereHit(center, radius, obstacle)
    if (!hit || hit.penetration <= 0.002) continue
    const next: Contact = {
      probe,
      leg,
      normal: hit.normal,
      penetration: hit.penetration,
      point: hit.point,
      surface: hit.surface,
      solid: obstacle.solid,
      obstacle,
    }
    const existing = contacts.find((contact) => contact.probe === probe && contact.obstacle === obstacle)
    if (existing) {
      if (hit.penetration > existing.penetration) Object.assign(existing, next)
      continue
    }
    contacts.push(next)
  }
}

function countSupport(state: ContactBody, terrain: TerrainSampler, nearby: readonly Obstacle[]): number {
  if (state.damage.apart) return 0
  const broken = new Set(state.damage.brokenLegs)
  let count = 0
  for (const foot of feet) {
    if (broken.has(foot.id)) continue
    const center = localToWorld(state.position, state.orientation, footCenter(foot.at))
    if (center.y - terrain.height(center.x, center.z) < footRadius + 0.03) {
      count += 1
      continue
    }
    for (const obstacle of nearby) {
      const hit = sphereHit(center, footRadius + 0.02, obstacle)
      if (hit) {
        count += 1
        break
      }
    }
  }
  return count
}

function solveOne(
  state: ContactBody,
  contact: Contact,
  dt: number,
  tuning: SurfaceTuning,
  impact: Impact,
  record: boolean,
) {
  const relative = sub(contact.point, state.position)
  const speed = add(state.velocity, cross(state.spin, relative))
  const approach = dot(speed, contact.normal)
  if (contact.penetration < 0.003 && approach > -0.05) return

  const lever = cross(relative, contact.normal)
  const invMass = 1 / tuning.mass
  const invInertia = 1 / Math.max(tuning.inertia, 1e-4)
  const stiffness = invMass + dot(lever, lever) * invInertia
  if (stiffness < 1e-8) return

  // Bias stays out of later iterations. Penetration does not change mid-solve,
  // so repeating it launches the craft off the ground.
  const restitution = approach < -1.4 ? (contact.leg ? tuning.contactRestitution : tuning.contactRestitution + 0.1) : 0
  const bounce = approach < 0 ? -(1 + restitution) * approach : 0
  const biasGain = contact.solid ? 0.45 : 0.25
  const bias =
    record && contact.penetration > 0.006
      ? ((contact.penetration - 0.006) * biasGain) / Math.max(dt, 1e-4)
      : 0
  let normalImpulse = (bounce + bias) / stiffness
  if (normalImpulse < 0) normalImpulse = 0
  applyImpulse(state, contact.normal, normalImpulse, relative, tuning)

  if (record && approach < -0.3) {
    const stopping = Math.min(normalImpulse, bounce / stiffness)
    addShock(impact.stop, contact.probe, Math.max(0, stopping))
  }

  const after = add(state.velocity, cross(state.spin, relative))
  const along = dot(after, contact.normal)
  const tx = after.x - contact.normal.x * along
  const ty = after.y - contact.normal.y * along
  const tz = after.z - contact.normal.z * along
  const tangentSpeed = Math.hypot(tx, ty, tz)
  if (tangentSpeed < 1e-4 || normalImpulse <= 0) return
  const tangent = { x: tx / tangentSpeed, y: ty / tangentSpeed, z: tz / tangentSpeed }
  const tangentLever = cross(relative, tangent)
  const tangentStiffness = invMass + dot(tangentLever, tangentLever) * invInertia
  if (tangentStiffness < 1e-8) return
  const frictionImpulse = clamp(
    -tangentSpeed / tangentStiffness,
    -tuning.contactFriction * normalImpulse,
    tuning.contactFriction * normalImpulse,
  )
  applyImpulse(state, tangent, frictionImpulse, relative, tuning)
  if (record && tangentSpeed > 1) {
    addShock(impact.friction, contact.probe, Math.min(0.08, Math.abs(frictionImpulse)))
  }
}

function ejectSolid(state: ContactBody, contacts: readonly Contact[]) {
  let deepest: Contact | undefined
  for (const contact of contacts) {
    if (!contact.solid) continue
    if (!deepest || contact.penetration > deepest.penetration) deepest = contact
  }
  if (!deepest || deepest.penetration < 0.004) return
  const push = deepest.penetration * 0.92
  state.position.x += deepest.normal.x * push
  state.position.y += deepest.normal.y * push
  state.position.z += deepest.normal.z * push
}

function separateDeepest(state: ContactBody, contacts: readonly Contact[], tuning: SurfaceTuning) {
  let deepest: Contact | undefined
  for (const contact of contacts) {
    if (!deepest || contact.penetration > deepest.penetration) deepest = contact
  }
  if (!deepest || deepest.penetration < 0.008) return
  const relative = sub(deepest.point, state.position)
  const lever = cross(relative, deepest.normal)
  const invMass = 1 / tuning.mass
  const stiffness = invMass + (dot(lever, lever) / Math.max(tuning.inertia, 1e-4))
  const share = invMass / Math.max(stiffness, 1e-8)
  const push = (deepest.penetration - 0.004) * 0.75 * clamp(share, 0.25, 1)
  state.position.x += deepest.normal.x * push
  state.position.y += deepest.normal.y * push
  state.position.z += deepest.normal.z * push
}

function applyImpulse(state: ContactBody, direction: Vec3, impulse: number, relative: Vec3, tuning: SurfaceTuning) {
  if (impulse === 0) return
  const scale = impulse / tuning.mass
  state.velocity.x += direction.x * scale
  state.velocity.y += direction.y * scale
  state.velocity.z += direction.z * scale
  const torque = cross(relative, { x: direction.x * impulse, y: direction.y * impulse, z: direction.z * impulse })
  const invInertia = 1 / Math.max(tuning.inertia, 1e-4)
  state.spin.x += torque.x * invInertia
  state.spin.y += torque.y * invInertia
  state.spin.z += torque.z * invInertia
}

function approachSpeed(state: ContactBody, contact: Contact): number {
  const relative = sub(contact.point, state.position)
  return dot(add(state.velocity, cross(state.spin, relative)), contact.normal)
}

function addShock(bucket: Partial<Record<ProbeId, number>>, probe: ProbeId, amount: number) {
  bucket[probe] = (bucket[probe] ?? 0) + amount
}

function angleDelta(next: number, prev: number): number {
  return Math.atan2(Math.sin(next - prev), Math.cos(next - prev))
}
