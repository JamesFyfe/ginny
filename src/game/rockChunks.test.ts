import { describe, expect, it } from 'vitest'
import { rockArea, rockAssets, rockPatch } from '../config/rocks.ts'
import { spawnKeepOuts, terrainTuning } from '../config/tuning.ts'
import {
  packRocks,
  peekRockChunk,
  rockChunk,
  rockChunksAround,
  rockChunksInRect,
  rockField,
  rocksInRect,
  scatterRockChunk,
  setRockCacheLimit,
  storeRockChunk,
  unpackRocks,
} from './rockChunks.ts'
import { scatterRocks, type RockInstance } from './rocks.ts'
import { chunkSize } from './terrainChunks.ts'

function sorted(rocks: RockInstance[]): RockInstance[] {
  return [...rocks].sort((a, b) => a.x - b.x || a.z - b.z || a.asset - b.asset)
}

function union(area: typeof rockArea): { whole: RockInstance[]; parts: RockInstance[] } {
  const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, area)
  const parts: RockInstance[] = []
  for (const { ix, iz } of rockChunksInRect(field, area)) parts.push(...scatterRockChunk(field, ix, iz).rocks)
  return { whole: scatterRocks(terrainTuning, rockAssets, area, spawnKeepOuts), parts }
}

describe('rock chunks', () => {
  it('together hold exactly the rocks of one scatter over the patch', () => {
    const { whole, parts } = union(rockPatch)
    expect(whole.length).toBeGreaterThan(10000)
    expect(sorted(parts)).toEqual(sorted(whole))
  })

  it('agree with one scatter over an area that crosses several chunk edges off the patch', () => {
    const area = { minX: 200, maxX: 330, minZ: -150, maxZ: -20 }
    const { whole, parts } = union(area)
    expect(whole.length).toBeGreaterThan(1000)
    expect(sorted(parts)).toEqual(sorted(whole))
  })

  it('scatters rocks across the whole map, not just the pad patch', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, rockArea)
    for (const [x, z] of [[-720, -1180], [600, 200], [-940, -1220]]) {
      const ix = Math.floor(x / chunkSize)
      const iz = Math.floor(z / chunkSize)
      expect(scatterRockChunk(field, ix, iz).rocks.length, `${x}, ${z}`).toBeGreaterThan(1000)
    }
  })

  it('leaves the plain sand far from the play area without rocks', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, rockArea)
    for (const [x, z] of [[-1500, -1900], [3300, 600], [0, -3200]]) {
      const ix = Math.floor(x / chunkSize)
      const iz = Math.floor(z / chunkSize)
      expect(scatterRockChunk(field, ix, iz).rocks, `${x}, ${z}`).toEqual([])
    }
  })

  it('leaves chunks outside the area empty and clips the ones on its edge', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, rockPatch)
    expect(scatterRockChunk(field, 5, 5).rocks).toEqual([])
    for (const rock of scatterRockChunk(field, 0, 0).rocks) {
      expect(rock.x).toBeLessThan(rockPatch.maxX)
      expect(rock.z).toBeLessThan(rockPatch.maxZ)
      expect(rock.x).toBeGreaterThanOrEqual(0)
    }
  })

  it('scatters a far chunk with only the far roles, matching the near chunk', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, rockArea)
    const roles = ['slab', 'boulder'] as const
    const near = scatterRockChunk(field, -1, -1, 0)
    const far = scatterRockChunk(field, -1, -1, 2, roles)
    const wanted = new Set<string>(roles)
    expect(far.rocks).toEqual(near.rocks.filter((rock) => wanted.has(rockAssets[rock.asset].role)))
  })

  it('caches, keeps near chunks over far ones, and forgets the oldest', () => {
    const area = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 }
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, area)
    expect(rockField(terrainTuning, rockAssets, spawnKeepOuts, area)).toBe(field)
    const first = rockChunk(field, 3, 3, 2, ['boulder'])
    expect(rockChunk(field, 3, 3, 2, ['boulder'])).toBe(first)
    expect(peekRockChunk(field, 3, 3, 0)).toBeNull()

    const near = { ix: 3, iz: 3, tier: 0, rocks: [] }
    storeRockChunk(field, near)
    expect(peekRockChunk(field, 3, 3, 2)).toBe(near)
    storeRockChunk(field, { ix: 3, iz: 3, tier: 2, rocks: [] })
    expect(peekRockChunk(field, 3, 3, 0)).toBe(near)

    setRockCacheLimit(field, 2)
    storeRockChunk(field, { ix: 4, iz: 3, tier: 0, rocks: [] })
    storeRockChunk(field, { ix: 5, iz: 3, tier: 0, rocks: [] })
    expect(peekRockChunk(field, 3, 3, 2)).toBeNull()
    expect(peekRockChunk(field, 5, 3)).not.toBeNull()
  })

  it('gathers the rocks of a rectangle across chunks', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, rockArea)
    const rect = { minX: -20, maxX: 44, minZ: -30, maxZ: 34 }
    const expected = scatterRocks(terrainTuning, rockAssets, rect, spawnKeepOuts)
    expect(sorted(rocksInRect(field, rect))).toEqual(sorted(expected))
  })

  it('lists chunks nearest first within reach', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 })
    const around = rockChunksAround(field, 10, 10, 200)
    expect(around[0]).toMatchObject({ ix: 0, iz: 0, distance: 0 })
    for (let index = 1; index < around.length; index += 1) {
      expect(around[index].distance).toBeGreaterThanOrEqual(around[index - 1].distance)
      expect(around[index].distance).toBeLessThanOrEqual(200)
    }
    expect(around.length).toBeGreaterThan(4)
    expect(around.length).toBeLessThan(Math.ceil((400 / chunkSize + 1) ** 2))
  })

  it('packs rocks for a worker without losing precision', () => {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, rockArea)
    const rocks = scatterRockChunk(field, 0, -1).rocks.slice(0, 50)
    expect(unpackRocks(packRocks(rocks))).toEqual(rocks)
  })
})
