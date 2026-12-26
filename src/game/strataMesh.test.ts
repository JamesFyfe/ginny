import { describe, expect, it } from 'vitest'
import { terrainTuning } from '../config/tuning.ts'
import { strata, strataHeight, strataTints, strataTintSteps } from './strata.ts'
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
  it('fill the column from foot to top without gaps', () => {
    expect(strata[0].from).toBe(0)
    expect(strata.at(-1)!.to).toBeCloseTo(strataHeight, 6)
    strata.forEach((bed, k) => {
      expect(bed.to).toBeGreaterThan(bed.from)
      if (k) expect(bed.from).toBeCloseTo(strata[k - 1].to, 6)
    })
  })

  it('mix thick and thin, with few deep hollows', () => {
    const thickness = strata.map((bed) => bed.to - bed.from)
    expect(Math.max(...thickness)).toBeGreaterThan(8)
    expect(Math.min(...thickness)).toBeLessThan(0.2)
    const hollow = strata.reduce((sum, bed, k) => sum + (bed.out < 0.3 ? thickness[k] : 0), 0)
    expect(hollow / strataHeight).toBeLessThan(0.05)
  })

  it('colour every step of the column', () => {
    const tints = strataTints()
    expect(tints).toHaveLength(strataTintSteps)
    // Every step lies wholly within the column, so none comes out dark.
    for (const tint of tints) expect(Math.min(...tint)).toBeGreaterThan(0.7)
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
