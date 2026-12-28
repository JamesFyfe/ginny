import { describe, expect, it } from 'vitest'
import {
  batteryFraction,
  chargeAcross,
  chargeRateWatts,
  fullBattery,
  secondsToFull,
  stepBattery,
  type BatteryConfig,
} from './power.ts'
import { flightTuning } from '../config/tuning.ts'
import { powerTuning } from '../config/power.ts'
import {
  createFlightState,
  flightFixedDt,
  flightPowerWatts,
  simulateFlight,
  stepFlight,
  type FlightInput,
} from './flight.ts'

/** Fixed numbers for the maths, so tuning the real pack does not break these. */
const config: BatteryConfig = { capacityWh: 8, panelPeakWatts: 14, taper: 0.85 }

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
    expect(stepBattery(20, 0, 100, 1, 1, 1, config)).toBe(8)
    expect(stepBattery(-5, -1, 0, 1, 1, 1, config)).toBe(0)
  })
})

describe('batteryFraction', () => {
  it('maps stored energy to 0..1', () => {
    expect(batteryFraction(4, config)).toBe(0.5)
    expect(batteryFraction(-1, config)).toBe(0)
    expect(batteryFraction(99, config)).toBe(1)
  })
})

describe('secondsToFull', () => {
  it('matches the analytic taper integral from empty', () => {
    const expected =
      (8 / (14 * 0.85)) * Math.log(1 / (1 - 0.85)) * 3600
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

  it('spends a steady draw in the dark and never goes below empty', () => {
    // One hour at 1 W with no sun: 1 Wh gone.
    expect(chargeAcross(4, 3600, () => 0, 1, 1, config, 30, () => 1)).toBeCloseTo(3, 6)
    expect(chargeAcross(0.5, 3600, () => 0, 1, 1, config, 30, () => 1)).toBe(0)
  })
})

describe('range per charge (real pack and flight tuning)', () => {
  const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }
  const calm = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
  const hoverRotor = Math.sqrt(1 / calm.thrustToWeight)
  const start = () =>
    createFlightState({
      airborne: true,
      collective: hoverRotor,
      rotorSpeed: hoverRotor,
      position: { x: 0, y: 200, z: 0 },
    })
  const forward = (pitch: number, collective: number): FlightInput => ({
    pitch,
    roll: 0,
    yaw: 0,
    collective,
    controlMode: 'assisted',
  })

  /** Get up to speed, then fly a full pack flat with the fixed-step model. */
  function flyPack(input: FlightInput) {
    let state = simulateFlight(start(), input, 40, calm, flat)
    let wh = fullBattery(powerTuning)
    let metres = 0
    let seconds = 0
    while (wh > 0 && seconds < 600) {
      const draw = flightPowerWatts(state.rotorSpeed, state.velocity, calm)
      wh = stepBattery(wh, flightFixedDt, draw, 0, 1, 1, powerTuning)
      state = stepFlight(state, input, flightFixedDt, calm, flat)
      metres += Math.hypot(state.velocity.x, state.velocity.z) * flightFixedDt
      seconds += flightFixedDt
    }
    return { metres, seconds }
  }

  it('hovers about 107 s', () => {
    expect(flyPack(forward(0, 0)).seconds).toBeCloseTo(107, -1)
  })

  it('covers roughly 1.15 km at cruise', () => {
    const { metres } = flyPack(forward(-0.57, 0))
    expect(metres).toBeGreaterThan(1050)
    expect(metres).toBeLessThan(1250)
  })

  it('covers about the same distance flat out in about 64 s', () => {
    const { metres, seconds } = flyPack(forward(-1, 1))
    expect(seconds).toBeGreaterThan(55)
    expect(seconds).toBeLessThan(75)
    expect(metres).toBeGreaterThan(1000)
    expect(metres).toBeLessThan(1400)
  })
})
