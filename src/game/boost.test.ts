import { describe, expect, it } from 'vitest'
import { boostTuning } from '../config/boost.ts'
import { flightTuning } from '../config/tuning.ts'
import { boostReady, boosting, boostSecondsLeft, coldBoost, stepBoost, withBoost, type BoostState } from './boost.ts'
import { climbThrustToWeight, flightPowerWatts } from './flight.ts'

const dt = 1 / 60
function run(state: BoostState, seconds: number, held: boolean, flying = true, burst = 5): BoostState {
  for (let t = 0; t < seconds - 1e-9; t += dt) state = stepBoost(state, { held, flying, seconds: burst, dt })
  return state
}

describe('boost motors', () => {
  it('does nothing without them, or on the ground', () => {
    expect(run(coldBoost, 2, true, true, 0)).toEqual(coldBoost)
    expect(run(coldBoost, 2, true, false)).toMatchObject({ heat: 0, level: 0 })
  })

  it('runs for the length of the burst, then has to cool right down', () => {
    const going = run(coldBoost, 4.8, true)
    expect(boosting(going)).toBe(true)
    const spent = run(going, 0.4, true)
    expect(spent.spent).toBe(true)
    expect(run(spent, 1, true).level).toBe(0)
    const cooling = run(spent, boostTuning.coolSeconds - 1, true)
    expect(boostReady(cooling)).toBe(false)
    expect(boostSecondsLeft(cooling, 5)).toBeLessThan(1.2)
    expect(boostReady(run(cooling, 1.5, false))).toBe(true)
  })

  it('a short burst leaves the rest to use', () => {
    const after = run(run(coldBoost, 2, true), 0.5, false)
    expect(boostReady(after)).toBe(true)
    expect(boostSecondsLeft(after, 5)).toBeGreaterThan(3)
  })

  it('climbs harder, leans further and drinks power', () => {
    const boosted = withBoost(flightTuning, 1)
    expect(withBoost(flightTuning, 0)).toBe(flightTuning)
    expect(climbThrustToWeight(boosted)).toBeGreaterThan(climbThrustToWeight(flightTuning) * 1.4)
    expect(boosted.maxTilt).toBeGreaterThan(flightTuning.maxTilt)
    const still = { x: 0, y: 0, z: 0 }
    expect(flightPowerWatts(1, still, boosted)).toBeGreaterThan(flightPowerWatts(flightTuning.climbRotorMax, still, flightTuning) * 2.5)
    // Whatever she leans, that thrust still holds her up.
    expect(climbThrustToWeight(boosted) * Math.cos(boosted.maxTilt)).toBeGreaterThanOrEqual(1)
  })
})
