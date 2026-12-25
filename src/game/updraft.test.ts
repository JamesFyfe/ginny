import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { updraftTuning } from '../config/winch.ts'
import { rimHeight } from './loadGround.ts'
import { updraftAt, updraftShare, withPush } from './updraft.ts'

const over = (id: 'first-light' | 'middle-eye' | 'stair-2', up: number, east = 0) => {
  const { x, z } = sites[id]
  return { x: x + east, y: rimHeight(x, z, terrainTuning) + up, z }
}
/** The push over two minutes of the clock, once a real second. */
const pushes = (night: boolean) => [...Array(120).keys()].map((s) => updraftAt(over('first-light', 3), 400_000 + s * 30, night, terrainTuning)!)

describe('warm air from the tube', () => {
  it('rises out of both skylights and nowhere else', () => {
    expect(updraftShare(over('first-light', 3), terrainTuning)).toBe(1)
    expect(updraftShare(over('middle-eye', 3), terrainTuning)).toBeGreaterThan(0.9)
    expect(updraftShare(over('first-light', 3, 25), terrainTuning)).toBe(0)
    expect(updraftShare(over('first-light', 30), terrainTuning)).toBe(0)
    expect(updraftAt(over('stair-2', 3), 1000, true, terrainTuning)).toBeNull()
  })

  it('is gentle: never more than a third of full stick, and always some lift', () => {
    for (const push of pushes(true)) {
      expect(Math.hypot(push.x, push.z)).toBeLessThan(0.65)
      expect(push.y).toBeGreaterThan(0)
      expect(push.y).toBeLessThan(flightTuning.gravity * 0.1)
    }
    const sideways = pushes(true).map((push) => push.x)
    expect(Math.max(...sideways)).toBeGreaterThan(0.1)
    expect(Math.min(...sideways)).toBeLessThan(-0.1)
  })

  it('is weaker by day, and the same at the same moment', () => {
    pushes(false).forEach((push, i) => expect(push.y).toBeCloseTo(pushes(true)[i].y * updraftTuning.day, 6))
    expect(pushes(true)).toEqual(pushes(true))
  })

  it('adds to the wind on her', () => {
    const flight = withPush(flightTuning, { x: 0.2, y: 0.1, z: -0.3 })
    expect(flight.windAccelX).toBeCloseTo(flightTuning.windAccelX + 0.2)
    expect(flight.windAccelY).toBeCloseTo(0.1)
    expect(withPush(flightTuning, null)).toBe(flightTuning)
  })
})
