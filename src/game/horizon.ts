/**
 * Relief of the mountains on the horizon (config/horizon.ts). Pure: a heightfield
 * laid out by bearing and distance, seen from the middle of the ring. Every column
 * of the picture holds the slopes in view there, from the horizon up to the crest.
 */
import type { HorizonMassif, HorizonShield } from '../config/horizon.ts'
import { hash2 } from './noise.ts'

export type HorizonSpec = {
  columns: number
  rows: number
  steps: number
  depth: number
  wavelength: number
  octaves: number
  seed: number
  swell: number
  swellDepth: number
  peak: number
  massifs: readonly HorizonMassif[]
  shield: HorizonShield
}

export type HorizonRelief = {
  columns: number
  rows: number
  /** Elevation of the crest in each column, degrees. Column `i` is centred on bearing (i + 0.5) · 360 / columns. */
  crest: Float32Array
  /**
   * Four values per texel, rows from the horizon up: the slope's normal, x and z in
   * world space; how far back in the belt it stands, 0..1; the column's crest, as the
   * tangent of its elevation.
   */
  texels: Float32Array
}

const degrees = Math.PI / 180

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Degrees from `a` to `b` the short way round, 0..180. */
function bearingGap(a: number, b: number): number {
  const d = (((a - b) % 360) + 360) % 360
  return d > 180 ? 360 - d : d
}

/** Gradient noise, about -1..1, that repeats every `period` cells of x. */
function ringNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const corner = (dx: number, dy: number) => {
    const turn = 2 * Math.PI * hash2((((x0 + dx) % period) + period) % period, y0 + dy, seed)
    return Math.cos(turn) * (fx - dx) + Math.sin(turn) * (fy - dy)
  }
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const u = ease(fx)
  const low = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * u
  const high = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * u
  return (low + (high - low) * ease(fy)) * 1.5
}

/** Sharp crests with spurs running off them, 0..1. The small ridges ride on the big ones and leave the valleys smooth. */
function ridges(bearing: number, away: number, spec: HorizonSpec): number {
  let sum = 0
  let weight = 0
  let amplitude = 1
  let carried = 1
  let cells = Math.max(3, Math.round(360 / spec.wavelength))
  for (let octave = 0; octave < spec.octaves; octave += 1) {
    const scale = cells / 360
    const fold = 1 - Math.min(1, Math.abs(ringNoise(bearing * scale, (away / degrees) * scale, cells, spec.seed + octave)))
    const ridge = fold * fold * carried
    sum += ridge * amplitude
    weight += amplitude
    carried = Math.min(1, ridge * 1.6)
    amplitude *= 0.42
    cells *= 2
  }
  return sum / weight
}

/** Elevation of the highest peaks at a bearing, degrees. */
export function peakAt(spec: HorizonSpec, bearing: number): number {
  let peak = spec.peak
  for (const massif of spec.massifs) {
    const t = bearingGap(bearing, massif.bearing) / massif.halfWidth
    peak += (massif.peak - spec.peak) * (1 - smoothstep(0.35, 1, t))
  }
  return peak
}

/** A broad shield volcano: long flanks that ease out into the plain, and a caldera on top. */
export function shieldElevation(shield: HorizonShield, bearing: number): number {
  const t = bearingGap(bearing, shield.bearing) / shield.halfWidth
  if (t >= 1) return 0
  const dip = t < shield.caldera ? shield.calderaDepth * (1 - (t / shield.caldera) ** 2) : 0
  return shield.top * (1 - t ** 2.2) * (1 - smoothstep(0.7, 1, t) * 0.6) - dip
}

/** Elevation of the ground, degrees, `back` of the way through the belt. */
function elevationAt(spec: HorizonSpec, bearing: number, back: number, peak: number, shield: number): number {
  const rise = smoothstep(0, 0.2, back) * (0.4 + 0.6 * smoothstep(0.1, 0.75, back))
  const under = Math.min(1, shield / spec.shield.top)
  const swells = Math.round(360 / spec.swell)
  const away = 1 + back * spec.depth
  const swell = 1 - spec.swellDepth * smoothstep(-0.45, 0.55, ringNoise((bearing * swells) / 360, (away / degrees) * (swells / 360), swells, spec.seed + 40))
  const range = peak * swell * rise * (0.12 + 0.88 * ridges(bearing, away, spec)) * (1 - 0.55 * under)
  const flank = shield * smoothstep(0.35, 0.95, back)
  // A soft maximum: the foothills run up into the flanks without a crease.
  const blend = 0.25 * Math.min(1, shield)
  const over = Math.max(0, blend - Math.abs(range - flank))
  return Math.max(range, flank) + (blend > 0 ? (over * over) / (4 * blend) : 0)
}

export function buildHorizon(spec: HorizonSpec): HorizonRelief {
  const { columns, rows, steps } = spec
  const line = steps + 1
  const across = 360 / columns
  /** Heights and distances in ring radii. */
  const heights = new Float32Array(columns * line)
  const distance = (step: number) => 1 + (step / steps) * spec.depth
  for (let i = 0; i < columns; i += 1) {
    const bearing = (i + 0.5) * across
    const peak = peakAt(spec, bearing)
    const shield = shieldElevation(spec.shield, bearing)
    for (let k = 0; k < line; k += 1) {
      heights[i * line + k] = Math.tan(elevationAt(spec, bearing, k / steps, peak, shield) * degrees) * distance(k)
    }
  }

  const crest = new Float32Array(columns)
  const texels = new Float32Array(columns * rows * 4)
  const normal = { x: 0, z: 0 }
  const normalAt = (i: number, k: number) => {
    const left = heights[((i + columns - 1) % columns) * line + k]!
    const right = heights[((i + 1) % columns) * line + k]!
    const front = Math.max(0, k - 1)
    const behind = Math.min(steps, k + 1)
    const along = (right - left) / (2 * across * degrees * distance(k))
    const away = (heights[i * line + behind]! - heights[i * line + front]!) / (distance(behind) - distance(front))
    const size = Math.hypot(along, away, 1)
    const b = (i + 0.5) * across * degrees
    // East of the bearing is (cos, sin) and straight out is (sin, -cos), in x and z.
    normal.x = (-along * Math.cos(b) - away * Math.sin(b)) / size
    normal.z = (-along * Math.sin(b) + away * Math.cos(b)) / size
  }

  for (let i = 0; i < columns; i += 1) {
    let top = 0
    for (let k = 0; k < line; k += 1) top = Math.max(top, heights[i * line + k]! / distance(k))
    crest[i] = Math.atan(top) / degrees
    // Up the column, the first ground from the front that reaches each row is what shows there.
    let k = 1
    for (let j = 0; j < rows; j += 1) {
      const aim = (top * (j + 0.5)) / rows
      while (k < steps && heights[i * line + k]! / distance(k) < aim) k += 1
      const low = heights[i * line + k - 1]! / distance(k - 1)
      const high = heights[i * line + k]! / distance(k)
      const share = high > low ? Math.min(1, Math.max(0, (aim - low) / (high - low))) : 1
      normalAt(i, k - 1)
      const { x, z } = normal
      normalAt(i, k)
      const at = (j * columns + i) * 4
      texels[at] = x + (normal.x - x) * share
      texels[at + 1] = z + (normal.z - z) * share
      texels[at + 2] = (k - 1 + share) / steps
      texels[at + 3] = top
    }
  }
  return { columns, rows, crest, texels }
}
