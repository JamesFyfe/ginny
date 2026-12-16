/**
 * Distance from the play area (config/playArea.ts), and how much of the full
 * terrain shows at a point. Distances are a cached grid, read bilinearly, so a
 * lookup is cheap enough for every terrain sample and rock candidate.
 */
import type { PlanPoint } from '../config/map.ts'
import type { PlayAreaLayout } from '../config/playArea.ts'

type P = { x: number; z: number }

type Compiled = {
  segments: { ax: number; az: number; bx: number; bz: number; radius: number }[]
  circles: { x: number; z: number; radius: number }[]
  feather: number
  spacing: number
  originX: number
  originZ: number
  columns: number
  rows: number
  grid: Float32Array | null
}

const cache = new WeakMap<PlayAreaLayout, Compiled>()

function toWorld(point: PlanPoint): P {
  return { x: point[0], z: point[1] === 0 ? 0 : -point[1] }
}

function compile(layout: PlayAreaLayout): Compiled {
  const hit = cache.get(layout)
  if (hit) return hit
  const segments: Compiled['segments'] = []
  for (const corridor of layout.corridors) {
    const points = corridor.points.map(toWorld)
    for (let i = 1; i < points.length; i += 1) {
      segments.push({ ax: points[i - 1].x, az: points[i - 1].z, bx: points[i].x, bz: points[i].z, radius: corridor.radius })
    }
  }
  const circles = layout.circles.map((circle) => ({ ...toWorld(circle.at), radius: circle.radius }))
  const spacing = layout.gridSpacing
  const originX = Math.floor(layout.bounds.minX / spacing) * spacing
  const originZ = Math.floor(layout.bounds.minZ / spacing) * spacing
  const columns = Math.ceil((layout.bounds.maxX - originX) / spacing) + 2
  const rows = Math.ceil((layout.bounds.maxZ - originZ) / spacing) + 2
  const compiled: Compiled = {
    segments,
    circles,
    feather: layout.feather,
    spacing,
    originX,
    originZ,
    columns,
    rows,
    grid: null,
  }
  cache.set(layout, compiled)
  return compiled
}

function exactDistance(x: number, z: number, area: Compiled): number {
  let best = Number.POSITIVE_INFINITY
  for (const s of area.segments) {
    const dx = s.bx - s.ax
    const dz = s.bz - s.az
    const lengthSq = dx * dx + dz * dz
    const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / lengthSq)) : 0
    const d = Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)) - s.radius
    if (d < best) best = d
  }
  for (const c of area.circles) {
    const d = Math.hypot(x - c.x, z - c.z) - c.radius
    if (d < best) best = d
  }
  return best
}

function gridFor(area: Compiled): Float32Array {
  if (area.grid) return area.grid
  const grid = new Float32Array(area.columns * area.rows)
  for (let i = 0; i < area.columns; i += 1) {
    const x = area.originX + i * area.spacing
    for (let j = 0; j < area.rows; j += 1) grid[i * area.rows + j] = exactDistance(x, area.originZ + j * area.spacing, area)
  }
  area.grid = grid
  return grid
}

/**
 * Signed metres from the play area's edge: negative inside. One metre of
 * travel never changes it by more than about a metre.
 */
export function playDistance(x: number, z: number, layout: PlayAreaLayout): number {
  const area = compile(layout)
  const u = (x - area.originX) / area.spacing
  const v = (z - area.originZ) / area.spacing
  if (u < 0 || v < 0 || u >= area.columns - 1 || v >= area.rows - 1) return exactDistance(x, z, area)
  const grid = gridFor(area)
  const i = Math.floor(u)
  const j = Math.floor(v)
  const fu = u - i
  const fv = v - j
  const rows = area.rows
  const a = grid[i * rows + j]
  const b = grid[(i + 1) * rows + j]
  const c = grid[i * rows + j + 1]
  const d = grid[(i + 1) * rows + j + 1]
  return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv
}

/** Exact distance, without the grid. For tests and one-off checks. */
export function playDistanceExact(x: number, z: number, layout: PlayAreaLayout): number {
  return exactDistance(x, z, compile(layout))
}

/** 1 inside the play area, falling smoothly to 0 one feather outside it. */
export function playDetail(x: number, z: number, layout: PlayAreaLayout): number {
  const d = playDistance(x, z, layout)
  if (d <= 0) return 1
  const feather = layout.feather
  if (d >= feather) return 0
  const t = d / feather
  return 1 - t * t * (3 - 2 * t)
}

/**
 * How a rectangle sits against the play area: 'sand' when no point of it gets
 * any full terrain, 'full' when every point gets all of it, 'edge' otherwise.
 * `pad` widens the rectangle on every side first.
 */
export function playCoverage(
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  layout: PlayAreaLayout,
  pad = 0,
): 'sand' | 'full' | 'edge' {
  const cx = (bounds.minX + bounds.maxX) / 2
  const cz = (bounds.minZ + bounds.maxZ) / 2
  const half = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2 + pad
  const d = exactDistance(cx, cz, compile(layout))
  // The grid can be off by a few metres near a corridor's corner, so leave room.
  const slack = layout.gridSpacing
  if (d - half >= layout.feather + slack) return 'sand'
  if (d + half <= -slack) return 'full'
  return 'edge'
}

/** True when (x, z) lies outside the meshed sand. */
export function outsideWorld(x: number, z: number, layout: PlayAreaLayout): boolean {
  const b = layout.bounds
  return x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ
}

/** Metres from (x, z) to the nearest edge of the meshed sand: negative outside. */
export function worldEdgeDistance(x: number, z: number, layout: PlayAreaLayout): number {
  const b = layout.bounds
  return Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z)
}
