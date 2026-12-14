import { describe, expect, it } from 'vitest'
import { rockAssets } from '../config/rocks.ts'
import { terrainTuning } from '../config/tuning.ts'
import { rockVisibleAtLod, scatterRocks } from './rocks.ts'
import { type TerrainConfig } from './terrain.ts'

describe('rock scatter', () => {
  const rocks = scatterRocks(terrainTuning, rockAssets)

  it('stays off the pad and inside the map', () => {
    const half = terrainTuning.size / 2
    expect(rocks.length).toBeGreaterThan(6000)
    expect(rocks.length).toBeLessThan(42000)
    for (const rock of rocks) {
      expect(Math.hypot(rock.x, rock.z)).toBeGreaterThan(terrainTuning.padRadius)
      expect(rock.x).toBeGreaterThanOrEqual(-half)
      expect(rock.x).toBeLessThan(half)
      expect(rock.z).toBeGreaterThanOrEqual(-half)
      expect(rock.z).toBeLessThan(half)
    }
  })

  it('keeps most pavers small and buried, with a few large ones', () => {
    const pavers = rocks.filter((rock) => rockAssets[rock.asset].role === 'paver')
    expect(pavers.length).toBeGreaterThan(15)
    let small = 0
    let large = 0
    for (const rock of pavers) {
      const radius = rockAssets[rock.asset].radius
      const diameter = 2 * radius * rock.scale
      const height = radius * rock.scale * 0.27
      expect(diameter).toBeGreaterThan(0.28)
      expect(diameter).toBeLessThan(4.6)
      expect(rock.sink).toBeGreaterThan(height * 0.58)
      expect(rock.sink).toBeLessThan(height * 0.92)
      if (diameter < 1.05) small += 1
      if (diameter > 1.8) large += 1
    }
    expect(small).toBeGreaterThan(pavers.length * 0.7)
    expect(large).toBeGreaterThan(0)
    expect(large).toBeLessThan(pavers.length * 0.15)
  })

  it('keeps stones and boulders foot-scale, and skips the round boulders', () => {
    let stones = 0
    for (const rock of rocks) {
      const spec = rockAssets[rock.asset]
      expect(spec.file).not.toBe('models/rocks/boulder_b.glb')
      expect(spec.file).not.toBe('models/rocks/boulder_pale.glb')
      if (spec.role === 'pebble' || spec.role === 'cobble' || spec.role === 'flag') {
        expect(rock.scale).toBeGreaterThanOrEqual(0.7)
        expect(rock.scale).toBeLessThanOrEqual(1.4)
        continue
      }
      if (spec.role === 'paver') continue
      const diameter = 2 * spec.radius * rock.scale
      expect(diameter).toBeGreaterThan(0.35)
      expect(diameter).toBeLessThan(1.55)
      stones += 1
    }
    expect(stones).toBeGreaterThan(15)
  })

  it('sets pavers down in groups', () => {
    const pavers = rocks.filter((rock) => rockAssets[rock.asset].role === 'paver')
    expect(pavers.length).toBeGreaterThan(40)
    let withNeighbor = 0
    for (const rock of pavers) {
      const near = pavers.some((other) => {
        if (other === rock) return false
        const dx = rock.x - other.x
        const dz = rock.z - other.z
        return dx * dx + dz * dz < 7
      })
      if (near) withNeighbor += 1
    }
    expect(withNeighbor).toBeGreaterThan(pavers.length * 0.72)
  })

  it('uses every role and more than one mesh', () => {
    const roles = new Set(rocks.map((rock) => rockAssets[rock.asset].role))
    const assets = new Set(rocks.map((rock) => rock.asset))
    expect(roles).toEqual(new Set(['pebble', 'cobble', 'stone', 'slab', 'boulder', 'paver', 'flag']))
    expect(assets.size).toBeGreaterThan(16)
    const boulders = rocks.filter((rock) => rockAssets[rock.asset].role === 'boulder')
    const pebbles = rocks.filter((rock) => rockAssets[rock.asset].role === 'pebble')
    const pavers = rocks.filter((rock) => rockAssets[rock.asset].role === 'paver')
    const flags = rocks.filter((rock) => rockAssets[rock.asset].role === 'flag')
    expect(boulders.length).toBeGreaterThan(0)
    expect(boulders.length).toBeLessThan(80)
    expect(pebbles.length).toBeGreaterThan(4000)
    expect(pavers.length).toBeGreaterThan(15)
    expect(flags.length).toBeGreaterThan(40)
    for (const paver of pavers) {
      expect(Math.abs(paver.tilt)).toBeLessThan(0.02)
      expect(Math.abs(paver.roll)).toBeLessThan(0.02)
    }
    for (const flag of flags) {
      expect(Math.abs(flag.tilt)).toBeLessThan(0.02)
      expect(Math.abs(flag.roll)).toBeLessThan(0.02)
    }
  })

  it('keeps stones and boulders in groups', () => {
    const grouped = rocks.filter((rock) => {
      const role = rockAssets[rock.asset].role
      return role === 'stone' || role === 'boulder'
    })
    expect(grouped.length).toBeGreaterThan(40)
    let withNeighbor = 0
    for (const rock of grouped) {
      const near = grouped.some((other) => {
        if (other === rock) return false
        const dx = rock.x - other.x
        const dz = rock.z - other.z
        return dx * dx + dz * dz < 64
      })
      if (near) withNeighbor += 1
    }
    expect(withNeighbor).toBeGreaterThan(grouped.length * 0.65)
  })

  it('repeats and matches a chunk of the same grid', () => {
    expect(scatterRocks(terrainTuning, rockAssets)).toEqual(rocks)
    const bounds = { minX: 20, maxX: 60, minZ: -40, maxZ: 10 }
    const part = scatterRocks(terrainTuning, rockAssets, bounds)
    const fromFull = rocks.filter(
      (rock) => rock.x >= bounds.minX && rock.x < bounds.maxX && rock.z >= bounds.minZ && rock.z < bounds.maxZ,
    )
    expect(part).toEqual(fromFull)
    expect(part.length).toBeGreaterThan(10)
    expect(part.length).toBeLessThan(rocks.length)
  })

  it('puts the loose rubble on the high side of a hill', () => {
    const hill = {
      size: 160,
      segments: 48,
      padRadius: 8,
      padFeather: 3,
      seed: 4,
      layers: [{ wavelength: 90, amplitude: 0.3, octaves: 1 }],
      rockWavelength: 40,
      rockOctaves: 1,
      rockThreshold: 0.72,
      hills: [{ x: 24, z: 8, radius: 36, height: 12 }],
    } satisfies TerrainConfig
    const rubble = new Set(['stone', 'slab', 'boulder'])
    const placed = scatterRocks(hill, rockAssets)
    let onMound = 0
    let onPlain = 0
    for (const rock of placed) {
      if (!rubble.has(rockAssets[rock.asset].role)) continue
      const distance = Math.hypot(rock.x - 24, rock.z - 8)
      if (distance < 26) onMound += 1
      if (rock.x < -40 && rock.z < -40) onPlain += 1
    }
    expect(onMound).toBeGreaterThan(40)
    expect(onMound).toBeGreaterThan(onPlain * 3)
  })

  it('keeps detail levels ready without dropping the full set', () => {
    expect(rockVisibleAtLod('pebble', 0)).toBe(true)
    expect(rockVisibleAtLod('pebble', 1)).toBe(false)
    expect(rockVisibleAtLod('stone', 1)).toBe(true)
    expect(rockVisibleAtLod('stone', 2)).toBe(false)
    expect(rockVisibleAtLod('boulder', 2)).toBe(true)
    expect(rockVisibleAtLod('slab', 2)).toBe(true)
    expect(rockVisibleAtLod('paver', 2)).toBe(true)
    expect(rockVisibleAtLod('flag', 1)).toBe(true)
    expect(rockVisibleAtLod('flag', 2)).toBe(false)
  })
})
