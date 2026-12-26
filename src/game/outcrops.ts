/**
 * Where the ground turns rocky: fields of big boulders, and patches of pale lake bed
 * showing through the sand. The rock scatter and the ground colour both read these,
 * so ledges stand on bare rock. 0..1, a pure function of world position.
 */
import { groundRocks, outcropTuning } from '../config/rocks.ts'
import { terrainTuning } from '../config/tuning.ts'
import { compileMap, groundKind, type GroundKind } from './map.ts'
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

/** Where the flat rocks lie. No lake bed shows through lava: scale it by `lakeShare`. */
export function bedrockAt(x: number, z: number): number {
  const { from, to } = outcropTuning.bedrock
  return bareBed(x, z, from, to)
}

/** How far the ground takes the colour of the bed, fading out well past the rocks. */
export function bedrockTintAt(x: number, z: number): number {
  const { from, to, strength } = outcropTuning.bedrockTint
  const bed = bareBed(x, z, from, to)
  if (bed === 0 || !terrainTuning.map) return strength * bed
  return strength * bed * lakeShare(groundKind(x, z, compileMap(terrainTuning.map), kind))
}

const kind: GroundKind = { lava: 0, sinter: 0, breccia: 0 }

/** How much of the old lake bed is still at the surface, 0..1. Lava and silica lie over it. */
export function lakeShare({ lava, sinter }: GroundKind): number {
  return (1 - smoothstep(0, groundRocks.lavaFull, lava)) * (1 - smoothstep(0, 0.6, sinter))
}

function bareBed(x: number, z: number, from: number, to: number): number {
  const { seed, wavelength } = outcropTuning.bedrock
  // Long patches, as beds crop out along their strike, with a ragged edge.
  const broad = fbm(x * 0.82 + z * 0.57, (z * 0.82 - x * 0.57) * 1.9, wavelength, 2, seed)
  if (broad < from - 0.2) return 0
  return smoothstep(from, to, broad + 0.2 * fbm(x, z, 7, 2, seed + 1))
}
