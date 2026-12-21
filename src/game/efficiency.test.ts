import { describe, expect, it } from 'vitest'
import { efficiencyTuning } from '../config/efficiency.ts'
import { powerTuning } from '../config/power.ts'
import { flightTuning } from '../config/tuning.ts'
import {
  bestCruise,
  createEfficiencyMeter,
  cruiseWatts,
  efficiencyTone,
  meterWhPerKm,
  stepEfficiencyMeter,
  whPerKm,
} from './efficiency.ts'
import { flightConfigFor } from './upgrades.ts'

describe('energy per distance', () => {
  it('is power over ground speed in Wh/km, and a dash while hovering', () => {
    // 360 W at 10 m/s is 36 J/m: 10 Wh/km.
    expect(whPerKm(360, 10)).toBeCloseTo(10, 6)
    expect(whPerKm(336, 0)).toBeNull()
    expect(whPerKm(336, efficiencyTuning.minSpeed - 0.1)).toBeNull()
  })

  it('needs about hover power at a slow cruise, and none past what the rotors can hold', () => {
    const slow = cruiseWatts(3, flightTuning)!
    expect(slow).toBeGreaterThan(flightTuning.hoverPowerWatts)
    expect(slow).toBeLessThan(flightTuning.hoverPowerWatts * 1.02)
    expect(cruiseWatts(efficiencyTuning.scanMaxSpeed, flightTuning)).toBeNull()
  })

  it('finds the best cruise from the power model, matching the range target', () => {
    const best = bestCruise(flightTuning)
    expect(best.speed).toBeGreaterThan(10)
    expect(best.speed).toBeLessThan(25)
    // A stock pack goes about 1.15–1.2 km at its best (docs/plan.md).
    const range = powerTuning.capacityWh / best.whPerKm
    expect(range).toBeGreaterThan(1.05)
    expect(range).toBeLessThan(1.35)
    for (const speed of [4, 8, 12]) {
      expect(whPerKm(cruiseWatts(speed, flightTuning)!, speed)!).toBeGreaterThanOrEqual(best.whPerKm - 1e-9)
    }
    expect(bestCruise(flightTuning)).toBe(best)
  })

  it('gets better with lighter, better blades', () => {
    const upgraded = flightConfigFor(flightTuning, ['rotors-1', 'rotors-motors'])
    expect(bestCruise(upgraded).whPerKm).toBeLessThan(bestCruise(flightTuning).whPerKm)
  })

  it('colours green near the best, orange well off it, gray between', () => {
    expect(efficiencyTone(10, 10)).toBe('good')
    expect(efficiencyTone(10 * (1 + efficiencyTuning.goodWithin) - 0.01, 10)).toBe('good')
    expect(efficiencyTone(12.5, 10)).toBe('neutral')
    expect(efficiencyTone(10 * (1 + efficiencyTuning.badBeyond) + 0.01, 10)).toBe('bad')
    expect(efficiencyTone(10, 0)).toBe('neutral')
  })

  it('smooths power and speed so the readout settles instead of flickering', () => {
    let meter = createEfficiencyMeter()
    expect(meterWhPerKm(meter)).toBeNull()
    meter = stepEfficiencyMeter(meter, 360, 10, 0.1)
    expect(meter.speed).toBeGreaterThan(0)
    expect(meter.speed).toBeLessThan(10)
    for (let i = 0; i < 200; i += 1) meter = stepEfficiencyMeter(meter, 360, 10, 1 / 60)
    expect(meterWhPerKm(meter)).toBeCloseTo(10, 1)
  })
})
