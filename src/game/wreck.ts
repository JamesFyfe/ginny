import {
  breakPartIds,
  cloneDebris,
  legIds,
  partSpecs,
  type BreakPartId,
  type CrashCause,
  type CrashReason,
  type DebrisPiece,
  type LegId,
  type LegLoad,
  type RotorId,
} from './craft.ts'
import { integrateOrientation, resolveContacts, type ContactBody, type Impact, type SurfaceTuning } from './contact.ts'
import { sphereHit, type ObstacleIndex } from './obstacles.ts'
import { axesFromQuat, integrateQuat, localToWorld, quatMul, quatRotate } from './quat.ts'
import type { TerrainSampler } from './terrain.ts'
import { add, cross, dot, mul, sub, type Vec3 } from './vec.ts'

export type DamageTuning = {
  gravity: number
  hardLandingSpeed: number
  hardLandingSlide: number
  breakupSpeed: number
  breakupSlide: number
  /** Friction a skid can absorb before it snaps, N·s. A hard drop breaks on speed instead. */
  legBreakImpulse: number
  /** Multiplies how deep and how hard a blade can clip something and keep turning. Defaults to 1. */
  bladeToughness?: number
  /** Sandbox: impacts never break anything. */
  invulnerable?: boolean
}

export type WreckBody = ContactBody & {
  rotorSpeed: number
  collective: number
  pitchCommand: number
  rollCommand: number
  assistedClimb: number
  crashed: boolean
  crashReason: CrashReason
  crashCause: CrashCause
  legLoad: LegLoad
  damage: ContactBody['damage'] & { debris: DebrisPiece[] }
}

const pop: Record<BreakPartId, Vec3> = {
  leg_01: { x: 0.85, y: 0.75, z: 0.4 },
  leg_02: { x: -0.8, y: 0.7, z: 0.35 },
  leg_03: { x: 0.75, y: 0.65, z: -0.5 },
  leg_04: { x: -0.7, y: 0.6, z: -0.45 },
  rotor_upper: { x: 0.15, y: 1.5, z: 0.1 },
  rotor_lower: { x: -0.25, y: 1.15, z: -0.15 },
  solar_panel: { x: 0.1, y: 1.9, z: 0.25 },
  parts_01: { x: 0.45, y: 1.25, z: -0.3 },
  parts_02: { x: -0.4, y: 0.95, z: 0.35 },
  body: { x: 0.05, y: 0.45, z: 0.05 },
}

const tumble: Record<BreakPartId, Vec3> = {
  leg_01: { x: 2.4, y: 0.5, z: -1.6 },
  leg_02: { x: -2.1, y: -0.4, z: 1.5 },
  leg_03: { x: 1.6, y: 0.8, z: 2.2 },
  leg_04: { x: -2.5, y: 0.3, z: -1.3 },
  rotor_upper: { x: 0.4, y: 3.6, z: 0.5 },
  rotor_lower: { x: -0.6, y: -3.1, z: 0.4 },
  solar_panel: { x: 2.8, y: 0.5, z: -1.2 },
  parts_01: { x: 1.1, y: 2.1, z: -0.7 },
  parts_02: { x: -1.3, y: -1.7, z: 0.8 },
  body: { x: 0.7, y: 0.35, z: 0.45 },
}

export function focusPoint(state: { position: Vec3; damage: { apart: boolean; debris: readonly DebrisPiece[] } }): Vec3 {
  if (state.damage.apart) {
    const body = state.damage.debris.find((piece) => piece.part === 'body')
    if (body) return body.position
  }
  return state.position
}

const rotorIds: readonly RotorId[] = ['rotor_upper', 'rotor_lower']

export function applyImpact(state: WreckBody, impact: Impact, tuning: DamageTuning) {
  if (state.damage.apart || impact.contacts === 0 || tuning.invulnerable) return

  for (const id of legIds) state.legLoad[id] += impact.friction[id] ?? 0

  const upY = axesFromQuat(state.orientation).up.y
  const rotorInGround = rotorIds.some((id) => (impact.penetration[id] ?? 0) > 0.02)
  const bodyInGround = (impact.penetration.body ?? 0) > 0.04
  const deepestSolid = Math.max(0, ...probeIds(impact.solidPenetration))
  const blade = tuning.bladeToughness ?? 1
  const closing = Math.max(
    0,
    ...legIds.map((id) => impact.closing[id] ?? 0),
    impact.closing.body ?? 0,
    ...rotorIds.map((id) => (impact.closing[id] ?? 0) / blade),
  )
  const shell =
    (impact.closing.body ?? 0) >= tuning.breakupSpeed ||
    rotorIds.some((id) => (impact.closing[id] ?? 0) >= tuning.breakupSpeed * blade)
  const buriedUpsideDown = upY < 0.15 && (rotorInGround || bodyInGround)
  const insideSolid = deepestSolid > 0.12 || (impact.solidPenetration.body ?? 0) > 0.06
  if (closing >= tuning.breakupSpeed || impact.slide >= tuning.breakupSlide || shell || buriedUpsideDown || insideSolid) {
    breakApart(state, insideSolid && impact.solidCause !== 'none' ? impact.solidCause : impact.cause)
    return
  }

  const resting = impact.supportingFeet >= 3 && upY > 0.82
  for (const id of rotorIds) {
    const dugIn = (impact.penetration[id] ?? 0) > 0.03 * blade
    const inDirt = (impact.penetration[id] ?? 0) > 0.004 * blade
    const clipped = (impact.solidPenetration[id] ?? 0) > 0.008 * blade || dugIn || (inDirt && !resting)
    if (clipped) breakRotor(state, id, (impact.solidPenetration[id] ?? 0) > 0 ? impact.solidCause : impact.cause)
  }

  for (const id of legIds) {
    if ((impact.solidPenetration[id] ?? 0) > 0.01) breakLeg(state, id, impact.solidCause)
  }

  let worstLeg: LegId | null = null
  let worstScore = -1
  for (const id of legIds) {
    if (impact.closing[id] === undefined && impact.penetration[id] === undefined) continue
    const score = (impact.closing[id] ?? 0) * 8 + (impact.penetration[id] ?? 0) + (impact.friction[id] ?? 0) * 4
    if (score > worstScore) {
      worstScore = score
      worstLeg = id
    }
  }
  if (!worstLeg) return
  // A hard drop snaps the leg that hit. A slide is allowed to catch and twist
  // first; the leg snaps once that skid has taken enough friction.
  const dropped = (impact.closing[worstLeg] ?? 0) >= tuning.hardLandingSpeed
  const overloaded = state.legLoad[worstLeg] >= tuning.legBreakImpulse
  if (dropped || overloaded) breakLeg(state, worstLeg, impact.cause)
}

function probeIds(values: Partial<Record<string, number>>): number[] {
  const found = Object.values(values).filter((value): value is number => value !== undefined)
  return found.length > 0 ? found : [0]
}

export function stepWreck(
  state: WreckBody,
  dt: number,
  tuning: DamageTuning & SurfaceTuning,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex,
) {
  state.rotorSpeed *= Math.exp(-dt / 0.22)
  state.collective = Math.min(state.collective, state.rotorSpeed)
  state.pitchCommand = 0
  state.rollCommand = 0
  state.assistedClimb = 0

  if (!state.damage.apart) {
    state.velocity.y -= tuning.gravity * dt
    const drag = Math.exp(-dt * 0.15)
    state.velocity.x *= drag
    state.velocity.z *= drag
    state.spin = mul(state.spin, Math.exp(-dt * 0.4))
    if (obstacles.solids) {
      const impact = obstacles.solids.step(state, dt, tuning, terrain, 'dynamic')
      applyImpact(state, impact, tuning)
    } else {
      integrateOrientation(state, dt)
      state.position = add(state.position, mul(state.velocity, dt))
      const impact = resolveContacts(state, dt, tuning, terrain, obstacles)
      applyImpact(state, impact, tuning)
    }
  }

  for (const piece of state.damage.debris) stepPiece(piece, dt, tuning.gravity, terrain, obstacles)
}

function breakRotor(state: WreckBody, id: RotorId, cause: CrashCause) {
  if (state.damage.apart || state.damage.debris.some((piece) => piece.part === id)) return
  state.crashed = true
  state.crashReason = 'leg'
  state.crashCause = cause === 'none' ? state.crashCause : cause
  state.damage.debris = [...state.damage.debris, spawn(state, id)]
}

function breakLeg(state: WreckBody, id: LegId, cause: CrashCause) {
  if (state.damage.apart || state.damage.brokenLegs.includes(id)) return
  state.crashed = true
  state.crashReason = 'leg'
  state.crashCause = cause
  state.damage.brokenLegs = [...state.damage.brokenLegs, id]
  state.damage.debris = [...state.damage.debris, spawn(state, id)]
}

/** Torn apart in the air by something that is not an impact: the dust devil's core. */
export function tearApart(state: WreckBody, cause: CrashCause) {
  breakApart(state, cause)
}

function breakApart(state: WreckBody, cause: CrashCause) {
  if (state.damage.apart) return
  const have = new Set(state.damage.debris.map((piece) => piece.part))
  const debris = state.damage.debris.map(cloneDebris)
  for (const part of breakPartIds) {
    if (!have.has(part)) debris.push(spawn(state, part))
  }
  state.crashed = true
  state.crashReason = 'breakup'
  state.crashCause = cause
  state.damage.brokenLegs = [...legIds]
  state.damage.apart = true
  state.damage.debris = debris
}

function spawn(state: WreckBody, part: BreakPartId): DebrisPiece {
  const spec = partSpecs[part]
  const position = localToWorld(state.position, state.orientation, spec.center)
  const offset = sub(position, state.position)
  const velocity = add(state.velocity, cross(state.spin, offset))
  const kick = quatRotate(state.orientation, pop[part])
  return {
    part,
    position,
    velocity: add(velocity, kick),
    quat: quatMul(state.orientation, spec.rest),
    spin: add(state.spin, tumble[part]),
    radius: spec.radius,
  }
}

function stepPiece(
  piece: DebrisPiece,
  dt: number,
  gravity: number,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex,
) {
  piece.velocity.y -= gravity * dt
  const damp = Math.exp(-dt * 0.3)
  piece.velocity.x *= damp
  piece.velocity.z *= damp
  piece.position = add(piece.position, mul(piece.velocity, dt))

  if (obstacles.solids) {
    for (let pass = 0; pass < 4; pass += 1) {
      const hit = obstacles.solids.pushSphere(piece.position, piece.radius)
      if (!hit || hit.penetration <= 0) break
      piece.position = add(piece.position, mul(hit.normal, hit.penetration))
      const into = dot(piece.velocity, hit.normal)
      if (into < 0) {
        piece.velocity = add(piece.velocity, mul(hit.normal, -into * 1.2))
        piece.velocity = mul(piece.velocity, 0.7)
        piece.spin = mul(piece.spin, 0.75)
      }
    }
  }

  const ground = terrain.height(piece.position.x, piece.position.z)
  if (piece.position.y < ground + piece.radius) {
    piece.position.y = ground + piece.radius
    if (piece.velocity.y < 0) piece.velocity.y *= -0.22
    piece.velocity.x *= 0.62
    piece.velocity.z *= 0.62
    piece.spin = mul(piece.spin, 0.78)
  }

  for (const obstacle of obstacles.query(piece.position.x, piece.position.z, piece.radius + 2)) {
    const hit = sphereHit(piece.position, piece.radius, obstacle)
    if (!hit) continue
    piece.position = add(piece.position, mul(hit.normal, hit.penetration))
    const into = dot(piece.velocity, hit.normal)
    if (into < 0) {
      piece.velocity = add(piece.velocity, mul(hit.normal, -into * 1.2))
      piece.velocity = mul(piece.velocity, 0.7)
      piece.spin = mul(piece.spin, 0.75)
    }
  }

  piece.quat = integrateQuat(piece.quat, piece.spin, dt)
  piece.spin = mul(piece.spin, Math.exp(-dt * 0.35))
}
