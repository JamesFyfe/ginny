import { describe, expect, it } from 'vitest'
import { plan } from '../config/map.ts'
import { heatingTuning, powerTuning } from '../config/power.ts'
import { timeTuning } from '../config/time.ts'
import { coldScale, groundHeightAt, heatingWatts, type ColdPlace } from './cold.ts'
import { chargeAcross, type BatteryConfig } from './power.ts'
import { secondsToSunrise, sunAt, sunFactor } from './time.ts'
import type { UpgradeDef } from './upgrades.ts'

const sol = timeTuning.solSeconds
// Sunset of sol 2 from the same hour-angle maths as secondsToSunrise.
const H0 = Math.acos(-Math.tan(timeTuning.latitude) * Math.tan(timeTuning.declination))
const sunset = sol + sol * (0.5 + H0 / (2 * Math.PI)) + 1
const night = secondsToSunrise(sunset, timeTuning)!
const lake: ColdPlace = { x: 0, z: 0 }
const shoulder: ColdPlace = plan([4944, 1383])
const crater: ColdPlace = plan([5100, 1700])
const heater: UpgradeDef = {
  id: 'heater-test',
  name: 'Heater',
  part: 'heater',
  description: '',
  cost: 0,
  stop: 0,
  installMinutes: 0,
  effects: { heaterScale: 0.5 },
}

/** A whole night parked at `at`, from a full pack of `capacityWh`. Returns the fraction left at sunrise. */
function nightOn(at: ColdPlace, capacityWh: number, owned: string[] = [], defs: UpgradeDef[] = []): number {
  const config: BatteryConfig = { ...powerTuning, capacityWh }
  const wh = chargeAcross(
    capacityWh,
    night,
    (offset) => sunFactor(sunAt(sunset + offset, timeTuning).elevation),
    1,
    1,
    config,
    30,
    (offset) => heatingWatts(owned, sunset + offset, at, heatingTuning, defs.length ? defs : undefined),
  )
  return wh / capacityWh
}

describe('heatingWatts', () => {
  it('is zero by day', () => {
    expect(heatingWatts([], sol + sol / 2, lake)).toBe(0)
  })

  it('draws the base watts at night on the lake floor, and when the place is unknown', () => {
    expect(heatingWatts([], sunset + 3600, lake)).toBeCloseTo(heatingTuning.baseWatts)
    expect(heatingWatts([], sunset + 3600, null)).toBeCloseTo(heatingTuning.baseWatts)
  })

  it('costs more high on the volcano', () => {
    expect(groundHeightAt(crater)).toBeGreaterThan(900)
    expect(heatingWatts([], sunset + 3600, crater)).toBeGreaterThan(2.5 * heatingTuning.baseWatts)
    expect(coldScale(0)).toBe(1)
    expect(coldScale(heatingTuning.coldTo + 500)).toBe(heatingTuning.topScale)
  })

  it('is halved by the Battery heater', () => {
    const plain = heatingWatts([], sunset + 3600, shoulder)
    expect(heatingWatts(['heater-test'], sunset + 3600, shoulder, heatingTuning, [heater])).toBeCloseTo(plain / 2)
  })
})

describe('a night parked', () => {
  it('is about 11 to 13 hours long', () => {
    expect(night / 3600).toBeGreaterThan(11)
    expect(night / 3600).toBeLessThan(13)
  })

  it('leaves a full starting pack above 70% on the lake floor', () => {
    expect(nightOn(lake, powerTuning.capacityWh)).toBeGreaterThan(0.7)
  })

  it('costs noticeably more on a ledge, but a full Battery III pack keeps over 40%', () => {
    expect(nightOn(shoulder, powerTuning.capacityWh)).toBeLessThan(nightOn(lake, powerTuning.capacityWh) - 0.12)
    expect(nightOn(crater, 23)).toBeGreaterThan(0.4)
  })

  it('never fails: an empty pack stays at zero all night and charges after sunrise', () => {
    const config: BatteryConfig = { ...powerTuning }
    const heat = (offset: number) => heatingWatts([], sunset + offset, crater)
    const sun = (offset: number) => sunFactor(sunAt(sunset + offset, timeTuning).elevation)
    expect(chargeAcross(0, night, sun, 1, 1, config, 30, heat)).toBe(0)
    expect(chargeAcross(0, night + 4 * 3600, sun, 1, 1, config, 30, heat)).toBeGreaterThan(1)
  })
})
