import { describe, expect, it } from 'vitest'
import { bucketByDistance, buildLodGrid } from './rockLod.ts'
import { hash2 } from './noise.ts'

function scatter(count: number) {
  const xs = new Float32Array(count)
  const ys = new Float32Array(count)
  const zs = new Float32Array(count)
  for (let index = 0; index < count; index += 1) {
    xs[index] = (hash2(index, 1, 3) - 0.5) * 200
    ys[index] = hash2(index, 2, 3) * 4
    zs[index] = (hash2(index, 3, 3) - 0.5) * 200
  }
  return { xs, ys, zs }
}

function bruteForce(
  xs: Float32Array,
  ys: Float32Array,
  zs: Float32Array,
  at: [number, number, number],
  limits: number[],
): number[][] {
  const levels: number[][] = limits.map(() => [])
  for (let index = 0; index < xs.length; index += 1) {
    const distance = Math.hypot(xs[index] - at[0], ys[index] - at[1], zs[index] - at[2])
    const level = limits.findIndex((limit) => distance <= limit)
    if (level >= 0) levels[level].push(index)
  }
  return levels
}

function run(grid: ReturnType<typeof buildLodGrid>, at: [number, number, number], limits: number[]) {
  const out = limits.map(() => new Int32Array(grid.xs.length))
  const counts = new Int32Array(limits.length)
  bucketByDistance(grid, at[0], at[1], at[2], limits, out, counts)
  return out.map((ids, level) => [...ids.subarray(0, counts[level])].sort((a, b) => a - b))
}

describe('rock lod grid', () => {
  const { xs, ys, zs } = scatter(5000)
  const grid = buildLodGrid(xs, ys, zs, 12)

  it('holds every instance exactly once', () => {
    expect(grid.order.length).toBe(5000)
    expect(new Set(grid.order).size).toBe(5000)
    expect(grid.start[grid.start.length - 1]).toBe(5000)
  })

  it('matches a brute-force scan at several viewpoints', () => {
    const views: [number, number, number][] = [
      [0, 2, 0],
      [95, 30, -80],
      [-140, 5, 10],
      [12.5, 0, 60],
    ]
    for (const view of views) {
      const limits = [8, 30, 75]
      expect(run(grid, view, limits)).toEqual(bruteForce(xs, ys, zs, view, limits))
    }
  })

  it('puts each instance in the nearest level that covers it', () => {
    const levels = run(grid, [0, 0, 0], [10, 40, 90])
    const seen = new Set<number>()
    levels.forEach((ids, level) => {
      for (const index of ids) {
        expect(seen.has(index)).toBe(false)
        seen.add(index)
        const distance = Math.hypot(xs[index], ys[index], zs[index])
        expect(distance).toBeLessThanOrEqual([10, 40, 90][level])
        if (level > 0) expect(distance).toBeGreaterThan([10, 40, 90][level - 1])
      }
    })
  })

  it('draws everything when the last limit is infinite', () => {
    const levels = run(grid, [500, 0, 500], [20, Infinity])
    expect(levels[0].length + levels[1].length).toBe(5000)
  })

  it('handles an empty variant', () => {
    const empty = buildLodGrid(new Float32Array(0), new Float32Array(0), new Float32Array(0), 12)
    expect(run(empty, [0, 0, 0], [10, Infinity])).toEqual([[], []])
  })
})
