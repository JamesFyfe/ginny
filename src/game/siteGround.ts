/**
 * Ground marks at mission sites, baked into the terrain's vertex colour: the
 * dust-devil tracks, the boulder's furrow and the local mineral patches. Pure maths; the
 * colour is applied in groundColor.ts. On the ground itself the tracks are finer than the
 * vertices, so there the shader draws them (scene/trackNodes.ts); the map keeps the colour.
 */
import { boulderTrack, dustDevilTracks, sites, type SiteStain } from '../config/sites.ts'
import { dustDevilTuning } from '../config/urgent.ts'
import { devilLine } from './devilPath.ts'
import { fbm, hash2 } from './noise.ts'

type P = { x: number; z: number }
type Track = {
  site?: string
  points: P[]
  /** Metres along the curve at each point. */
  along: number[]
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
    const along = [0]
    for (let i = 1; i < points.length; i += 1) {
      along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
    }
    return {
      site: track.site,
      points,
      along,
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

/** Centreline used by the terrain, mission camera and map. */
export function trackForSite(site: string): readonly P[] | undefined {
  return tracks().tracks.find((track) => track.site === site)?.points
}

export function nearestOnTrack(from: P, points: readonly P[]): P {
  const nearest = { ...points[0] }
  distanceToCurve(from.x, from.z, points, nearest)
  return nearest
}

function distanceToCurve(x: number, z: number, points: readonly P[], nearest?: P): number {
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
    if (d >= best) continue
    best = d
    if (nearest) {
      nearest.x = a.x + dx * t
      nearest.z = a.z + dz * t
    }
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

/** How far from its middle a track is drawn, in half widths: room for the thin strands beside it (scene/trackNodes.ts). */
export const trackReach = 3.4
/** Metres over which a track fades in and out at its ends. */
const trackEnds = 14

/** Metres along a track start from here for the one the dust devil of the mission leaves, so the shader can tell it from the old ones. */
export const freshTrackFrom = 10_000

let drawn: Track[] | null = null

/** Every track the shader draws: the old ones, and the line the dust devil is going to take, which stays hidden until it has. */
function drawnTracks(): readonly Track[] {
  if (drawn) return drawn
  const { points, along } = devilLine()
  const { width, strength } = dustDevilTuning.track
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const fresh: Track[] = points.length < 2 ? [] : [{
    points: [...points],
    along: along.map((metres) => freshTrackFrom + metres),
    halfWidth: width / 2,
    strength,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  }]
  drawn = [...tracks().tracks, ...fresh]
  return drawn
}

/**
 * Where (x, z) lies on the nearest dust-devil track, for the ground's shader to draw it in
 * finer detail than the vertices hold: half widths across it (signed), metres along it, and
 * its strength, 0 off every track. `spacing` is the vertex grid's: strength runs on one
 * cell past the reach and the position three, so no triangle blends in a made-up value.
 */
export function writeTrackFrame(x: number, z: number, spacing: number, out: Float32Array, offset: number): void {
  out[offset] = 1e3
  out[offset + 1] = 0
  out[offset + 2] = 0
  const slack = spacing * 4.5
  let nearest = Infinity
  for (const track of drawnTracks()) {
    const reach = track.halfWidth * trackReach
    const far = reach + slack
    if (x < track.minX - far || x > track.maxX + far || z < track.minZ - far || z > track.maxZ + far) continue
    for (let i = 1; i < track.points.length; i += 1) {
      const a = track.points[i - 1]
      const b = track.points[i]
      const dx = b.x - a.x
      const dz = b.z - a.z
      if (Math.abs(x - a.x) > far + Math.abs(dx) || Math.abs(z - a.z) > far + Math.abs(dz)) continue
      const lengthSq = dx * dx + dz * dz
      if (lengthSq === 0) continue
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq))
      const ox = x - (a.x + dx * t)
      const oz = z - (a.z + dz * t)
      const d = Math.hypot(ox, oz)
      if (d >= nearest || d > far) continue
      nearest = d
      const s = track.along[i - 1] + (track.along[i] - track.along[i - 1]) * t
      const past = s - track.along[0]
      const left = track.along[track.along.length - 1] - s
      out[offset] = (dx * oz - dz * ox < 0 ? -d : d) / track.halfWidth
      out[offset + 1] = s
      out[offset + 2] = d > reach + spacing * 1.5 ? 0 : track.strength * smoothstep(0, trackEnds, past) * smoothstep(0, trackEnds, left)
    }
  }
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
  let r = Math.hypot(dx, dz) / stain.radius
  if (r >= 1) return 0
  if (stain.stretch) {
    const { by, yaw } = stain.stretch
    r = Math.hypot(dx * Math.cos(yaw) + dz * Math.sin(yaw), (dz * Math.cos(yaw) - dx * Math.sin(yaw)) * by) / stain.radius
    if (r >= 1) return 0
  }
  // Tongues and gaps at two sizes, over a long fade, so no patch shows a round outline.
  const noise = fbm(x, z, stain.radius * 0.6, 3, 912)
  const fray = fbm(x, z, stain.radius * 0.17, 2, 913)
  const reach = r + (0.42 * noise + 0.24 * fray) * smoothstep(0.1, 0.5, r)
  const opacity = stain.opacity * (1 - smoothstep(0.22, 0.8, reach)) * (1 - smoothstep(0.7, 1, r))
  switch (stain.pattern) {
    case 'ripples':
      return opacity * (0.62 + 0.38 * Math.cos(1.75 * dz + 0.25 * dx + noise))
    case 'veins': {
      const offset = Math.min(Math.abs(dz - dx * 0.4 + noise), Math.abs(dx + dz * 0.65 - noise))
      return opacity * (1 - smoothstep(0.25, 1.15, offset))
    }
    case 'polygons':
      // The cracks themselves, on bare ground: about a metre across, so the vertices hold them.
      return opacity * (1 - smoothstep(0.06, 0.24, polygonInterior(dx / 7, dz / 7)))
    default:
      return opacity * (0.92 + 0.08 * noise)
  }
}
