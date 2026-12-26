import { describe, expect, it } from 'vitest'
import { terrainTuning } from '../config/tuning.ts'
import { contacts, lavaBeds, strata, strataFoot, strataHeight, strataLevel, strataTints, strataTintSteps, strataTop, type Bed } from './strata.ts'
import { mapHeight } from './map.ts'
import { cutLedges, ledgeReach } from './strataMesh.ts'
import { buildChunk, chunkSize } from './terrainChunks.ts'

const chunkAt = (x: number, z: number, lod: number) => buildChunk(terrainTuning, Math.floor(x / chunkSize), Math.floor(z / chunkSize), lod)

/** Area of the grid's triangles seen from above, signed, so a flipped or missing one shows. */
function shadow(chunk: ReturnType<typeof buildChunk>): number {
  let area = 0
  const p = chunk.positions
  for (let i = 0; i < chunk.indices.length; i += 3) {
    const [a, b, c] = [chunk.indices[i] * 3, chunk.indices[i + 1] * 3, chunk.indices[i + 2] * 3]
    area += ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])) / 2
  }
  return area
}

/** Whether a point still lies on the smooth ground. */
function unmoved(plain: ReturnType<typeof buildChunk>, x: number, y: number, z: number): boolean {
  const p = plain.positions
  for (let i = 0; i < plain.indices.length; i += 3) {
    const [a, b, c] = [plain.indices[i] * 3, plain.indices[i + 1] * 3, plain.indices[i + 2] * 3]
    const area = (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2])
    if (Math.abs(area) < 1e-9) continue
    const v = ((x - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (z - p[a + 2])) / area
    const w = ((p[b] - p[a]) * (z - p[a + 2]) - (x - p[a]) * (p[b + 2] - p[a + 2])) / area
    if (v < -1e-3 || w < -1e-3 || v + w > 1.001) continue
    if (Math.abs(p[a + 1] + v * (p[b + 1] - p[a + 1]) + w * (p[c + 1] - p[a + 1]) - y) < 0.02) return true
  }
  return false
}

/**
 * Edges inside the chunk used by only one triangle, where the ground has moved: holes.
 * Along the smooth ground beside the cliffs a cut may end on a plain edge, which shows nothing.
 */
function holes(chunk: ReturnType<typeof buildChunk>, plain: ReturnType<typeof buildChunk>): number {
  const inside = (v: number) => [chunk.positions[v * 3] - chunk.ix * chunkSize, chunk.positions[v * 3 + 2] - chunk.iz * chunkSize].every((d) => d > 1 && d < chunkSize - 1)
  const p = chunk.positions
  const name = (v: number) => `${p[v * 3].toFixed(3)},${p[v * 3 + 1].toFixed(3)},${p[v * 3 + 2].toFixed(3)}`
  const seen = new Map<string, number>()
  for (let i = 0; i < chunk.indices.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      if (!inside(chunk.indices[i + k]) || !inside(chunk.indices[i + (k + 1) % 3])) continue
      const a = name(chunk.indices[i + k]), b = name(chunk.indices[i + (k + 1) % 3])
      if (a === b) continue
      const key = a < b ? `${a}|${b}` : `${b}|${a}`
      seen.set(key, (seen.get(key) ?? 0) + (a < b ? 1 : -1))
    }
  }
  const still = (point: string) => {
    const [x, y, z] = point.split(',').map(Number)
    return unmoved(plain, x, y, z)
  }
  return [...seen].filter(([edge, n]) => n !== 0 && !edge.split('|').every(still)).length
}

describe('the beds', () => {
  const thickness = (beds: readonly Bed[]) => beds.map((bed) => bed.to - bed.from)
  const lake = strata.filter((bed) => bed.facies === 'lake')
  const river = strata.filter((bed) => bed.facies === 'river')

  it('fill each column from foot to top without gaps', () => {
    expect(strata[0].from).toBeCloseTo(strataFoot, 6)
    expect(strata.at(-1)!.to).toBeCloseTo(strataTop, 6)
    expect(lavaBeds[0].from).toBeCloseTo(contacts.lava, 6)
    // The lava repeats, a layer of the texture at a time.
    expect(lavaBeds.at(-1)!.to).toBeCloseTo(contacts.lava + strataHeight, 6)
    for (const beds of [strata, lavaBeds]) {
      beds.forEach((bed, k) => {
        expect(bed.to).toBeGreaterThan(bed.from)
        if (k) expect(bed.from).toBeCloseTo(beds[k - 1].to, 6)
      })
    }
  })

  it('change once from lake beds to river beds, at the old lake level', () => {
    expect(strata).toEqual([...lake, ...river])
    expect(river[0].from).toBeCloseTo(contacts.river, 6)
  })

  it('mix thick and thin in the river beds, with few deep hollows', () => {
    expect(Math.max(...thickness(river))).toBeGreaterThan(8)
    expect(Math.min(...thickness(river))).toBeLessThan(0.2)
    const hollow = river.reduce((sum, bed) => sum + (bed.out < 0.3 ? bed.to - bed.from : 0), 0)
    expect(hollow / (strataTop - contacts.river)).toBeLessThan(0.05)
  })

  it('are finer and softer in the lake beds than in the river beds', () => {
    const mean = (beds: readonly Bed[], of: (bed: Bed) => number) => beds.reduce((sum, bed) => sum + of(bed) * (bed.to - bed.from), 0) / beds.reduce((sum, bed) => sum + bed.to - bed.from, 0)
    const range = (beds: readonly Bed[]) => Math.max(...beds.map((bed) => bed.out)) - Math.min(...beds.map((bed) => bed.out))
    expect(Math.max(...thickness(lake))).toBeLessThan(6)
    expect(mean(lake, (bed) => bed.out)).toBeLessThan(mean(river, (bed) => bed.out) - 0.15)
    expect(range(lake)).toBeLessThan(0.5 * range(river))
  })

  it('never repeat', () => {
    // No run of eight beds has the same thicknesses as another.
    const runs = thickness(strata).map((_, k, all) => all.slice(k, k + 8).map((metres) => metres.toFixed(2)).join()).slice(0, -8)
    expect(new Set(runs).size).toBe(runs.length)
  })

  it('colour every step of the column', () => {
    expect(strataTints(strata)).toHaveLength((strataTop - strataFoot) * strataTintSteps)
    expect(strataTints(lavaBeds)).toHaveLength(strataHeight * strataTintSteps)
    // Every step lies wholly within the column, so none comes out dark.
    for (const tint of [...strataTints(strata), ...strataTints(lavaBeds)]) expect(Math.min(...tint)).toBeGreaterThan(0.6)
  })

  it('climb with the plateau, the lake beds less than the river beds over them', () => {
    /** The slope of the bed at a point, along the canyon: how far up it is one metre farther east. */
    const slope = (x: number, y: number, z: number) => {
      const run = 300
      return (strataLevel(x, y, z) - strataLevel(x + run, y, z)) / run
    }
    // From the canyon's mouth to the narrows its rim climbs about 17 m in 100.
    for (const x of [0, 250, 500, 750]) {
      expect(slope(x, 160, -1700)).toBeGreaterThan(0.14)
      expect(slope(x, 160, -1700)).toBeLessThan(0.2)
    }
    expect(slope(0, 30, -1600)).toBeGreaterThan(0.03)
    expect(slope(0, 30, -1600)).toBeLessThan(0.1)
    // The east plateau is level, and so are its beds.
    expect(Math.abs(slope(2000, 200, -1950))).toBeLessThan(0.03)
  })

  it('reach past every cliff', () => {
    for (let x = -1500; x < 2900; x += 60) {
      for (let north = 400; north < 3300; north += 60) {
        const top = mapHeight(x, -north, terrainTuning.map!)
        if (top > contacts.river + 10) {
          const level = strataLevel(x, top, -north)
          expect(level, `${x}, ${north}`).toBeGreaterThan(contacts.river)
          expect(level, `${x}, ${north}`).toBeLessThan(strataTop + 25)
        }
      }
    }
  })

  it('keep their order where the contacts are uneven', () => {
    for (const [x, z] of [[0, 0], [835, -1743], [1210, -1930], [2540, -746]]) {
      for (let y = -30; y < 400; y += 0.5) expect(strataLevel(x, y + 0.5, z)).toBeGreaterThan(strataLevel(x, y, z))
    }
  })
})

describe('ledges cut into the ground', () => {
  // The rock tower's south face, the narrows, the butte, and the crater's east cliff.
  for (const [x, z] of [[480, -1880], [1400, -1900], [-605, -644], [-850, -600]]) {
    for (const lod of [1, 2]) {
      it(`leaves no holes at ${x}, ${z}, level ${lod}`, () => {
        const plain = chunkAt(x, z, lod)
        const cut = cutLedges(plain, terrainTuning)
        expect(cut.indices.length).toBeGreaterThan(plain.indices.length)
        for (const array of [cut.positions, cut.normals, cut.colors]) expect(array.every(Number.isFinite)).toBe(true)
        // Each inner edge still has a triangle on both sides, wound the same way round.
        expect(holes(cut, plain)).toBe(0)
        // Pushing points about inside the chunk moves its outline by no more than the ledges' reach.
        expect(Math.abs(shadow(cut) - shadow(plain))).toBeLessThan(4 * chunkSize * Math.max(ledgeReach.out, ledgeReach.back))
      })
    }
  }

  it('meets the neighbouring chunks on the smooth surface', () => {
    const plain = chunkAt(1400, -1900, 1)
    const cut = cutLedges(plain, terrainTuning)
    const minX = plain.ix * chunkSize
    for (let v = 0; v < plain.positions.length; v += 3) {
      if (plain.positions[v] === minX) expect(cut.positions[v]).toBe(minX)
    }
  })

  it('leaves the flats and the coarse levels alone', () => {
    const flats = chunkAt(10, 10, 1)
    expect(cutLedges(flats, terrainTuning)).toBe(flats)
    const far = chunkAt(480, -1880, 3)
    expect(cutLedges(far, terrainTuning)).toBe(far)
  })

  it('keeps the physics heights of the finest level', () => {
    const plain = chunkAt(480, -1880, 0)
    expect(cutLedges(plain, terrainTuning).tiles).toBe(plain.tiles)
  })
})
