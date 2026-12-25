/**
 * The ruts Percy's wheels leave. It drives one fixed line, so where they lie is a pure function
 * of the map and how far they run is just its distance along the line: nothing to save, and a
 * restart that puts Percy back takes them back too. The terrain's vertices carry only where they
 * lie along and across the line; the shader draws the ruts (scene/wheelTrackNodes.ts).
 */
import { roverWheels } from '../config/tuning.ts'
import { roverPoseAt, roverRoute } from './rover.ts'

/** Metres from the line's middle to the middle of a rut, half a rut's width, and how far ahead of Percy's centre its front wheels touch. */
export const wheelRuts = {
  offset: roverWheels.reduce((sum, wheel) => sum + Math.abs(wheel.x), 0) / roverWheels.length,
  halfWidth: 0.25,
  front: -Math.min(...roverWheels.map((wheel) => wheel.z)),
} as const

/** Metres either side of the line that anything is drawn. */
export const rutReach = 1.8
/** Metres between samples of the line where it turns. Straights need only their ends. */
const turnStep = 0.4

/** A point on the line with the way Percy faces there, which swings through each corner. */
type Sample = { s: number; x: number; z: number; fx: number; fz: number }
type Piece = { a: Sample; b: Sample; minX: number; maxX: number; minZ: number; maxZ: number }

let compiled: Piece[] | null = null

function pieces(): readonly Piece[] {
  if (compiled) return compiled
  const { cumulative, blends } = roverRoute
  const total = cumulative[cumulative.length - 1]
  const at = new Set<number>([0, total])
  cumulative.forEach((s, i) => {
    const steps = Math.ceil((2 * blends[i]) / turnStep)
    for (let k = 0; k <= steps; k += 1) {
      const along = s - blends[i] + (2 * blends[i] * k) / Math.max(1, steps)
      if (along > 0 && along < total) at.add(along)
    }
  })
  const samples = [...at].sort((a, b) => a - b).map((s): Sample => {
    const { x, z, yaw } = roverPoseAt(s)
    return { s, x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw) }
  })
  compiled = samples.slice(1).map((b, i) => {
    const a = samples[i]
    return { a, b, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) }
  })
  return compiled
}

export type WheelFrameWriter = (x: number, z: number, out: Float32Array, offset: number) => void

const nothing: WheelFrameWriter = (_x, _z, out, offset) => {
  out[offset] = 1e3
  out[offset + 1] = 0
  out[offset + 2] = 0
}

/**
 * For the vertices of one chunk, `spacing` apart: metres right of Percy's line, metres along it,
 * and 1 near it or 0 well off it. As with the dust-devil tracks (writeTrackFrame), both carry on a
 * few cells past anything drawn, so no triangle blends in a made-up value. Most chunks have none.
 */
export function wheelFrames(bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, spacing: number): WheelFrameWriter {
  const far = rutReach + spacing * 4.5
  const near = pieces().filter(
    (piece) => piece.maxX + far > bounds.minX && piece.minX - far < bounds.maxX && piece.maxZ + far > bounds.minZ && piece.minZ - far < bounds.maxZ,
  )
  if (near.length === 0) return nothing
  return (x, z, out, offset) => {
    nothing(x, z, out, offset)
    let nearest = far
    for (const { a, b, minX, maxX, minZ, maxZ } of near) {
      if (x > maxX + nearest || x < minX - nearest || z > maxZ + nearest || z < minZ - nearest) continue
      // Between the two lines square to Percy at either end, so the ruts swing round with it.
      const past = (x - a.x) * a.fx + (z - a.z) * a.fz
      const short = (b.x - x) * b.fx + (b.z - z) * b.fz
      if (past < 0 || short < 0 || past + short <= 0) continue
      const t = past / (past + short)
      const dx = x - (a.x + (b.x - a.x) * t)
      const dz = z - (a.z + (b.z - a.z) * t)
      const metres = Math.hypot(dx, dz)
      // Where it crosses its own line, the first pass is the one that shows from then on.
      if (metres >= nearest) continue
      nearest = metres
      const right = dz * (a.fx + (b.fx - a.fx) * t) - dx * (a.fz + (b.fz - a.fz) * t)
      out[offset] = right < 0 ? -metres : metres
      out[offset + 1] = a.s + (b.s - a.s) * t
      out[offset + 2] = metres > rutReach + spacing * 1.5 ? 0 : 1
    }
  }
}

/** How far along the line there are ruts once Percy has driven `distance`: up to its front wheels. */
export function rutsUntil(distance: number): number {
  return distance + Math.min(Math.max(0, distance), wheelRuts.front)
}
