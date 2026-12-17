/**
 * The fast clock (timeTuning.clockRate): Ginny flies in real seconds while the
 * world runs faster, charging takes a few real minutes, and Percy holds still
 * while she is landed beside it.
 */
import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { roverTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign, stepCampaign, type Campaign } from './campaign.ts'
import { roverStops } from '../config/rover.ts'
import { chargeEtaSeconds } from './sleep.ts'
import { marsHourSeconds } from './time.ts'

const hr = marsHourSeconds(timeTuning)
const rate = timeTuning.clockRate
/** Sol 1 at `hour`. */
const at = (hour: number) => hour * hr

function padDone(campaign: Campaign): Campaign {
  const ids = roverStops[0].departAfter ?? []
  return {
    ...campaign,
    missions: campaign.missions.map((state) => (ids.includes(state.id) ? { ...state, status: 'complete' as const } : state)),
  }
}

describe('the clock runs fast; Ginny does not', () => {
  it('moves the world clockRate game seconds per real second', () => {
    const start = createCampaign()
    const next = stepCampaign(start, { dt: 2, drawWatts: 0, roverDistance: 100 })
    expect(next.absSeconds - start.absSeconds).toBeCloseTo(2 * rate, 6)
  })

  it('spends the rotors’ draw over real seconds', () => {
    const start = { ...createCampaign(), absSeconds: at(22) }
    const flying = stepCampaign(start, { dt: 10, drawWatts: 360, roverDistance: 100, airborne: true, rotorSpeed: 1 })
    expect(start.batteryWh - flying.batteryWh).toBeCloseTo((360 * 10) / 3600, 6)
  })

  it('charges from the panel over game seconds', () => {
    const start = { ...createCampaign(), batteryWh: 2, absSeconds: at(12) }
    const fast = stepCampaign(start, { dt: 10, drawWatts: 0, roverDistance: 100, grounded: true, rotorSpeed: 0 })
    const slow = stepCampaign(start, { dt: 10 * rate, drawWatts: 0, roverDistance: 100, grounded: true, rotorSpeed: 0, clockRate: 1 })
    expect(fast.batteryWh).toBeGreaterThan(2.5)
    expect(fast.batteryWh).toBeCloseTo(slow.batteryWh, 6)
  })

  it('holds the world while the clock rate is 0 (the workshop is open)', () => {
    const start = createCampaign()
    const held = stepCampaign(start, { dt: 5, drawWatts: 0, roverDistance: 3, grounded: true, rotorSpeed: 0, clockRate: 0 })
    expect(held.absSeconds).toBe(start.absSeconds)
    expect(held.batteryWh).toBe(start.batteryWh)
  })
})

describe('Percy waits for Ginny beside it', () => {
  const ready = { ...padDone(createCampaign()), absSeconds: at(10) }
  const step = (campaign: Campaign, roverDistance: number, grounded: boolean) =>
    stepCampaign(campaign, { dt: 1, drawWatts: 0, roverDistance, grounded, airborne: !grounded, rotorSpeed: grounded ? 0 : 1 })

  it('does not drive off while she is landed within arm’s reach', () => {
    let campaign = ready
    for (let i = 0; i < 30; i += 1) campaign = step(campaign, campaignTuning.armRadius - 0.5, true)
    expect(campaign.rover.distance).toBe(0)
  })

  it('drives on once she takes off, or lands farther away', () => {
    expect(step(ready, campaignTuning.armRadius - 0.5, false).rover.distance).toBeCloseTo(roverTuning.speed * rate, 9)
    expect(step(ready, campaignTuning.armRadius + 2, true).rover.distance).toBeCloseTo(roverTuning.speed * rate, 9)
  })
})

describe('charge times, in real minutes awake', () => {
  /** Real seconds to fill an empty pack at noon. */
  function fill(roverDistance: number, owned: string[] = []): number {
    const empty = { ...createCampaign(), absSeconds: at(12), batteryWh: 0, owned }
    return chargeEtaSeconds(empty, { roverDistance })! / rate
  }

  it('about a minute or two beside Percy at first', () => {
    const seconds = fill(3)
    expect(seconds).toBeGreaterThan(45)
    expect(seconds).toBeLessThan(120)
  })

  it('quicker with the charge links and Solar', () => {
    expect(fill(3, ['charge-1'])).toBeLessThan(fill(3))
    expect(fill(3, ['charge-1', 'charge-2', 'solar-1', 'solar-2'])).toBeLessThan(fill(3, ['charge-1']))
  })

  it('a few minutes on the panel alone', () => {
    const seconds = fill(200)
    expect(seconds).toBeGreaterThan(150)
    expect(seconds).toBeLessThan(330)
    expect(powerTuning.capacityWh).toBe(10)
  })
})
