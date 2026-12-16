/**
 * The rock scatter cut into square chunks that line up with the terrain chunks.
 *
 * Each chunk is scattered on its own, clipped to the rock area. The scatter is a
 * pure function of world position, so the chunks together hold exactly the rocks
 * a single scatter of the whole area would. The renderer fills the cache ahead of
 * the craft, often from a worker; the physics reads the same cache.
 */
import { chunkSize } from './terrainChunks.ts'
import { scatterRocks, type RockBounds, type RockInstance, type RockKeepOut, type ScatterAsset, type ScatterRole } from './rocks.ts'
import type { TerrainConfig } from './terrain.ts'

/** Everything that decides where rocks go. Get one from rockField so caches are shared. */
export type RockField = {
  config: TerrainConfig
  assets: readonly ScatterAsset[]
  keepOuts: readonly RockKeepOut[]
  area: RockBounds
}

/**
 * How complete a chunk is. Tier 0 holds every role; higher tiers hold only some
 * large roles, which is much cheaper to scatter. A lower tier answers any
 * request for a higher one.
 */
export type RockTier = number

export type RockChunk = {
  ix: number
  iz: number
  tier: RockTier
  rocks: RockInstance[]
}

type Cache = {
  chunks: Map<string, RockChunk>
  limit: number
}

/** Chunks kept per field, all tiers together. Comfortably more than the far reach covers (about 400 chunks). */
const defaultCacheLimit = 560

const fields = new WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, RockField>>>>()
const caches = new WeakMap<RockField, Cache>()

/** One field object per set of inputs, so the scene and the physics share a cache. */
export function rockField(
  config: TerrainConfig,
  assets: readonly ScatterAsset[],
  keepOuts: readonly RockKeepOut[],
  area: RockBounds,
): RockField {
  const byConfig = getOrSet(fields, config, () => new WeakMap())
  const byAssets = getOrSet(byConfig, assets, () => new WeakMap())
  const byKeepOuts = getOrSet(byAssets, keepOuts, () => new WeakMap())
  return getOrSet(byKeepOuts, area, () => ({ config, assets, keepOuts, area }))
}

function getOrSet<K extends object, V>(map: WeakMap<K, V>, key: K, make: () => V): V {
  let value = map.get(key)
  if (value === undefined) {
    value = make()
    map.set(key, value)
  }
  return value
}

export function rockChunkKey(ix: number, iz: number): string {
  return `${ix},${iz}`
}

/** The chunk's square clipped to the rock area. Null when they do not overlap. */
export function rockChunkBounds(field: RockField, ix: number, iz: number): RockBounds | null {
  const minX = Math.max(ix * chunkSize, field.area.minX)
  const maxX = Math.min((ix + 1) * chunkSize, field.area.maxX)
  const minZ = Math.max(iz * chunkSize, field.area.minZ)
  const maxZ = Math.min((iz + 1) * chunkSize, field.area.maxZ)
  if (minX >= maxX || minZ >= maxZ) return null
  return { minX, maxX, minZ, maxZ }
}

/**
 * Scatters one chunk. Pure: runs in a worker or in tests. `roles` is the tier's
 * role list; leave it out for tier 0.
 */
export function scatterRockChunk(
  field: RockField,
  ix: number,
  iz: number,
  tier: RockTier = 0,
  roles?: readonly ScatterRole[] | null,
): RockChunk {
  const bounds = rockChunkBounds(field, ix, iz)
  if (!bounds) return { ix, iz, tier, rocks: [] }
  const only = roles ? new Set(roles) : undefined
  return { ix, iz, tier, rocks: scatterRocks(field.config, field.assets, bounds, field.keepOuts, only) }
}

function cacheFor(field: RockField): Cache {
  return getOrSet(caches, field, () => ({ chunks: new Map(), limit: defaultCacheLimit }))
}

/** Oldest chunks are forgotten past this count. */
export function setRockCacheLimit(field: RockField, limit: number): void {
  cacheFor(field).limit = limit
}

/** A cached chunk at the tier or a more complete one, without computing. */
export function peekRockChunk(field: RockField, ix: number, iz: number, tier: RockTier = 0): RockChunk | null {
  const hit = cacheFor(field).chunks.get(rockChunkKey(ix, iz))
  if (!hit || hit.tier > tier) return null
  return hit
}

/**
 * The chunk from the cache, scattered here on a miss. A more complete cached
 * chunk answers too; it has the requested roles and more.
 */
export function rockChunk(
  field: RockField,
  ix: number,
  iz: number,
  tier: RockTier = 0,
  roles?: readonly ScatterRole[] | null,
): RockChunk {
  const cache = cacheFor(field)
  const key = rockChunkKey(ix, iz)
  const hit = peekRockChunk(field, ix, iz, tier)
  if (hit) {
    // Re-insert so the Map's order is least recently used first.
    cache.chunks.delete(key)
    cache.chunks.set(key, hit)
    return hit
  }
  const chunk = scatterRockChunk(field, ix, iz, tier, roles)
  storeRockChunk(field, chunk)
  return chunk
}

/** A chunk built elsewhere, such as in a worker. Never replaces a more complete one. */
export function storeRockChunk(field: RockField, chunk: RockChunk): void {
  const cache = cacheFor(field)
  const key = rockChunkKey(chunk.ix, chunk.iz)
  const known = cache.chunks.get(key)
  if (known && known.tier < chunk.tier) return
  cache.chunks.delete(key)
  cache.chunks.set(key, chunk)
  while (cache.chunks.size > cache.limit) {
    const oldest = cache.chunks.keys().next().value
    if (oldest === undefined) break
    cache.chunks.delete(oldest)
  }
}

/** Every rock of every role inside the rectangle (max edges exclusive). Reads tier 0 chunks. */
export function rocksInRect(field: RockField, bounds: RockBounds): RockInstance[] {
  const out: RockInstance[] = []
  for (const { ix, iz } of rockChunksInRect(field, bounds)) {
    for (const rock of rockChunk(field, ix, iz).rocks) {
      if (rock.x >= bounds.minX && rock.x < bounds.maxX && rock.z >= bounds.minZ && rock.z < bounds.maxZ) {
        out.push(rock)
      }
    }
  }
  return out
}

/** Chunks inside the rock area that touch the rectangle. */
export function rockChunksInRect(field: RockField, bounds: RockBounds): { ix: number; iz: number }[] {
  const out: { ix: number; iz: number }[] = []
  const x0 = Math.floor(Math.max(bounds.minX, field.area.minX) / chunkSize)
  const x1 = Math.ceil(Math.min(bounds.maxX, field.area.maxX) / chunkSize) - 1
  const z0 = Math.floor(Math.max(bounds.minZ, field.area.minZ) / chunkSize)
  const z1 = Math.ceil(Math.min(bounds.maxZ, field.area.maxZ) / chunkSize) - 1
  for (let iz = z0; iz <= z1; iz += 1) {
    for (let ix = x0; ix <= x1; ix += 1) out.push({ ix, iz })
  }
  return out
}

/** Horizontal distance from (x, z) to the chunk's square. */
export function rockChunkDistance(ix: number, iz: number, x: number, z: number): number {
  const minX = ix * chunkSize
  const minZ = iz * chunkSize
  const dx = Math.max(minX - x, 0, x - (minX + chunkSize))
  const dz = Math.max(minZ - z, 0, z - (minZ + chunkSize))
  return Math.hypot(dx, dz)
}

/** Chunks in the rock area within `reach` of (x, z), nearest first. */
export function rockChunksAround(
  field: RockField,
  x: number,
  z: number,
  reach: number,
): { ix: number; iz: number; distance: number }[] {
  const out = rockChunksInRect(field, { minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach })
    .map(({ ix, iz }) => ({ ix, iz, distance: rockChunkDistance(ix, iz, x, z) }))
    .filter((chunk) => chunk.distance <= reach)
  out.sort((a, b) => a.distance - b.distance)
  return out
}

/** Packs rocks for postMessage: 8 doubles each, in RockInstance field order. */
export function packRocks(rocks: readonly RockInstance[]): Float64Array {
  const packed = new Float64Array(rocks.length * 8)
  rocks.forEach((rock, index) => {
    packed.set([rock.asset, rock.x, rock.z, rock.yaw, rock.tilt, rock.roll, rock.scale, rock.sink], index * 8)
  })
  return packed
}

export function unpackRocks(packed: Float64Array): RockInstance[] {
  const rocks: RockInstance[] = []
  for (let offset = 0; offset < packed.length; offset += 8) {
    rocks.push({
      asset: packed[offset],
      x: packed[offset + 1],
      z: packed[offset + 2],
      yaw: packed[offset + 3],
      tilt: packed[offset + 4],
      roll: packed[offset + 5],
      scale: packed[offset + 6],
      sink: packed[offset + 7],
    })
  }
  return rocks
}
