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
