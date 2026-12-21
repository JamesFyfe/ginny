/**
 * The fast clock (timeTuning.clockRate): Ginny flies in real seconds while the
 * world runs faster, and charging takes a few real minutes. Percy drives on with
 * her on its pad; with the old switches on it waits for her beside it instead.
 */
import { describe, expect, it } from 'vitest'
import { withPercyVisits } from '../test/campaigns.ts'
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

describe('Percy drives on with Ginny on its pad', () => {
  const ready = { ...padDone(createCampaign()), absSeconds: at(10) }

  it('keeps driving while it charges her on the pad, and while she sits beside it', () => {
    const onPad = { dt: 1, drawWatts: 0, roverDistance: 2, grounded: true, onPad: true, rotorSpeed: 0 }
    let low = { ...ready, batteryWh: 1 }
    for (let i = 0; i < 10; i += 1) low = stepCampaign(low, onPad)
    expect(low.rover.distance).toBeGreaterThan(0)
    expect(low.batteryWh).toBeGreaterThan(1)
    let beside = ready
    for (let i = 0; i < 3; i += 1) beside = stepCampaign(beside, { ...onPad, onPad: false, roverDistance: 3 })
    expect(beside.rover.distance).toBeGreaterThan(0)
  })

  it('will not charge her on the ground beside it', () => {
    const tick = { dt: 1, drawWatts: 0, roverDistance: 3, grounded: true, rotorSpeed: 0 }
    let onPad = { ...ready, batteryWh: 1 }
    let beside = { ...ready, batteryWh: 1 }
    for (let i = 0; i < 10; i += 1) {
      onPad = stepCampaign(onPad, { ...tick, onPad: true, roverDistance: 2 })
      beside = stepCampaign(beside, { ...tick, onPad: false })
    }
    expect(beside.chargeLink ?? 0).toBe(0)
    expect(onPad.batteryWh).toBeGreaterThan(beside.batteryWh + 0.05)
  })
})

describe('Percy waits for Ginny beside it (roverVisitTuning switches, off by default)', () => {
  withPercyVisits()
  const ready = { ...padDone(createCampaign()), absSeconds: at(10) }
  const step = (campaign: Campaign, roverDistance: number, grounded: boolean, usingPercy = false) =>
    stepCampaign(campaign, {
      dt: 1,
      drawWatts: 0,
      roverDistance,
      grounded,
      // Within arm's reach counts as on the pad (roverPadTuning.useFromPad off).
      onPad: grounded && roverDistance <= campaignTuning.armRadius,
      airborne: !grounded,
      rotorSpeed: grounded ? 0 : 1,
      usingPercy,
      callPercy: usingPercy,
    })
  const close = campaignTuning.armRadius - 0.5
  const wait = campaignTuning.besideWaitSeconds
  const look = wait

  it('stops and watches her a few seconds after she lands near it, then drives on', () => {
    let campaign = ready
    for (let i = 0; i < look - 1; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBe(0)
    for (let i = 0; i < 3; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBeGreaterThan(0)
  })

  it('waits as long again once she opens the workshop, starting over while she uses it', () => {
    let campaign = step(ready, close, true, true)
    for (let i = 0; i < wait - 5; i += 1) campaign = step(campaign, close, true)
    campaign = step(campaign, close, true, true)
    for (let i = 0; i < wait - 5; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBe(0)
    for (let i = 0; i < 10; i += 1) campaign = step(campaign, close, true)
    expect(campaign.rover.distance).toBeGreaterThan(0)
  })

  it('waits while it charges her on the pad', () => {
    let low = { ...ready, batteryWh: 1 }
    for (let i = 0; i < wait + 10; i += 1) low = step(low, close, true)
    expect(low.rover.distance).toBe(0)
    expect(low.besideIdle).toBe(0)
    expect(low.batteryWh).toBeGreaterThan(1)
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
    // Close in means on Percy's pad.
    return chargeEtaSeconds(empty, { roverDistance, onPad: roverDistance < 5 })! / rate
  }

  it("about a minute or two on Percy's pad at first", () => {
    const seconds = fill(3)
    expect(seconds).toBeGreaterThan(45)
    expect(seconds).toBeLessThan(120)
  })

  it('quicker with the charge links and Solar', () => {
    expect(fill(3, ['charge-lead'])).toBeLessThan(fill(3))
    expect(fill(3, ['charge-lead', 'charge-converter', 'solar-wide', 'solar-grade'])).toBeLessThan(fill(3, ['charge-lead']))
  })

  it('a few minutes on the panel alone', () => {
    const seconds = fill(200)
    expect(seconds).toBeGreaterThan(150)
    expect(seconds).toBeLessThan(330)
    expect(powerTuning.capacityWh).toBe(10)
  })
})
