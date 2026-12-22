/**
 * Old lava flows on the volcano, frozen where they stopped. Each follows a
 * line of points downhill and widens as it goes. Everything about a flow is
 * read from how far across it a point lies, so its bands run along it, bend
 * with it and close in nested loops round its tip.
 */
import { fbm } from './noise.ts'

type P = { x: number; z: number }

export type LavaFlow = {
  points: P[]
  widths: number[]
  /** Metres along the line at each point. */
  along: number[]
  thickness: number
  reach: { minX: number; maxX: number; minZ: number; maxZ: number }
}

export type LavaSample = {
  /** 1 on the flow, 0 off it, with a short ragged edge. */
  cover: number
  /** 1 on the flow and on the ground it buried beside it. */
  bed: number
  /** Metres the flow stands above the ground under it. */
  height: number
  /** -1 in the trough between two bands, 1 on a crest. */
  band: number
  /** Metres out from the middle and down the line. */
  across: number
  along: number
}

export function lavaSample(): LavaSample {
  return { cover: 0, bed: 0, height: 0, band: 0, across: 0, along: 0 }
}

export function compileLava(points: P[], widths: readonly number[], thickness: number): LavaFlow {
  const along = [0]
  for (let i = 1; i < points.length; i += 1) {
    along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
  }
  const pad = Math.max(...widths) * 1.8 + 60
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return {
    points,
    widths: [...widths],
    along,
    thickness,
    reach: { minX: Math.min(...xs) - pad, maxX: Math.max(...xs) + pad, minZ: Math.min(...zs) - pad, maxZ: Math.max(...zs) + pad },
  }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Bands from the middle of a flow to its edge. */
const bands = 4.5

/**
 * The flow at a world point, written into `out`. False, with `out` cleared,
 * when none is near. Where flows overlap the higher one covers the other, so
 * the ground never steps between them.
 */
export function lavaAt(x: number, z: number, flows: readonly LavaFlow[], out: LavaSample): boolean {
  out.cover = out.bed = out.height = out.band = out.across = out.along = 0
  let near = false
  let bent = false
  let px = x
  let pz = z
  for (const flow of flows) {
    if (x < flow.reach.minX || x > flow.reach.maxX || z < flow.reach.minZ || z > flow.reach.maxZ) continue
    if (!bent) {
      // The melt wandered: bend the straight stretches between points.
      px = x + 52 * fbm(x, z, 230, 2, 870) + 19 * fbm(x, z, 88, 2, 871)
      pz = z + 52 * fbm(x, z, 230, 2, 872) + 19 * fbm(x, z, 88, 2, 873)
      bent = true
    }
    if (flowAt(x, z, px, pz, flow, out)) near = true
  }
  return near
}

/** Adds one flow to `out`. `(px, pz)` is the point after the flows' bends. */
function flowAt(x: number, z: number, px: number, pz: number, flow: LavaFlow, out: LavaSample): boolean {
  let q = Infinity
  let width = 0
  let along = 0
  let total = 0
  for (let i = 1; i < flow.points.length; i += 1) {
    const a = flow.points[i - 1]
    const b = flow.points[i]
    const ux = b.x - a.x
    const uz = b.z - a.z
    const t = Math.min(1, Math.max(0, ((px - a.x) * ux + (pz - a.z) * uz) / (ux * ux + uz * uz)))
    const w = flow.widths[i - 1] + (flow.widths[i] - flow.widths[i - 1]) * t
    const d = Math.hypot(px - a.x - ux * t, pz - a.z - uz * t) / w
    q = Math.min(q, d)
    // Blend the distance down the line, which would jump across the inside of a bend.
    const share = (1 / (d * d + 0.02)) ** 4
    width += w * share
    along += (flow.along[i - 1] + (flow.along[i] - flow.along[i - 1]) * t) * share
    total += share
  }
  if (q > 1.9) return false
  width /= total
  along /= total
  // Bulges and embayments along the margin, larger where the flow spreads out.
  q *= 1 + 0.42 * fbm(x, z, 60 + width, 3, 874)
  const bed = 1 - smoothstep(0.85, 1.55, q)
  if (bed <= 0) return false
  out.bed = Math.max(out.bed, bed)
  const cover = 1 - smoothstep(0.93, 1.05, q + 0.05 * fbm(x, z, 9, 2, 875))
  if (cover <= 0) return true
  const length = flow.along[flow.along.length - 1]
  const thick = flow.thickness * Math.min(1, width / 36) * smoothstep(0, 140, along)
  // The skin stood at the edges while the middle drained away: levees with a sunken channel.
  const channel = (1 - smoothstep(0.1, 0.62, q)) * (0.62 - 0.4 * smoothstep(0.6, 1, along / length))
  // The skin sheared into bands that run with the flow, buckled where it slowed.
  const buckle = fbm(x, z, 120, 3, 876)
  const shear = Math.sin(q * bands * Math.PI * 2 + 5.5 * buckle + along * 0.004)
  // Across the wide lower reaches it rode up into pressure ridges that bow downhill.
  const crowd = smoothstep(-0.12, 0.28, fbm(x, z, 150, 2, 879)) * smoothstep(34, 70, width) * (1 - 0.7 * q)
  const bow = Math.sin((along + 0.8 * q * q * width) / 4.1 + 6 * buckle)
  const band = shear * (1 - crowd) + bow * crowd
  const wave = Math.min(2.4, (width / bands) * 0.13) * (0.75 + 1.1 * fbm(x, z, 88, 2, 880))
  const wrinkle = Math.sin((along + 0.9 * q * q * width) / 1.9 + 4 * fbm(x, z, 40, 2, 877))
  const inside = 1 - smoothstep(0.8, 1, q)
  const height = thick * (1 - smoothstep(0.68, 1.05, q)) * (1 - channel) * (1 + 0.5 * fbm(x, z, 105, 2, 881))
    + inside * (wave * band + 0.35 * wrinkle * (1 - q)) * smoothstep(0, 90, along)
    // Broken clinker, piled deepest along the margins.
    + cover * (1.6 + 2.2 * smoothstep(0.5, 0.9, q)) * fbm(x, z, 14, 3, 878)
  if (out.cover > 0 && height <= out.height) {
    out.cover = Math.max(out.cover, cover)
    return true
  }
  out.cover = Math.max(out.cover, cover)
  out.height = Math.max(0, height)
  out.band = band
  out.across = q * width
  out.along = along
  return true
}
