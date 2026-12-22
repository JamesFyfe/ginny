/**
 * The ground sampled on a fixed world grid, in square tiles.
 *
 * The physics builds one heightfield collider per tile around the craft, and
 * the nearest terrain chunks draw the same samples, so what the feet touch is
 * what the screen shows. Both cut each cell along the (x0, z1)–(x1, z0)
 * diagonal: that is how Rapier triangulates a heightfield.
 */
import type { TerrainSampler } from './terrain.ts'

/** Metres between samples. The finest terrain LOD uses the same grid. */
export const tileSpacing = 1
/** Cells along one tile edge. */
export const tileCells = 64
/** Tile edge, metres. Tiles start at multiples of this from the origin. */
export const tileSize = tileCells * tileSpacing
/**
 * Metres between samples on plain sand, far from the play area. Matches the
 * coarsest terrain chunk level, which is the only one sand chunks are built at.
 */
export const sandTileSpacing = 16

export type HeightTile = {
  tx: number
  tz: number
  /** World position of sample (0, 0). */
  originX: number
  originZ: number
  /** Samples per edge: denser at the crater lip and coarser on plain sand. Neighbours share their edge samples. */
  points: number
  /** Column-major like Rapier: the sample at x index i, z index j is heights[i * points + j]. */
  heights: Float32Array
}

/** Enough for a few hundred metres of flying before the oldest tiles are dropped. */
const cacheLimit = 192
const caches = new WeakMap<TerrainSampler, Map<string, HeightTile>>()

export function tileKey(tx: number, tz: number): string {
  return `${tx},${tz}`
}

export function tileIndex(value: number): number {
  return Math.floor(value / tileSize)
}

export function heightTile(terrain: TerrainSampler, tx: number, tz: number): HeightTile {
  let cache = caches.get(terrain)
  if (!cache) {
    cache = new Map()
    caches.set(terrain, cache)
  }
  const key = tileKey(tx, tz)
  const hit = cache.get(key)
  if (hit) {
    // Re-insert so the Map's order is least recently used first.
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  const tile = sampleTile(terrain, tx, tz)
  cache.set(key, tile)
  if (cache.size > cacheLimit) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  return tile
}

/** A tile the caller already built elsewhere, such as in a worker. */
export function storeHeightTile(terrain: TerrainSampler, tile: HeightTile): void {
  let cache = caches.get(terrain)
  if (!cache) {
    cache = new Map()
    caches.set(terrain, cache)
  }
  cache.set(tileKey(tile.tx, tile.tz), tile)
}

export function sampleTile(terrain: TerrainSampler, tx: number, tz: number): HeightTile {
  const spacing = terrain.tileSpacing?.(tx, tz) ?? tileSpacing
  const points = Math.round(tileSize / spacing) + 1
  const originX = tx * tileSize
  const originZ = tz * tileSize
  const heights = new Float32Array(points * points)
  for (let i = 0; i < points; i += 1) {
    const x = originX + i * spacing
    for (let j = 0; j < points; j += 1) heights[i * points + j] = terrain.height(x, originZ + j * spacing)
  }
  return { tx, tz, originX, originZ, points, heights }
}

/** Tiles whose square overlaps the box around (x, z), nearest first. `size` is for grids of another tile edge. */
export function tilesAround(x: number, z: number, reach: number, size = tileSize): { tx: number; tz: number }[] {
  const out: { tx: number; tz: number; d: number }[] = []
  const x0 = Math.floor((x - reach) / size)
  const x1 = Math.floor((x + reach) / size)
  const z0 = Math.floor((z - reach) / size)
  const z1 = Math.floor((z + reach) / size)
  for (let tx = x0; tx <= x1; tx += 1) {
    for (let tz = z0; tz <= z1; tz += 1) {
      const cx = (tx + 0.5) * size
      const cz = (tz + 0.5) * size
      out.push({ tx, tz, d: (cx - x) ** 2 + (cz - z) ** 2 })
    }
  }
  out.sort((a, b) => a.d - b.d)
  return out.map(({ tx, tz }) => ({ tx, tz }))
}

/**
 * Height on the drawn and collided surface: the tile's triangles, not the
 * smooth function. Matches Rapier's heightfield to float precision.
 */
export function tileSurfaceHeight(tile: HeightTile, x: number, z: number): number {
  const cells = tile.points - 1
  const spacing = tileSize / cells
  const u = (x - tile.originX) / spacing
  const v = (z - tile.originZ) / spacing
  const i = Math.min(cells - 1, Math.max(0, Math.floor(u)))
  const j = Math.min(cells - 1, Math.max(0, Math.floor(v)))
  const fu = u - i
  const fv = v - j
  const h = tile.heights
  const p = tile.points
  const h00 = h[i * p + j]
  const h10 = h[(i + 1) * p + j]
  const h01 = h[i * p + j + 1]
  const h11 = h[(i + 1) * p + j + 1]
  // Diagonal from (x0, z1) to (x1, z0).
  if (fu + fv <= 1) return h00 + (h10 - h00) * fu + (h01 - h00) * fv
  return h11 + (h01 - h11) * (1 - fu) + (h10 - h11) * (1 - fv)
}
