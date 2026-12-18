import { quatInv, quatRotate, type Quat } from './quat.ts'
import type { Vec3 } from './vec.ts'

/** What the player sees after the impact, not a separate hidden flag. */
export type CrashReason = 'none' | 'leg' | 'breakup'

/** What broke her. 'wind' is the dust devil's core (src/game/dustDevil.ts). */
export type CrashCause = 'none' | 'ground' | 'rock' | 'rover' | 'wind'

export const legIds = ['leg_01', 'leg_02', 'leg_03', 'leg_04'] as const
export type LegId = (typeof legIds)[number]

/** Meshes that can leave the airframe. The camera stays on the body. */
export const breakPartIds = [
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
] as const
export type BreakPartId = (typeof breakPartIds)[number]

export type RotorId = 'rotor_upper' | 'rotor_lower'

export type ProbeId = LegId | 'body' | RotorId

export type DebrisPiece = {
  part: BreakPartId
  /** Mesh-center position, metres. */
  position: Vec3
  velocity: Vec3
  /** Node world quaternion, including the part's rest pose. */
  quat: Quat
  spin: Vec3
  radius: number
}

export type CraftDamage = {
  brokenLegs: LegId[]
  apart: boolean
  debris: DebrisPiece[]
}

export type LegLoad = Record<LegId, number>

export function intactDamage(): CraftDamage {
  return { brokenLegs: [], apart: false, debris: [] }
}

export function zeroLegLoad(): LegLoad {
  return { leg_01: 0, leg_02: 0, leg_03: 0, leg_04: 0 }
}

export function cloneDamage(damage: CraftDamage): CraftDamage {
  return {
    brokenLegs: [...damage.brokenLegs],
    apart: damage.apart,
    debris: damage.debris.map(cloneDebris),
  }
}

export function cloneDebris(piece: DebrisPiece): DebrisPiece {
  return {
    ...piece,
    position: { ...piece.position },
    velocity: { ...piece.velocity },
    quat: { ...piece.quat },
    spin: { ...piece.spin },
  }
}

/** Sphere radius of each foot pad. The bottom of the sphere is the local foot point. */
export const footRadius = 0.02

/**
 * Foot pads in the helicopter group's local frame (Y up, nose −Z).
 * Measured from the Ingenuity mesh: the four feet sit on y = 0.
 */
export const feet: readonly { id: LegId; at: Vec3 }[] = [
  { id: 'leg_01', at: { x: 0.29, y: 0, z: 0.289 } },
  { id: 'leg_02', at: { x: -0.289, y: 0, z: 0.289 } },
  { id: 'leg_03', at: { x: 0.289, y: 0, z: -0.288 } },
  { id: 'leg_04', at: { x: -0.29, y: 0, z: -0.285 } },
]

export function footCenter(at: Vec3): Vec3 {
  return { x: at.x, y: at.y + footRadius, z: at.z }
}

/** Fuselage sphere. High enough that a level landing is feet-first. */
export const bodyProbe = { local: { x: 0, y: 0.2, z: 0.002 }, radius: 0.11 }

/** Mid-strut samples so a leg meets a rock before the fuselage is inside it. */
export const legShafts: readonly { id: LegId; at: Vec3; radius: number }[] = feet.map((foot) => ({
  id: foot.id,
  at: { x: foot.at.x * 0.58, y: 0.12, z: foot.at.z * 0.58 },
  radius: 0.04,
}))

const rotorRingRadius = 0.56
const rotorRingCount = 12

function rotorDisc(id: RotorId, y: number): readonly { id: RotorId; at: Vec3 }[] {
  const samples: { id: RotorId; at: Vec3 }[] = [{ id, at: { x: 0, y, z: 0 } }]
  for (let index = 0; index < rotorRingCount; index += 1) {
    const angle = (index / rotorRingCount) * Math.PI * 2
    samples.push({
      id,
      at: { x: Math.cos(angle) * rotorRingRadius, y, z: Math.sin(angle) * rotorRingRadius },
    })
  }
  return samples
}

/** Upper and lower discs. Samples overlap so a rock cannot slip between them. */
export const rotorProbes: readonly { id: RotorId; at: Vec3 }[] = [
  ...rotorDisc('rotor_upper', 0.42),
  ...rotorDisc('rotor_lower', 0.32),
]
export const rotorProbeRadius = 0.1

type PartSpec = {
  center: Vec3
  origin: Vec3
  rest: Quat
  radius: number
  scale: Vec3
}

/** Rest pose of each breakable node at identity craft rotation. From ingenuity.glb. */
export const partSpecs: Record<BreakPartId, PartSpec> = {
  leg_01: {
    center: { x: 0.2005, y: 0.1353, z: 0.1908 },
    origin: { x: 0.0894, y: 0.2605, z: 0.086 },
    rest: { x: 0.44581, y: 0.09011, z: 0.40087, w: 0.79526 },
    radius: 0.07,
    scale: { x: 1, y: 1, z: 1 },
  },
  leg_02: {
    center: { x: -0.1999, y: 0.1353, z: 0.1908 },
    origin: { x: -0.0888, y: 0.2605, z: 0.086 },
    rest: { x: 0.40087, y: 0.79526, z: 0.44581, w: 0.09011 },
    radius: 0.07,
    scale: { x: 1, y: 1, z: 1 },
  },
  leg_03: {
    center: { x: 0.197, y: 0.1344, z: -0.1944 },
    origin: { x: 0.0944, y: 0.248, z: -0.0703 },
    rest: { x: 0.62196, y: 0.31664, z: -0.26549, w: 0.66515 },
    radius: 0.07,
    scale: { x: 1, y: 1, z: 1 },
  },
  leg_04: {
    center: { x: -0.197, y: 0.135, z: -0.1929 },
    origin: { x: -0.0938, y: 0.2495, z: -0.0703 },
    rest: { x: -0.26513, y: 0.66949, z: 0.61762, w: 0.31629 },
    radius: 0.07,
    scale: { x: 1, y: 1, z: 1 },
  },
  rotor_upper: {
    center: { x: 0.0003, y: 0.4218, z: 0.0018 },
    origin: { x: 0.0003, y: 0.4592, z: 0.0018 },
    rest: { x: 0.57923, y: 0.57923, z: 0.40558, w: 0.40558 },
    radius: 0.05,
    scale: { x: 1, y: 1, z: 1 },
  },
  rotor_lower: {
    center: { x: 0.0003, y: 0.3214, z: 0.0018 },
    origin: { x: 0.0003, y: 0.3602, z: 0.0018 },
    rest: { x: -0.24184, y: 0.24184, z: -0.66446, w: 0.66446 },
    radius: 0.05,
    scale: { x: 1, y: 1, z: 1 },
  },
  solar_panel: {
    center: { x: 0.0003, y: 0.5199, z: 0.0018 },
    origin: { x: 0.0003, y: 0.4817, z: 0.0018 },
    rest: { x: -0.70711, y: 0, z: 0, w: 0.70711 },
    radius: 0.04,
    scale: { x: 1, y: 1, z: 1 },
  },
  parts_01: {
    center: { x: 0.0003, y: 0.4014, z: 0.0018 },
    origin: { x: 0.0003, y: 0.4298, z: 0.0018 },
    rest: { x: 0, y: 0.70711, z: 0, w: 0.70711 },
    radius: 0.04,
    scale: { x: 1, y: 1, z: 1 },
  },
  parts_02: {
    center: { x: 0.0003, y: 0.3024, z: 0.0018 },
    origin: { x: 0.0003, y: 0.3308, z: 0.0018 },
    rest: { x: 0, y: 0.70711, z: 0, w: 0.70711 },
    radius: 0.04,
    scale: { x: 1, y: 1, z: 1 },
  },
  body: {
    center: { x: 0.0003, y: 0.2, z: 0.0016 },
    origin: { x: 0, y: 0.006, z: 0 },
    rest: { x: 0.5, y: 0.5, z: 0.5, w: 0.5 },
    radius: 0.1,
    scale: { x: 0.12951237, y: 0.12951237, z: 0.12951238 },
  },
}

export function partScale(part: BreakPartId): Vec3 {
  return partSpecs[part].scale
}

/** Offset from the node origin to the mesh center, in the node's local frame. */
export function partPivotOffset(part: BreakPartId): Vec3 {
  const spec = partSpecs[part]
  return quatRotate(quatInv(spec.rest), {
    x: spec.center.x - spec.origin.x,
    y: spec.center.y - spec.origin.y,
    z: spec.center.z - spec.origin.z,
  })
}
