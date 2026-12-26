import { describe, expect, it } from 'vitest'
import { roverRoutePlan } from '../config/map.ts'
import { beddedRocks, rockAssets, type RockGround } from '../config/rocks.ts'
import { roverPlacement, spawnKeepOuts, terrainTuning } from '../config/tuning.ts'
import { compileMap, rippleShade } from './map.ts'
import { eulerXYZToQuat, quatRotate } from './quat.ts'
import { maxRockSlopeDegrees, rockGround, rockGroundKind, rockOrientation, rockVisibleAtLod, scatterRocks, type RockKeepOut } from './rocks.ts'
import { surfaceHeight, terrainNormal, type TerrainConfig } from './terrain.ts'

const padSmall = new Set(['pebble', 'cobble'])

function overlapsKeepOut(x: number, z: number, radius: number, zone: RockKeepOut): boolean {
  if (zone.kind === 'circle') return Math.hypot(x - zone.x, z - zone.z) < zone.radius + radius
  if (zone.kind === 'segment') {
    const sx = zone.bx - zone.ax
    const sz = zone.bz - zone.az
    const t = Math.min(1, Math.max(0, ((x - zone.ax) * sx + (z - zone.az) * sz) / (sx * sx + sz * sz || 1)))
    return Math.hypot(zone.ax + sx * t - x, zone.az + sz * t - z) < zone.radius + radius
  }
  const dx = x - zone.x
  const dz = z - zone.z
  const cos = Math.cos(zone.yaw)
  const sin = Math.sin(zone.yaw)
  const lx = dx * cos - dz * sin
  const lz = dx * sin + dz * cos
  return Math.abs(lx) < zone.hx + radius && Math.abs(lz) < zone.hz + radius
}

describe('rock scatter', () => {
  const rocks = scatterRocks(terrainTuning, rockAssets, undefined, spawnKeepOuts)

  it.each([
    ['The butte', -557, -644],
    ['Wide bend bank', 710, -2010],
  ] as const)('keeps loose rock off steep faces at %s', (_, x, z) => {
    const patch = { minX: x - 32, maxX: x + 32, minZ: z - 32, maxZ: z + 32 }
    const rocks = scatterRocks(terrainTuning, rockAssets, patch)
    const up = (x: number, z: number) => terrainNormal(x, z, terrainTuning, surfaceHeight).y
    const limit = Math.cos(maxRockSlopeDegrees * Math.PI / 180)
    expect(rocks.length).toBeGreaterThan(0)
    let steep = false
    for (let i = patch.minX; i < patch.maxX; i++) if (up(i, z) < limit) steep = true
    expect(steep).toBe(true)
    for (const rock of rocks) expect(up(rock.x, rock.z)).toBeGreaterThanOrEqual(limit)
  })

  it('concentrates fallen blocks on the wide bend banks', () => {
    const blocks = scatterRocks(terrainTuning, rockAssets,
      { minX: 665, maxX: 745, minZ: -1930, maxZ: -1850 }, [], new Set(['slab', 'boulder']))
    expect(blocks.length).toBeGreaterThan(40)
  })

  it('keeps big rocks off the pad and stays inside the map', () => {
    const half = terrainTuning.size / 2
    const pad = terrainTuning.padRadius + 0.6
    expect(rocks.length).toBeGreaterThan(6000)
    expect(rocks.length).toBeLessThan(42000)
    for (const rock of rocks) {
      const role = rockAssets[rock.asset].role
      if (!padSmall.has(role)) expect(Math.hypot(rock.x, rock.z)).toBeGreaterThanOrEqual(pad)
      expect(rock.x).toBeGreaterThanOrEqual(-half)
      expect(rock.x).toBeLessThan(half)
      expect(rock.z).toBeGreaterThanOrEqual(-half)
      expect(rock.z).toBeLessThan(half)
    }
  })

  it('fills the pad with small rocks at the outside density, clear of Ginny and the wheels', () => {
    const pad = terrainTuning.padRadius
    const outer = 40
    let pebblesOnPad = 0
    let pebblesOutside = 0
    let smallOnPad = 0
    for (const rock of rocks) {
      const spec = rockAssets[rock.asset]
      const distance = Math.hypot(rock.x, rock.z)
      const radius = spec.radius * rock.scale
      for (const zone of spawnKeepOuts) {
        expect(overlapsKeepOut(rock.x, rock.z, radius, zone)).toBe(false)
      }
      if (distance < pad) {
        expect(padSmall.has(spec.role)).toBe(true)
        smallOnPad += 1
        if (spec.role === 'pebble') pebblesOnPad += 1
      } else if (spec.role === 'pebble' && distance >= pad + 0.6 && distance < outer) {
        pebblesOutside += 1
      }
    }
    expect(smallOnPad).toBeGreaterThan(80)
    const padDensity = pebblesOnPad / (Math.PI * pad * pad)
    const outsideDensity = pebblesOutside / (Math.PI * (outer * outer - (pad + 0.6) ** 2))
    expect(padDensity).toBeGreaterThan(outsideDensity * 0.75)
    expect(padDensity).toBeLessThan(outsideDensity * 1.25)
    expect(spawnKeepOuts.filter((zone) => zone.kind === 'box')).toHaveLength(6)
    const yaw = roverPlacement.yaw
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    const wheelX = roverPlacement.x + 1.184 * cos + 0.09 * sin
    const wheelZ = roverPlacement.z - 1.184 * sin + 0.09 * cos
    const wheel = spawnKeepOuts.find(
      (zone) => zone.kind === 'box' && Math.hypot(zone.x - wheelX, zone.z - wheelZ) < 0.02,
    )
    expect(wheel).toBeDefined()
    for (const zone of spawnKeepOuts) {
      if (zone.kind !== 'box') continue
      const reach = Math.hypot(zone.x - roverPlacement.x, zone.z - roverPlacement.z)
      expect(reach).toBeGreaterThan(0.8)
      expect(reach).toBeLessThan(2.2)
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

  it('keeps loose stones foot-scale, and only blocks and ledges bigger', () => {
    let stones = 0
    for (const rock of rocks) {
      const spec = rockAssets[rock.asset]
      if (spec.role === 'pebble' || spec.role === 'cobble' || spec.role === 'flag') {
        expect(rock.scale).toBeGreaterThanOrEqual(0.7)
        expect(rock.scale).toBeLessThanOrEqual(1.4)
        continue
      }
      if (spec.role === 'paver') continue
      const diameter = 2 * spec.radius * rock.scale
      if (spec.role === 'block' || spec.role === 'ledge') {
        expect(diameter).toBeGreaterThanOrEqual(1.7)
        expect(diameter).toBeLessThan(5.5)
        continue
      }
      expect(diameter).toBeGreaterThan(0.35)
      expect(diameter).toBeLessThan(1.55)
      stones += 1
    }
    expect(stones).toBeGreaterThan(15)
  })

  it('strews boulder fields with blocks, leaves ripple trains bare, and keeps both off the drive', () => {
    const map = compileMap(terrainTuning.map)
    const blocks = scatterRocks(terrainTuning, rockAssets,
      { minX: -700, maxX: -400, minZ: -500, maxZ: -200 }, [], new Set(['block']))
    expect(blocks.length).toBeGreaterThan(20)
    const patch = { minX: 130, maxX: 250, minZ: -30, maxZ: 80 }
    let sand = 0
    for (let x = patch.minX; x < patch.maxX; x += 4) {
      for (let z = patch.minZ; z < patch.maxZ; z += 4) if (rippleShade(x, z, map).cover > 0.3) sand += 1
    }
    expect(sand).toBeGreaterThan(50)
    for (const rock of scatterRocks(terrainTuning, rockAssets, patch)) {
      expect(rippleShade(rock.x, rock.z, map).cover).toBeLessThanOrEqual(0.3)
    }
    for (const [east, north] of roverRoutePlan) expect(rippleShade(east, -north, map).cover).toBe(0)
  })

  it('keeps wide blocks from hanging off the ledges of the butte', () => {
    const wide = scatterRocks(terrainTuning, rockAssets,
      { minX: -620, maxX: -420, minZ: -700, maxZ: -420 }, [], new Set(['block', 'ledge']))
    expect(wide.length).toBeGreaterThan(20)
    for (const rock of wide) {
      const radius = rockAssets[rock.asset].radius * rock.scale
      const centre = surfaceHeight(rock.x, rock.z, terrainTuning)
      for (let k = 0; k < 16; k += 1) {
        const angle = (k * Math.PI) / 8
        const edge = surfaceHeight(rock.x + Math.cos(angle) * radius, rock.z + Math.sin(angle) * radius, terrainTuning)
        expect(centre - edge).toBeLessThan(radius * 0.75)
      }
    }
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
    expect(roles).toEqual(new Set(['pebble', 'cobble', 'stone', 'slab', 'boulder', 'paver', 'flag', 'block', 'ledge']))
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
    expect(scatterRocks(terrainTuning, rockAssets, undefined, spawnKeepOuts)).toEqual(rocks)
    const bounds = { minX: 20, maxX: 60, minZ: -40, maxZ: 10 }
    const part = scatterRocks(terrainTuning, rockAssets, bounds, spawnKeepOuts)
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

describe('rock on its own ground', () => {
  const map = compileMap(terrainTuning.map)
  const around = (x: number, z: number, half = 60) => ({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half })
  const strong = (kind: RockGround, atLeast: number, box: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
    let best = { x: 0, z: 0, share: -1 }
    for (let x = box.minX; x < box.maxX; x += 60) {
      for (let z = box.minZ; z < box.maxZ; z += 60) {
        let share = 0
        for (let a = -50; a <= 50; a += 20) for (let b = -50; b <= 50; b += 20) if (rockGroundKind(x + a, z + b, map)[kind] >= atLeast) share += 1 / 36
        if (share > best.share) best = { x, z, share }
      }
    }
    return best
  }
  const plateau = { minX: 2250, maxX: 3300, minZ: -2500, maxZ: -600 }

  it('puts lava slabs and blocks on the lava, and no lake bed', () => {
    const spot = strong('lava', 0.45, plateau)
    expect(spot.share).toBeGreaterThan(0.9)
    let checked = 0
    const rocks = scatterRocks(terrainTuning, rockAssets, around(spot.x, spot.z), [], new Set(['block', 'boulder', 'slab', 'ledge']))
    for (const rock of rocks) {
      const spec = rockAssets[rock.asset]
      if (rockGround(rock.x, rock.z, map) !== 'lava') continue
      checked += 1
      expect(beddedRocks.has(spec.file), spec.file).toBe(false)
      expect(['slab', 'ledge'].includes(spec.role) ? spec.ground : 'lava', spec.file).toBe('lava')
    }
    expect(checked).toBeGreaterThan(5)
  })

  it('crowds blocks along the broken edge of a flow', () => {
    const edge = strong('lava', 0.85, plateau)
    const plain = strong('lava', 0.45, plateau)
    const count = ({ x, z }: { x: number; z: number }) =>
      scatterRocks(terrainTuning, rockAssets, around(x, z), [], new Set(['block', 'boulder', 'slab'])).filter((rock) => rockAssets[rock.asset].ground === 'lava')
    const broken = count(edge)
    expect(broken.length).toBeGreaterThan(30)
    expect(broken.length).toBeGreaterThan(count(plain).length)
    for (const rock of broken) {
      const across = 2 * rockAssets[rock.asset].radius * rock.scale
      expect(across).toBeGreaterThanOrEqual(0.499)
      expect(across).toBeLessThanOrEqual(3.001)
    }
  })

  it('uses breccia on the crater floor and scraps of silica by the springs', () => {
    const floor = scatterRocks(terrainTuning, rockAssets, around(map.quarry.p.x, map.quarry.p.z), [], new Set(['block', 'boulder', 'stone']))
    const breccia = floor.filter((rock) => rockAssets[rock.asset].ground === 'breccia')
    expect(breccia.length).toBeGreaterThan(floor.length * 0.15)
    const spring = strong('sinter', 0.7, { minX: 2080, maxX: 2400, minZ: -1950, maxZ: -1740 })
    const springs = scatterRocks(terrainTuning, rockAssets, around(spring.x, spring.z), [], new Set(['flag', 'paver', 'slab']))
    const silica = springs.filter((rock) => rockAssets[rock.asset].ground === 'sinter')
    expect(silica.length).toBeGreaterThan(200)
    for (const rock of silica) expect(2 * rockAssets[rock.asset].radius * rock.scale).toBeLessThanOrEqual(1.001)
  })

  it('keeps those shapes off ordinary ground', () => {
    for (const rock of scatterRocks(terrainTuning, rockAssets, around(0, 0))) expect(rockAssets[rock.asset].ground).toBeUndefined()
  })
})

describe('rock orientation', () => {
  it('turns a rock so its up axis follows the slope under it', () => {
    // A plane rising 0.5 m per metre east.
    const slope = (x: number) => 0.5 * x
    const turn = rockOrientation({ x: 3, z: 2, tilt: 0, yaw: 1.2, roll: 0 }, (x) => slope(x), 0.8)
    const up = quatRotate(turn, { x: 0, y: 1, z: 0 })
    const length = Math.hypot(-0.5, 1)
    expect(up.x).toBeCloseTo(-0.5 / length, 5)
    expect(up.y).toBeCloseTo(1 / length, 5)
    expect(up.z).toBeCloseTo(0, 5)
    // Flat ground leaves the scattered pose alone.
    const flat = rockOrientation({ x: 0, z: 0, tilt: 0.1, yaw: 0.4, roll: -0.05 }, () => 2, 0.5)
    const plain = eulerXYZToQuat(0.1, 0.4, -0.05)
    expect(Math.abs(flat.x * plain.x + flat.y * plain.y + flat.z * plain.z + flat.w * plain.w)).toBeCloseTo(1, 6)
  })
})
