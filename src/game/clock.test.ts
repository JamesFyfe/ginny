/**
 * The fast clock (timeTuning.clockRate): Ginny flies in real seconds while the
 * world runs faster, charging takes a few real minutes, and Percy waits for
 * her beside it while she uses it or charges, and a minute more.
 */
import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { roverTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign, requestCharge, stepCampaign, type Campaign } from './campaign.ts'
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
  const step = (campaign: Campaign, roverDistance: number, grounded: boolean, usingPercy = false) =>
    stepCampaign(campaign, {
      dt: 1,
      drawWatts: 0,
      roverDistance,
      grounded,
      airborne: !grounded,
      rotorSpeed: grounded ? 0 : 1,
      usingPercy,
      callPercy: usingPercy,
    })
  const close = campaignTuning.armRadius - 0.5
  const look = campaignTuning.landWaitSeconds
  const wait = campaignTuning.besideWaitSeconds

  it('stops and watches her a few seconds after she lands near it, then drives on', () => {
    let campaign = ready
    for (let i = 0; i < look - 1; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBe(0)
    for (let i = 0; i < 3; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBeGreaterThan(0)
  })

  it('waits a minute once she opens the workshop, starting over while she uses it', () => {
    let campaign = step(ready, close, true, true)
    for (let i = 0; i < wait - 5; i += 1) campaign = step(campaign, close, true)
    campaign = step(campaign, close, true, true)
    for (let i = 0; i < wait - 5; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBe(0)
    for (let i = 0; i < 10; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBeGreaterThan(0)
  })

  it('waits while it charges her, once she has asked for a charge', () => {
    let low = requestCharge({ ...ready, batteryWh: 1 }, close)
    expect(low.chargeRequested).toBe(true)
    for (let i = 0; i < wait + 10; i += 1) low = step(low, close, true)
    expect(low.rover.distance).toBe(0)
    expect(low.besideIdle).toBe(0)
    // Not asked: Percy does not charge her, and drives on after its look.
    let unasked = { ...ready, batteryWh: 1 }
    for (let i = 0; i < look + 5; i += 1) unasked = step(unasked, close, true)
    expect(unasked.rover.distance).toBeGreaterThan(0)
  })

  it('drives on once she takes off, or lands farther away', () => {
    expect(step(ready, campaignTuning.armRadius - 0.5, false).rover.distance).toBeCloseTo(roverTuning.speed * rate, 9)
    expect(step(ready, campaignTuning.armRadius + 2, true).rover.distance).toBeCloseTo(roverTuning.speed * rate, 9)
  })
})

describe('charge times, in real minutes awake', () => {
  /** Real seconds to fill an empty pack at noon. */
  function fill(roverDistance: number, owned: string[] = []): number {
    const empty = { ...createCampaign(), absSeconds: at(12), batteryWh: 0, owned, chargeRequested: true }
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
