/**
 * Old lava flows on the volcano, frozen where they stopped. Each follows a
 * line of points downhill and widens as it goes. Everything about a flow is
 * read from how far across it a point lies, so its bands run along it, bend
 * with it and close in nested loops round its tip.
 *
 * A sheet is the broad kind: a plain of lava with a lobed edge a few metres high,
 * which ran round the hills in its way and left them standing as islands.
 */
import { hillRise, type Hill } from './hills.ts'
import { fbm } from './noise.ts'

type P = { x: number; z: number }

export type LavaFlow = {
  points: P[]
  widths: number[]
  /** Metres along the line at each point. */
  along: number[]
  thickness: number
  reach: { minX: number; maxX: number; minZ: number; maxZ: number }
  sheet?: LavaSheet
}

export type LavaSheet = {
  outline: P[]
  /** Hollows it never filled, where the older ground shows. */
  windows: { p: P; radius: number }[]
  /** Hills it ran round. */
  islands: Hill[]
  /** Where its edge slopes gently enough to drive up, and how far that reaches. */
  ramp: { p: P; radius: number }
  /** Where a cave mouth breaks its edge: it thins to nothing there. */
  mouth: { p: P; radius: number }
  /** East of `from` it passes under younger flows, and is gone by `to`. */
  under: { from: number; to: number }
}

export type LavaSample = {
  /** 1 on the flow, 0 off it, with a short ragged edge. */
  cover: number
  /** 1 on the flow and on the ground it buried beside it. */
  bed: number
  /** Metres the flows stand above the ground under them. */
  height: number
  /** The same for the sheet. Hills stand through it, so it is a level to fill to, not to add. */
  sheet: number
  /** -1 in the trough between two bands, 1 on a crest. */
  band: number
  /** Metres out from the middle and down the line. */
  across: number
  along: number
}

export function lavaSample(): LavaSample {
  return { cover: 0, bed: 0, height: 0, sheet: 0, band: 0, across: 0, along: 0 }
}

export function compileLava(points: P[], widths: readonly number[], thickness: number): LavaFlow {
  const along = [0]
  for (let i = 1; i < points.length; i += 1) {
    along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
  }
  const pad = Math.max(...widths) * 2.7 + 72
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

export function compileSheet(sheet: LavaSheet, thickness: number): LavaFlow {
  const pad = 150
  const xs = sheet.outline.map((p) => p.x)
  const zs = sheet.outline.map((p) => p.z)
  return {
    points: [],
    widths: [],
    along: [],
    thickness,
    reach: { minX: Math.min(...xs) - pad, maxX: Math.max(...xs) + pad, minZ: Math.min(...zs) - pad, maxZ: Math.max(...zs) + pad },
    sheet,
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
  out.cover = out.bed = out.height = out.sheet = out.band = out.across = out.along = 0
  let near = false
  let bent = false
  let px = x
  let pz = z
  for (const flow of flows) {
    if (x < flow.reach.minX || x > flow.reach.maxX || z < flow.reach.minZ || z > flow.reach.maxZ) continue
    if (flow.sheet) {
      if (sheetAt(x, z, flow, flow.sheet, out)) near = true
      continue
    }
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
  // The bulges below reach well past the line. Cut short, they would end in a step.
  if (q > 2.7) return false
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
  // No ridges yet where it left the vent, so no stripes either.
  out.band = band * smoothstep(20, 130, along)
  out.across = q * width
  out.along = along
  return true
}

/** Metres to an outline, negative inside. */
function edgeDistance(x: number, z: number, points: readonly P[]): number {
  let best = Infinity
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[j]
    const b = points[i]
    const ux = b.x - a.x
    const uz = b.z - a.z
    const t = Math.min(1, Math.max(0, ((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz)))
    best = Math.min(best, (x - a.x - ux * t) ** 2 + (z - a.z - uz * t) ** 2)
    if (a.z > z !== b.z > z && x < (ux * (z - a.z)) / uz + a.x) inside = !inside
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best)
}

/** Adds a sheet to `out`. List it before the flows that ran over it. */
function sheetAt(x: number, z: number, flow: LavaFlow, sheet: LavaSheet, out: LavaSample): boolean {
  let d = edgeDistance(x, z, sheet.outline)
  if (d > 130) return false
  for (const { p, radius } of sheet.windows) {
    const away = Math.hypot(x - p.x, z - p.z)
    if (away < radius + 90) d = Math.max(d, radius - away)
  }
  // Fingers and bays along the edge: broad lobes, each with smaller ones breaking out of it.
  const toRamp = Math.hypot(x - sheet.ramp.p.x, z - sheet.ramp.p.z)
  const ramp = 1 - smoothstep(sheet.ramp.radius * 0.45, sheet.ramp.radius, toRamp)
  if (d > -150) {
    d += (1 - 0.7 * ramp) * (105 * fbm(x, z, 250, 2, 890) + 44 * fbm(x, z, 84, 2, 891)) + (1 - ramp) * 12 * fbm(x, z, 24, 2, 892)
  }
  if (d >= 0) return false
  const inside = -d
  // Most of the edge is a steep, rounded bank of broken crust. In places it thinned out instead.
  const thin = smoothstep(0.06, 0.3, fbm(x, z, 190, 2, 893))
  const run = (12 + 34 * thin) * (1 - ramp) + 118 * ramp
  const t = Math.min(1, inside / run)
  const bank = ramp > 0 ? (1 - ramp) * (1 - (1 - t) ** 2.2) + ramp * t * t * (3 - 2 * t) : 1 - (1 - t) ** 2.2
  const east = 1 - smoothstep(sheet.under.from, sheet.under.to, x + 240 * fbm(x, z, 330, 3, 899))
  const mouth = smoothstep(sheet.mouth.radius * 0.45, sheet.mouth.radius, Math.hypot(x - sheet.mouth.p.x, z - sheet.mouth.p.z))
  const full = flow.thickness * bank * mouth
  let stand = 0
  for (const island of sheet.islands) {
    if (Math.abs(x - island.x) > island.rx + island.ry || Math.abs(z - island.z) > island.rx + island.ry) continue
    stand = Math.max(stand, island.height * hillRise(x, z, island))
  }
  const dry = 1 - smoothstep(full - 1.5, full + 1, stand)
  out.sheet = full * east
  out.bed = Math.max(out.bed, smoothstep(0, 0.35, t) * east * mouth * dry)
  out.cover = Math.max(out.cover, smoothstep(0, 5, inside) * east * mouth * dry)
  // Bands follow the edge where it slowed and wander across the open plain.
  const buckle = fbm(x, z, 120, 3, 876)
  const open = smoothstep(40, 150, inside)
  const course = inside * (1 - open) + open * (0.8 * z + 0.45 * x)
  out.band = Math.sin(course / 7 + 6 * buckle)
  out.across = 0.8 * z + 0.45 * x + 34 * buckle
  out.along = 0.87 * x - 0.4 * z + 40 * fbm(x, z, 170, 2, 894)
  return true
}
