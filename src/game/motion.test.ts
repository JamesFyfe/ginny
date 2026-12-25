import { describe, expect, it } from 'vitest'
import { approach, stepServo, stepSpring } from './motion.ts'

function servoRun(fps: number, seconds: number) {
  const servo = { at: 0, speed: 0 }
  let top = 0
  let furthest = 0
  for (let i = 0; i < seconds * fps; i += 1) {
    stepServo(servo, 1, 0.8, 2, 1 / fps)
    top = Math.max(top, Math.abs(servo.speed))
    furthest = Math.max(furthest, servo.at)
  }
  return { ...servo, top, furthest }
}

describe('servo', () => {
  it('reaches the goal, stops there, and never overshoots or passes its top speed', () => {
    for (const fps of [30, 60, 144]) {
      const run = servoRun(fps, 3)
      expect(run.at).toBe(1)
      expect(run.speed).toBe(0)
      expect(run.top).toBeLessThanOrEqual(0.8 + 1e-9)
      expect(run.furthest).toBeLessThan(1.002)
    }
  })

  it('gathers speed instead of starting at full speed', () => {
    const servo = { at: 0, speed: 0 }
    stepServo(servo, 1, 0.8, 2, 0.1)
    expect(servo.speed).toBeCloseTo(0.2, 3)
  })

  it('moves the same at any frame rate', () => {
    expect(servoRun(30, 1).at).toBeCloseTo(servoRun(120, 1).at, 2)
  })
})

describe('spring', () => {
  const swing = (fps: number) => {
    const spring = { at: 0, speed: 1 }
    for (let i = 0; i < fps / 2; i += 1) stepSpring(spring, 0, 20, 0.3, 1 / fps)
    return spring.at
  }

  it('is exact, so the frame rate does not matter', () => {
    expect(swing(30)).toBeCloseTo(swing(240), 9)
  })

  it('overshoots, then settles on its goal', () => {
    const spring = { at: 1, speed: 0 }
    let lowest = 1
    for (let i = 0; i < 240; i += 1) {
      stepSpring(spring, 0, 20, 0.3, 1 / 60)
      lowest = Math.min(lowest, spring.at)
    }
    expect(lowest).toBeLessThan(-0.1)
    expect(Math.abs(spring.at)).toBeLessThan(1e-6)
  })

  it('holds still while time does', () => {
    const spring = { at: 0.4, speed: 2 }
    stepSpring(spring, 0, 20, 0.3, 0)
    expect(spring).toEqual({ at: 0.4, speed: 2 })
    expect(approach(5, 0)).toBe(0)
  })
})
