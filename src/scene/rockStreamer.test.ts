import { describe, expect, it } from 'vitest'
import { rockAssets, rockLod, rockPatch, rockStream, type RockRole } from '../config/rocks.ts'
import { rockKeepOuts } from '../config/keepOuts.ts'
import { terrainTuning } from '../config/tuning.ts'
import { peekRockChunk } from '../game/rockChunks.ts'
import { scatterRocks } from '../game/rocks.ts'
import { pickRockTier, RockStreamer } from './rockStreamer.ts'

function settle(streamer: RockStreamer) {
  // Inline, each call scatters at least one chunk. Nothing left once a call loads nothing.
  for (let frame = 0; frame < 50; frame += 1) if (!streamer.update()) break
}

describe('rock streamer', () => {
  it('picks tiers by distance and holds them until past the keep distance', () => {
    // Read from the config, so the distances can be retuned.
    const tiers = rockStream.tiers
    const last = tiers.length - 1
    tiers.forEach((tier, index) => expect(pickRockTier(tier.reach - 1)).toBe(index))
    expect(pickRockTier(tiers[last].reach + 1)).toBe(-1)
    // Held past its reach until its keep distance, then stepped down or dropped.
    expect(pickRockTier((tiers[0].reach + tiers[0].keep) / 2, 0)).toBe(0)
    expect(pickRockTier(tiers[0].keep + 1, 0)).toBe(pickRockTier(tiers[0].keep + 1))
    expect(pickRockTier(1, last)).toBe(0)
    expect(pickRockTier((tiers[last].reach + tiers[last].keep) / 2, last)).toBe(last)
    expect(pickRockTier(tiers[last].keep + 1, last)).toBe(-1)
  })

  it('shortens only the coarse rock range in Performance', () => {
    for (const range of Object.values(rockLod)) {
      expect(range.performanceMax).toBeGreaterThan(range.mid)
      expect(range.performanceMax).toBeLessThan(range.max)
    }
  })

  it('loads every role out to its draw distance', () => {
    for (const [role, range] of Object.entries(rockLod)) {
      let previous = 0
      for (const tier of rockStream.tiers) {
        if (previous < range.max) expect(tier.roles === null || tier.roles.includes(role as RockRole), `${role} beyond ${previous} m`).toBe(true)
        previous = tier.reach
      }
      expect(rockStream.tiers[rockStream.tiers.length - 1].reach).toBeGreaterThanOrEqual(range.max)
    }
  })

  it('scatters the chunks around the camera inline when there are no workers, and drops them far away', () => {
    expect(typeof Worker).toBe('undefined')
    // Rocks kept to the pad patch, so the whole scatter is small enough to compare.
    const streamer = new RockStreamer(rockPatch)
    streamer.repick({ x: 0, z: 0 })
    settle(streamer)
    const loaded = streamer.loaded()
    // The patch spans four chunks around the origin.
    expect(loaded).toHaveLength(4)
    expect(loaded.every((chunk) => chunk.tier === 0)).toBe(true)
    const drawn = loaded.reduce(
      (sum, chunk) => sum + chunk.variants.reduce((total, variant) => total + variant.count, 0),
      0,
    )
    expect(drawn).toBe(scatterRocks(terrainTuning, rockAssets, rockPatch, rockKeepOuts).length)
    // The physics reads the same cache.
    expect(peekRockChunk(streamer.field, 0, 0, 0)).not.toBeNull()

    const near = new Map(loaded.map((chunk) => [`${chunk.ix},${chunk.iz}`, chunk.variants]))
    streamer.repick({ x: 1000, z: 0 })
    expect(streamer.loaded()).toHaveLength(4)
    expect(streamer.loaded().every((chunk) => chunk.tier === 2)).toBe(true)
    for (const chunk of streamer.loaded()) {
      for (let asset = 0; asset < rockAssets.length; asset += 1) {
        if (chunk.variants[asset].count === 0) continue
        expect(['slab', 'boulder', 'block', 'ledge']).toContain(rockAssets[asset].role)
        // Stepping down reuses the arrays already built: rebuilding them drops frames.
        expect(chunk.variants[asset].matrices).toBe(near.get(`${chunk.ix},${chunk.iz}`)![asset].matrices)
      }
    }

    streamer.repick({ x: 3000, z: 0 })
    expect(streamer.loaded()).toEqual([])
    streamer.dispose()
  })
})
