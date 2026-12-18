import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { roverStops } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign, type Campaign } from './campaign.ts'
import { roverRoute } from './rover.ts'
import { nothingToFly, realWait, sleepOffers } from './sleep.ts'
import { marsHourSeconds } from './time.ts'

const hr = marsHourSeconds(timeTuning)
const at = (hour: number) => hour * hr
const far = { roverDistance: 200 }
const beside = { roverDistance: campaignTuning.armRadius - 1 }

/** Nothing on the board to fly: every mission done or locked. */
function idle(campaign: Campaign): Campaign {
  return {
    ...campaign,
    missions: campaign.missions.map((state) =>
      state.status === 'available' || state.status === 'active' ? { ...state, status: 'complete' as const } : state,
    ),
  }
}

const goals = (campaign: Campaign, context: { roverDistance: number }) => sleepOffers(campaign, context).map((offer) => offer.goal)

describe('the sleep prompt', () => {
  it('stays away by day with a full pack and missions to fly', () => {
    const day = { ...createCampaign(), absSeconds: at(11) }
    expect(nothingToFly(day)).toBe(false)
    expect(goals(day, far)).toEqual([])
  })

  it('offers the morning in the evening and at night', () => {
    expect(goals({ ...createCampaign(), absSeconds: at(18.1) }, far)).toEqual(['sunrise'])
    expect(goals({ ...createCampaign(), absSeconds: at(23) }, far)).toEqual(['sunrise'])
  })

  it('offers a charge only when it would take a while awake', () => {
    const low = { ...createCampaign(), absSeconds: at(11), batteryWh: 2 }
    expect(goals(low, far)).toEqual(['charge'])
    // A last sliver fills in seconds: no prompt.
    const nearly = { ...createCampaign(), absSeconds: at(11), batteryWh: 9.9 }
    expect(goals(nearly, beside)).toEqual([])
  })

  it('offers a charge at night beside Percy, after the morning', () => {
    const night = { ...createCampaign(), absSeconds: at(23), batteryWh: 2 }
    // Only once she has asked Percy for a charge.
    expect(goals(night, beside)).toEqual(['sunrise'])
    expect(goals({ ...night, chargeRequested: true }, beside)).toEqual(['sunrise', 'charge'])
  })

  it('offers to wait for Percy only when there is nothing to fly, and not while it charges Ginny', () => {
    const d = roverRoute.stopDistances
    const driving = idle({ ...createCampaign(), absSeconds: at(10), rover: { distance: d[0] + 50, stop: 0 } })
    const offers = sleepOffers(driving, far)
    expect(offers.map((offer) => offer.goal)).toEqual(['parked'])
    expect(offers[0].action).toBe(`Sleep until Percy reaches ${roverStops[1].name}`)
    // Beside it with a full pack, Percy goes on after a minute; charging her, it stays.
    expect(goals(driving, beside)).toEqual(['parked'])
    expect(goals({ ...driving, batteryWh: 2, chargeRequested: true }, beside)).not.toContain('parked')
    // With a mission on the board, there is something to do instead.
    expect(goals({ ...driving, missions: createCampaign().missions }, far)).toEqual([])
  })

  it('says waits in real time', () => {
    expect(realWait(30 * timeTuning.clockRate)).toBe('under a minute')
    expect(realWait(240 * timeTuning.clockRate)).toBe('about 4 min')
  })
})
