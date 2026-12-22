/**
 * Silhouettes for the horizon ring (config/horizon.ts). Pure: builds unit-ring
 * vertices and the per-vertex values the scene repaints from as the sky changes.
 */
import type { HorizonRange, HorizonShield } from '../config/horizon.ts'

export type HorizonSpec = {
  radius: number
  below: number
  step: number
  taper: number
  ranges: readonly HorizonRange[]
  shields: readonly HorizonShield[]
}

export type HorizonMesh = {
  /** xyz per vertex, metres, around the origin. */
  positions: Float32Array
  /** Per vertex: 0 haze-free rock .. 1 lost in the horizon colour. */
  haze: Float32Array
  /** Per vertex: bearing, radians clockwise from north. For sunlit and shaded sides. */
  bearing: Float32Array
  indices: Uint32Array
}

const degrees = Math.PI / 180

function hash1(i: number, seed: number): number {
  const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Smooth noise along the ring, 0..1, with a whole number of cells so it closes up at 360°. */
function ringNoise(bearing: number, wavelength: number, seed: number): number {
  const cells = Math.max(3, Math.round(360 / wavelength))
  const u = (((bearing % 360) + 360) % 360) / (360 / cells)
  const i = Math.floor(u)
  const f = u - i
  const a = hash1(i % cells, seed)
  const b = hash1((i + 1) % cells, seed)
  const t = f * f * (3 - 2 * f)
  return a + (b - a) * t
}

/** Sharp-crested ridges: folded noise, several octaves. */
function ridges(bearing: number, wavelength: number, seed: number): number {
  let sum = 0
  let weight = 0
  let amplitude = 1
  let length = wavelength
  for (let octave = 0; octave < 4; octave += 1) {
    const n = ringNoise(bearing, length, seed + octave * 17)
    sum += (1 - Math.abs(2 * n - 1)) * amplitude
    weight += amplitude
    amplitude *= 0.5
    length *= 0.5
  }
  return sum / weight
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Degrees from `a` to `b` the short way round, 0..180. */
function bearingGap(a: number, b: number): number {
  const d = (((a - b) % 360) + 360) % 360
  return d > 180 ? 360 - d : d
}

/** Peak elevation of a range at a bearing, degrees, or null where the range is absent. */
export function rangeElevation(range: HorizonRange, bearing: number, taper: number): number | null {
  let share = 1
  if (range.arcs) {
    share = 0
    for (const arc of range.arcs) {
      // Unwrap so the bearing falls in [from, from + 360).
      const b = bearing < arc.from ? bearing + 360 : bearing
      if (b > arc.to) continue
      share = Math.max(share, smoothstep(0, taper, Math.min(b - arc.from, arc.to - b)))
    }
    if (share <= 0) return null
  }
  const crest = ridges(bearing, range.wavelength, range.seed) ** 1.6
  return (range.base + (range.peak - range.base) * crest) * share
}

/** A broad shield volcano: a cliff round its foot, long gentle flanks and a caldera on top. */
export function shieldElevation(shield: HorizonShield, bearing: number): number | null {
  const t = bearingGap(bearing, shield.bearing) / shield.halfWidth
  const foot = 0.035
  if (t >= 1 + foot) return null
  if (t >= 1) return shield.scarp * (1 - (t - 1) / foot)
  let e = shield.scarp + (shield.top - shield.scarp) * (1 - t ** 2.2)
  if (t < shield.caldera) e -= shield.calderaDepth * (1 - (t / shield.caldera) ** 2)
  // A little roughness so the flanks are not a ruled curve.
  e += (ringNoise(bearing, 1.6, 71) - 0.5) * 0.05
  return e
}

/**
 * One strip per range or shield, far ones first: drawn in index order with no
 * depth test, nearer silhouettes cover farther ones. Each column has three
 * vertices: under the horizon, at it, and at the crest.
 */
export function buildHorizon(spec: HorizonSpec): HorizonMesh {
  const positions: number[] = []
  const haze: number[] = []
  const bearings: number[] = []
  const indices: number[] = []
  const columns = Math.round(360 / spec.step)

  const strip = (elevationAt: (bearing: number) => number | null, layerHaze: number) => {
    let previous = -1
    for (let k = 0; k <= columns; k += 1) {
      const bearing = k * spec.step
      const e = elevationAt(bearing % 360)
      if (e == null || e <= 0) {
        previous = -1
        continue
      }
      // Fade the foot along with the crest at the ends of partial ranges.
      // Otherwise their below-horizon strips end in a visible vertical edge.
      const hazeAtCrest = 1 - (1 - layerHaze) * smoothstep(0, 0.35, e)
      const first = positions.length / 3
      const b = bearing * degrees
      const sx = Math.sin(b)
      const sz = -Math.cos(b)
      for (const [elevation, mist] of [
        [-spec.below, 1],
        [0, Math.min(1, hazeAtCrest + 0.22)],
        [e, hazeAtCrest],
      ] as const) {
        const a = elevation * degrees
        const flat = Math.cos(a) * spec.radius
        positions.push(sx * flat, Math.sin(a) * spec.radius, sz * flat)
        haze.push(mist)
        bearings.push(b)
      }
      if (previous >= 0) {
        for (let level = 0; level < 2; level += 1) {
          const a = previous + level
          const c = first + level
          // Wound to face the centre, where the camera is.
          indices.push(a, a + 1, c, a + 1, c + 1, c)
        }
      }
      previous = first
    }
  }

  const [farthest, ...nearer] = spec.ranges
  if (farthest) strip((bearing) => rangeElevation(farthest, bearing, spec.taper), farthest.haze)
  for (const shield of spec.shields) strip((bearing) => shieldElevation(shield, bearing), shield.haze)
  for (const range of nearer) strip((bearing) => rangeElevation(range, bearing, spec.taper), range.haze)

  return {
    positions: new Float32Array(positions),
    haze: new Float32Array(haze),
    bearing: new Float32Array(bearings),
    indices: new Uint32Array(indices),
  }
}
