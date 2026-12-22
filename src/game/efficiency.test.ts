import { describe, expect, it } from 'vitest'
import { efficiencyTuning } from '../config/efficiency.ts'
import { powerTuning } from '../config/power.ts'
import { flightTuning } from '../config/tuning.ts'
import {
  bestCruise,
  createEfficiencyMeter,
  cruiseWatts,
  efficiencyTone,
  levelFlightWatts,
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
    expect(efficiencyTone(10 * (1 + (efficiencyTuning.goodWithin + efficiencyTuning.badBeyond) / 2), 10)).toBe('neutral')
    expect(efficiencyTone(10 * (1 + efficiencyTuning.badBeyond) + 0.01, 10)).toBe('bad')
    expect(efficiencyTone(10, 0)).toBe('neutral')
  })

  it('is green at an ordinary cruise on the stock craft and with upgrades, orange only when slow', () => {
    for (const owned of [[], ['rotors-1', 'rotors-motors', 'battery-pack']]) {
      const config = flightConfigFor(flightTuning, owned)
      const best = bestCruise(config).whPerKm
      const tone = (speed: number) => efficiencyTone(whPerKm(levelFlightWatts(speed, config), speed)!, best)
      for (const speed of [9.5, 11, 13, 16, 19]) expect(tone(speed), `${speed} m/s`).toBe('good')
      for (const speed of [6.5, 7, 8]) expect(tone(speed), `${speed} m/s`).toBe('neutral')
      expect(tone(4)).toBe('bad')
    }
  })

  it('counts only horizontal speed: climbing, level and descending read the same', () => {
    const read = (y: number) => {
      let meter = createEfficiencyMeter()
      for (let i = 0; i < 600; i += 1) meter = stepEfficiencyMeter(meter, { x: 6, y, z: 8 } as { x: number; z: number }, 1 / 60)
      return meterWhPerKm(meter, flightTuning)!
    }
    const level = read(0)
    expect(level).toBeCloseTo(whPerKm(cruiseWatts(10, flightTuning)!, 10)!, 2)
    expect(read(3)).toBe(level)
    expect(read(-4)).toBe(level)
  })

  it('carries on past the fastest level flight without a gap', () => {
    const { scanStep } = efficiencyTuning
    let top = 10
    while (cruiseWatts(top + scanStep, flightTuning) != null) top += scanStep
    const over = levelFlightWatts(top + scanStep, flightTuning)
    expect(over).toBeGreaterThan(levelFlightWatts(top, flightTuning))
    expect(over).toBeLessThan(levelFlightWatts(top, flightTuning) * 1.05)
  })

  it('smooths speed so the readout settles instead of flickering', () => {
    let meter = createEfficiencyMeter()
    expect(meterWhPerKm(meter, flightTuning)).toBeNull()
    meter = stepEfficiencyMeter(meter, { x: 10, z: 0 }, 0.1)
    expect(meter.speed).toBeGreaterThan(0)
    expect(meter.speed).toBeLessThan(10)
    for (let i = 0; i < 600; i += 1) meter = stepEfficiencyMeter(meter, { x: 10, z: 0 }, 1 / 60)
    expect(meterWhPerKm(meter, flightTuning)).toBeCloseTo(whPerKm(levelFlightWatts(10, flightTuning), 10)!, 1)
  })
})
