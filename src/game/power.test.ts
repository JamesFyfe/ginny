import { describe, expect, it } from 'vitest'
import { powerTuning } from '../config/power.ts'
import { flightTuning } from '../config/tuning.ts'
import {
  batteryFraction,
  chargeAcross,
  chargeRateWatts,
  fullBattery,
  secondsToFull,
  stepBattery,
} from './power.ts'

const config = powerTuning

describe('chargeRateWatts', () => {
  it('charges an empty pack at peak panel output in ideal conditions', () => {
    expect(chargeRateWatts(0, 1, 1, 1, config)).toBe(14)
  })

  it('charges a full pack at 15% of peak when taper is 0.85', () => {
    expect(chargeRateWatts(1, 1, 1, 1, config)).toBeCloseTo(14 * 0.15, 10)
  })

  it('does not charge at night', () => {
    expect(chargeRateWatts(0, 0, 1, 1, config)).toBe(0)
  })

  it('does not charge in zero weather', () => {
    expect(chargeRateWatts(0, 1, 0, 1, config)).toBe(0)
  })
})

describe('stepBattery', () => {
  it('drops energy under hover draw with no sun', () => {
    const full = fullBattery(config)
    const next = stepBattery(full, 10, 350, 0, 1, 1, config)
    const expectedDrop = (350 * 10) / 3600
    expect(full - next).toBeCloseTo(expectedDrop, 10)
  })

  it('does not go below empty', () => {
    const next = stepBattery(0, 1000, 500, 0, 1, 1, config)
    expect(next).toBe(0)
  })

  it('does not go above capacity', () => {
    const full = fullBattery(config)
    const next = stepBattery(full, 10_000, 0, 1, 1, 1, config)
    expect(next).toBe(full)
  })

  it('returns clamped charge when dt is non-positive', () => {
    expect(stepBattery(20, 0, 100, 1, 1, 1, config)).toBe(16)
    expect(stepBattery(-5, -1, 0, 1, 1, 1, config)).toBe(0)
  })
})

describe('batteryFraction', () => {
  it('maps stored energy to 0..1', () => {
    expect(batteryFraction(8, config)).toBe(0.5)
    expect(batteryFraction(-1, config)).toBe(0)
    expect(batteryFraction(99, config)).toBe(1)
  })
})

describe('secondsToFull', () => {
  it('matches the analytic taper integral from empty', () => {
    const expected =
      (16 / (14 * 0.85)) * Math.log(1 / (1 - 0.85)) * 3600
    expect(secondsToFull(0, 1, 1, 1, config)).toBeCloseTo(expected, 6)
  })

  it('is zero when already full', () => {
    expect(secondsToFull(fullBattery(config), 1, 1, 1, config)).toBe(0)
  })

  it('is null at night', () => {
    expect(secondsToFull(0, 0, 1, 1, config)).toBeNull()
  })
})

describe('chargeAcross', () => {
  it('matches stepped integration at fixed sun', () => {
    const startWh = 4
    const totalSeconds = 600
    const stepped = chargeAcross(startWh, totalSeconds, () => 1, 1, 1, config, 30)

    let wh = startWh
    for (let i = 0; i < 20; i += 1) {
      wh = stepBattery(wh, 30, 0, 1, 1, 1, config)
    }
    expect(stepped).toBeCloseTo(wh, 10)
  })
})

describe('hover endurance', () => {
  it('gives roughly two minutes on a full pack at hover power', () => {
    const hoverW = flightTuning.hoverPowerWatts
    const durationSeconds = (fullBattery(config) * 3600) / hoverW
    expect(durationSeconds).toBeGreaterThan(120)
    expect(durationSeconds).toBeLessThan(200)

    let wh = fullBattery(config)
    const end = stepBattery(wh, durationSeconds, hoverW, 0, 1, 1, config)
    expect(end).toBeCloseTo(0, 3)
  })
})