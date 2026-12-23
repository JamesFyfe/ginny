/**
 * Ground marks at mission sites, baked into the terrain's vertex colour: the
 * dust-devil tracks, the boulder's furrow and the local mineral patches. Pure maths; the
 * colour is applied in groundColor.ts.
 */
import { boulderTrack, dustDevilTracks, sites, type SiteStain } from '../config/sites.ts'
import { fbm, hash2 } from './noise.ts'

type P = { x: number; z: number }
type Track = {
  points: P[]
  halfWidth: number
  strength: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Metres between resampled points on a track curve. */
const curveStep = 1.2

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Uniform Catmull-Rom through every control point. */
export function trackCurve(control: readonly (readonly [number, number])[], step = curveStep): P[] {
  const pts = control.map(([x, z]) => ({ x, z }))
  if (pts.length < 2) return pts
  const out: P[] = [pts[0]]
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const count = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / step))
    for (let k = 1; k <= count; k += 1) {
      const t = k / count
      const t2 = t * t
      const t3 = t2 * t
      const blend = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push({ x: blend(p0.x, p1.x, p2.x, p3.x), z: blend(p0.z, p1.z, p2.z, p3.z) })
    }
  }
  return out
}

let compiled: { tracks: Track[]; minX: number; maxX: number; minZ: number; maxZ: number } | null = null

function tracks() {
  if (compiled) return compiled
  const list = dustDevilTracks.map((track): Track => {
    const points = trackCurve(track.points)
    const halfWidth = track.width / 2
    return {
      points,
      halfWidth,
      strength: track.strength,
      minX: Math.min(...points.map((p) => p.x)) - halfWidth,
      maxX: Math.max(...points.map((p) => p.x)) + halfWidth,
      minZ: Math.min(...points.map((p) => p.z)) - halfWidth,
      maxZ: Math.max(...points.map((p) => p.z)) + halfWidth,
    }
  })
  compiled = {
    tracks: list,
    minX: Math.min(...list.map((t) => t.minX)),
    maxX: Math.max(...list.map((t) => t.maxX)),
    minZ: Math.min(...list.map((t) => t.minZ)),
    maxZ: Math.max(...list.map((t) => t.maxZ)),
  }
  return compiled
}

function distanceToCurve(x: number, z: number, points: readonly P[]): number {
  let best = Infinity
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const lengthSq = dx * dx + dz * dz
    const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq)) : 0
    const ox = x - (a.x + dx * t)
    const oz = z - (a.z + dz * t)
    const d = ox * ox + oz * oz
    if (d < best) best = d
  }
  return Math.sqrt(best)
}

/** 0..1: how strongly a dust-devil track darkens the ground here. */
export function trackShade(x: number, z: number): number {
  const all = tracks()
  if (x < all.minX || x > all.maxX || z < all.minZ || z > all.maxZ) return 0
  let shade = 0
  for (const track of all.tracks) {
    if (x < track.minX || x > track.maxX || z < track.minZ || z > track.maxZ) continue
    const d = distanceToCurve(x, z, track.points)
    if (d >= track.halfWidth) continue
    const core = 1 - smoothstep(track.halfWidth * 0.3, track.halfWidth, d)
    shade = Math.max(shade, core * track.strength)
  }
  if (shade === 0) return 0
  // Scoured dust comes off unevenly, so the line is patchy along its length.
  return shade * (0.72 + 0.28 * (fbm(x, z, 9, 2, 733) * 0.5 + 0.5))
}

const furrow = trackCurve(boulderTrack.points)
const furrowReach = boulderTrack.width / 2
const furrowBox = {
  minX: Math.min(...furrow.map((p) => p.x)) - furrowReach,
  maxX: Math.max(...furrow.map((p) => p.x)) + furrowReach,
  minZ: Math.min(...furrow.map((p) => p.z)) - furrowReach,
  maxZ: Math.max(...furrow.map((p) => p.z)) + furrowReach,
}

/** 0..1: how dark the furrow behind the rolled boulder is here. */
export function furrowShade(x: number, z: number): number {
  if (x < furrowBox.minX || x > furrowBox.maxX || z < furrowBox.minZ || z > furrowBox.maxZ) return 0
  const d = distanceToCurve(x, z, furrow)
  if (d >= furrowReach) return 0
  return boulderTrack.strength * (1 - smoothstep(furrowReach * 0.45, furrowReach, d))
}

/** Distance from the cracks between frozen polygons, in cells. */
function polygonInterior(x: number, z: number): number {
  let first = Infinity
  let second = Infinity
  for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i += 1) {
    for (let j = Math.floor(z) - 1; j <= Math.floor(z) + 1; j += 1) {
      const r = Math.hypot(x - i - hash2(i, j, 408), z - j - hash2(i, j, 409))
      if (r < first) {
        second = first
        first = r
      } else if (r < second) second = r
    }
  }
  return second - first
}

/** An irregular edge and natural patterns, following the terrain at every LOD. */
export function mineralShade(stain: SiteStain, x: number, z: number): number {
  const site = sites[stain.site]
  const dx = x - site.x
  const dz = z - site.z
  const r = Math.hypot(dx, dz) / stain.radius
  if (r >= 1) return 0
  const noise = fbm(x, z, stain.radius * 0.6, 3, 912)
  const edge = 0.8 + 0.2 * noise
  const opacity = stain.opacity * (1 - smoothstep(edge * 0.65, edge, r))
  switch (stain.pattern) {
    case 'ripples':
      return opacity * (0.62 + 0.38 * Math.cos(1.75 * dz + 0.25 * dx + noise))
    case 'veins': {
      const offset = Math.min(Math.abs(dz - dx * 0.4 + noise), Math.abs(dx + dz * 0.65 - noise))
      return opacity * (1 - smoothstep(0.25, 1.15, offset))
    }
    case 'polygons':
      return opacity * smoothstep(0.025, 0.18, polygonInterior(dx / 6, dz / 6))
    default:
      return opacity * (0.92 + 0.08 * noise)
  }
}
