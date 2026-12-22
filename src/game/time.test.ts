import { describe, expect, it } from 'vitest'
import { sunlightTuning } from '../config/skyPalette.ts'
import { timeTuning } from '../config/time.ts'
import {
  addSeconds,
  airMass,
  clockAt,
  formatClock,
  secondsToSunrise,
  skyAt,
  startSeconds,
  sunAt,
  sunFactor,
  sunlightAt,
} from './time.ts'
import { length } from './vec.ts'

/** The clock maths at a fixed start, so moving the real start time does not break these. */
const config = { ...timeTuning, startSol: 1, startHour: 10 }

describe('sol clock', () => {
  it('starts at sol 1, 10:00', () => {
    const start = startSeconds(config)
    expect(start).toBeCloseTo(10 * (config.solSeconds / 24), 6)
    const clock = clockAt(start, config)
    expect(clock.sol).toBe(1)
    expect(clock.hour).toBeCloseTo(10, 9)
    expect(formatClock(clock)).toBe('Sol 1 · 10:00')
  })

  it('stays on sol 1 through the afternoon', () => {
    const afternoon = addSeconds(startSeconds(config), 12 * (config.solSeconds / 24))
    const clock = clockAt(afternoon, config)
    expect(clock.sol).toBe(1)
    expect(formatClock(clock)).toBe('Sol 1 · 22:00')
  })

  it('advances one sol while keeping the same local time', () => {
    const start = startSeconds(config)
    const next = addSeconds(start, config.solSeconds)
    const clock = clockAt(next, config)
    expect(clock.sol).toBe(2)
    expect(formatClock(clock)).toBe('Sol 2 · 10:00')
  })
})

describe('sun position', () => {
  it('is high enough at game start for full daytime sky', () => {
    const start = startSeconds(config)
    const { elevation } = sunAt(start, config)
    expect(elevation).toBeGreaterThan(0.45)
    const sky = skyAt(start, config)
    expect(sky.sunIntensity).toBeGreaterThan(0)
  })

  it('is below the horizon at local midnight with night sky', () => {
    const { elevation } = sunAt(0, config)
    expect(elevation).toBeLessThan(0)
    const sky = skyAt(0, config)
    expect(sky.sunIntensity).toBe(0)
  })

  it('feeds charging from elevation', () => {
    expect(sunFactor(0)).toBe(0)
    expect(sunFactor(-0.5)).toBe(0)
    const elev = 1
    expect(sunFactor(elev)).toBeCloseTo(Math.sin(elev))
  })

  it('puts the morning sun in the east', () => {
    const morning = 8 * 3600
    const { direction } = sunAt(morning, config)
    expect(direction.x).toBeGreaterThan(0)
  })

  it('is higher at noon than at 10:00', () => {
    const atTen = sunAt(10 * 3600, config).elevation
    const atNoon = sunAt(config.solSeconds / 2, config).elevation
    expect(atNoon).toBeGreaterThan(atTen)
  })

  it('uses a unit-length direction vector', () => {
    const start = startSeconds(config)
    const { direction } = sunAt(start, config)
    expect(length(direction)).toBeCloseTo(1, 5)
  })
})

describe('sky grades', () => {
  it('tints only the daytime horizon when overridden', () => {
    const start = startSeconds(config)
    const sky = skyAt(start, config, '#ffffff')
    expect(sky.horizon).toBe('#ffffff')
  })

  it('shows stars at night and none by day', () => {
    expect(skyAt(0, config).stars).toBeGreaterThan(0.9)
    expect(skyAt(startSeconds(config), config).stars).toBe(0)
  })

  it('glows brightest round a setting sun', () => {
    const day = skyAt(startSeconds(config), config)
    const sunset = skyAt(sunsetSeconds(), config)
    expect(sunset.aureoleStrength).toBeGreaterThan(day.aureoleStrength)
    expect(sunset.horizonGlow).toBeGreaterThan(day.horizonGlow)
  })
})

/** Game seconds of the first sunset: the last second with the sun up after noon. */
function sunsetSeconds(): number {
  let at = config.solSeconds / 2
  while (sunAt(at + 60, config).elevation > 0) at += 60
  return at
}

describe('sunlight through the dust', () => {
  const degrees = (d: number) => (d * Math.PI) / 180
  const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

  it('has the tuned intensity at the reference elevation', () => {
    expect(sunlightAt(sunlightTuning.referenceElevation).intensity).toBeCloseTo(sunlightTuning.intensity, 5)
  })

  it('dims and warms as the sun gets lower', () => {
    const high = sunlightAt(degrees(30))
    const low = sunlightAt(degrees(3))
    expect(low.intensity).toBeLessThan(high.intensity * 0.6)
    const [hr, , hb] = rgb(high.color)
    const [lr, , lb] = rgb(low.color)
    expect(lb / lr).toBeLessThan(hb / hr)
  })

  it('is gone once the disc has set', () => {
    expect(sunlightAt(-sunlightTuning.setBy - 0.001).intensity).toBe(0)
  })

  it('counts more air toward the horizon', () => {
    expect(airMass(Math.PI / 2)).toBeCloseTo(1, 2)
    expect(airMass(degrees(5))).toBeGreaterThan(airMass(degrees(30)))
    expect(Number.isFinite(airMass(0))).toBe(true)
  })
})
describe('secondsToSunrise', () => {
  it('lands on the moment the sun clears the horizon, within the next sol', () => {
    const now = startSeconds(timeTuning)
    const wait = secondsToSunrise(now, timeTuning)
    expect(wait).not.toBeNull()
    expect(wait!).toBeGreaterThan(0)
    expect(wait!).toBeLessThanOrEqual(timeTuning.solSeconds)
    expect(sunAt(now + wait! - 30, timeTuning).elevation).toBeLessThan(0)
    expect(sunAt(now + wait! + 30, timeTuning).elevation).toBeGreaterThan(0)
  })
})
