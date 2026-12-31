import { describe, expect, it } from 'vitest'
import { createRope, stepRope } from './rope.ts'

const tuning = { gravity: 3.72, drag: 0.8 }
const still = () => ({ x: 0, y: 0, z: 0 })
const lengthOf = (points: readonly { x: number; y: number; z: number }[]) =>
  points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y, p.z - points[i].z), 0)

describe('rope', () => {
  it('starts straight, and hangs straight when nothing moves it', () => {
    const rope = createRope({ x: 0, y: 8, z: 0 }, { x: 0, y: 2, z: 0 }, 12, still)
    for (let i = 0; i < 120; i += 1) stepRope(rope, { x: 0, y: 8, z: 0 }, 1 / 60, tuning)
    expect(rope.points.at(-1)?.x).toBeCloseTo(0)
    expect(rope.points.at(-1)?.y).toBeCloseTo(2, 0)
  })

  it('springs up when cut loose, then falls back, about as long as it was', () => {
    const rope = createRope({ x: 0, y: 8, z: 0 }, { x: 0.5, y: 2, z: 0 }, 12, (share) => ({ x: share, y: 5 * share, z: 0 }))
    let top = -Infinity
    for (let i = 0; i < 240; i += 1) {
      stepRope(rope, { x: 0, y: 8, z: 0 }, 1 / 60, tuning)
      top = Math.max(top, rope.points.at(-1)?.y ?? 0)
      expect(lengthOf(rope.points)).toBeLessThan(6.02 * 1.1)
    }
    expect(top).toBeGreaterThan(2.8)
    expect(rope.points.at(-1)?.y).toBeLessThan(2.6)
  })

  it('held at both ends, spare rope hangs down between them, and onto the ground', () => {
    const from = { x: 0, y: 3, z: 0 }
    const tail = { x: 2, y: 3, z: 0 }
    const rope = createRope(from, tail, 20, still)
    rope.spacing = 3 / 20
    for (let i = 0; i < 300; i += 1) stepRope(rope, from, 1 / 60, tuning, { tail })
    expect(rope.points.at(-1)).toEqual(tail)
    expect(lengthOf(rope.points)).toBeLessThan(3.05)
    const lowest = rope.points.reduce((low, p) => (p.y < low.y ? p : low))
    expect(lowest.y).toBeLessThan(2.2)
    expect(lowest.x).toBeCloseTo(1, 0)
    for (const p of rope.points) expect(Math.abs(p.z)).toBeLessThan(1e-6)
    for (let i = 0; i < 300; i += 1) stepRope(rope, from, 1 / 60, tuning, { tail, floor: 2.5 })
    expect(Math.min(...rope.points.map((p) => p.y))).toBeGreaterThan(2.45)
  })

  it('held at both ends and drawn tight, it bows downwind and stays near its length', () => {
    const from = { x: 0, y: 6, z: 0 }
    const tail = { x: 0, y: 0, z: 0 }
    const rope = createRope(from, tail, 20, still)
    rope.spacing = (6 * 1.004) / 20
    for (let i = 0; i < 200; i += 1) stepRope(rope, from, 1 / 60, tuning, { tail, wind: { x: 15, z: 0 } })
    expect(rope.points[10].x).toBeGreaterThan(0.1)
    expect(rope.points[10].x).toBeLessThan(0.6)
    expect(lengthOf(rope.points)).toBeLessThan(6.1)
  })

  it('trails behind the end that carries it', () => {
    const rope = createRope({ x: 0, y: 8, z: 0 }, { x: 0, y: 2, z: 0 }, 12, still)
    let x = 0
    for (let i = 1; i <= 120; i += 1) {
      x = 4 * (i / 60) ** 2
      stepRope(rope, { x, y: 8, z: 0 }, 1 / 60, tuning)
    }
    expect(rope.points[0].x).toBeCloseTo(x)
    expect(rope.points.at(-1)?.x).toBeLessThan(x - 2)
  })
})
