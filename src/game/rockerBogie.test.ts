import { describe, expect, it } from 'vitest'
import { roverChassisTuning } from '../config/rover.ts'
import { hubHeight, solveRockerBogie, stuckTry, wheelTravelShare, type RockerBogiePose } from './rockerBogie.ts'

const shape = roverChassisTuning.shape
const pose = (): RockerBogiePose => ({ rocker: 0, bogie: 0, lift: 0 })

describe('rocker-bogie', () => {
  it('lies as modelled on flat ground', () => {
    expect(solveRockerBogie(shape, 0, 0, 0, pose())).toEqual({ rocker: 0, bogie: 0, lift: 0 })
  })

  it('puts every wheel on its ground', () => {
    for (const [front, middle, rear] of [[0.1, 0, 0], [0, 0.12, 0], [-0.05, 0.08, -0.03], [0.15, -0.1, 0.05]]) {
      const at = solveRockerBogie(shape, front, middle, rear, pose())
      expect(hubHeight(shape, at, 'front')).toBeCloseTo(front, 3)
      expect(hubHeight(shape, at, 'middle')).toBeCloseTo(middle, 3)
      expect(hubHeight(shape, at, 'rear')).toBeCloseTo(rear, 3)
    }
  })

  it('lifts the front of the rocker over a rock, and the front of the bogie for the middle wheel', () => {
    expect(solveRockerBogie(shape, 0.1, 0, 0, pose()).rocker).toBeGreaterThan(0.04)
    expect(solveRockerBogie(shape, 0, 0.1, 0, pose()).bogie).toBeGreaterThan(0.06)
  })
})

describe('wheels', () => {
  it('roll farther on the outside of a bend', () => {
    // Plus curvature turns left, so the right wheels are outside.
    expect(wheelTravelShare(1.1, 0, 0.2)).toBeGreaterThan(1)
    expect(wheelTravelShare(-1.1, 0, 0.2)).toBeLessThan(1)
    expect(wheelTravelShare(1.1, 1.1, 0)).toBe(1)
  })

  it('slip in short tries, easing on and off, with a rest between', () => {
    const cycle = { every: 7, on: 2, ramp: 0.5 }
    expect(stuckTry(0, cycle).slip).toBe(0)
    expect(stuckTry(1, cycle).slip).toBe(1)
    expect(stuckTry(3, cycle).slip).toBe(0)
    expect(stuckTry(3, cycle).heave).toBeCloseTo(0)
    expect(stuckTry(8, cycle).slip).toBe(1)
  })
})
