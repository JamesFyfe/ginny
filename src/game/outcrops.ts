/**
 * Where the ground turns rocky: fields of big boulders, and patches of pale lake bed
 * showing through the sand. The rock scatter and the ground colour both read these,
 * so ledges stand on bare rock. 0..1, a pure function of world position.
 */
import { outcropTuning } from '../config/rocks.ts'
import { fbm } from './noise.ts'

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** The pad and the ground round it stay open. */
function awayFromPad(x: number, z: number): number {
  const { from, to } = outcropTuning.padClear
  return smoothstep(from, to, Math.hypot(x, z))
}

export function boulderField(x: number, z: number): number {
  const { seed, wavelength, from, to } = outcropTuning.boulders
  const clear = awayFromPad(x, z)
  if (clear === 0) return 0
  return clear * smoothstep(from, to, fbm(x, z, wavelength, 3, seed))
}

/** Where the flat rocks lie. */
export function bedrockAt(x: number, z: number): number {
  const { from, to } = outcropTuning.bedrock
  return bareBed(x, z, from, to)
}

/** How far the ground takes the colour of the bed, fading out well past the rocks. */
export function bedrockTintAt(x: number, z: number): number {
  const { from, to, strength } = outcropTuning.bedrockTint
  return strength * bareBed(x, z, from, to)
}

function bareBed(x: number, z: number, from: number, to: number): number {
  const { seed, wavelength, lavaFrom, lavaFull } = outcropTuning.bedrock
  // The plateau's east is lava: no lake bed there.
  const lake = 1 - smoothstep(lavaFrom, lavaFull, x)
  if (lake === 0) return 0
  // Long patches, as beds crop out along their strike, with a ragged edge.
  const broad = fbm(x * 0.82 + z * 0.57, (z * 0.82 - x * 0.57) * 1.9, wavelength, 2, seed)
  if (broad < from - 0.2) return 0
  return lake * smoothstep(from, to, broad + 0.2 * fbm(x, z, 7, 2, seed + 1))
}
