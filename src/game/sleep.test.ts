import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { roverTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign, planSleep, sleepStep, sunriseWakeSeconds, type Campaign } from './campaign.ts'
import { batteryFraction } from './power.ts'
import { roverRoute } from './rover.ts'
import { nothingToFly, realWait, shortestOffer, sleepOffers } from './sleep.ts'
import { clockAt, marsHourSeconds, sunAt } from './time.ts'
import { powerFor } from './upgrades.ts'

const hr = marsHourSeconds(timeTuning)
const at = (hour: number) => hour * hr
const far = { roverDistance: 200 }
const beside = { roverDistance: campaignTuning.armRadius - 1 }
/** On Percy's deck pad. */
const onPad = { roverDistance: 2, onPad: true }

/** Nothing on the board to fly: every mission done or locked. */
function idle(campaign: Campaign): Campaign {
  return {
    ...campaign,
    missions: campaign.missions.map((state) =>
      state.status === 'available' || state.status === 'active' ? { ...state, status: 'complete' as const } : state,
    ),
  }
}

const goals = (campaign: Campaign, context: { roverDistance: number; onPad?: boolean }) => sleepOffers(campaign, context).map((offer) => offer.goal)

describe('the sleep prompt', () => {
  it('in the sandbox offers a sleep at any hour', () => {
    const day = { ...createCampaign(), absSeconds: at(11) }
    expect(goals(day, far)).toEqual([])
    const offers = sleepOffers(day, { ...far, anytime: true })
    expect(offers.map((offer) => offer.goal)).toContain('sunrise')
    expect(offers.find((offer) => offer.goal === 'sunrise')?.reason).toBe('')
  })

  it('shows only the shortest sleep', () => {
    const offer = (goal: 'sunrise' | 'charge', gameSeconds: number) => ({ goal, reason: '', action: goal, gameSeconds })
    expect(shortestOffer([offer('sunrise', 900), offer('charge', 300)])?.goal).toBe('charge')
    expect(shortestOffer([])).toBeNull()
  })

  it('stays away by day with a full pack and missions to fly', () => {
    const day = { ...createCampaign(), absSeconds: at(11) }
    expect(nothingToFly(day)).toBe(false)
    expect(goals(day, far)).toEqual([])
  })

  it('offers the morning just after Percy stops for the day, before sunset, and at night', () => {
    const close = roverTuning.driveEndHour
    const offered = close + campaignTuning.eveningDelayHours
    // Never while Percy may still be driving, and within a few real seconds of it stopping.
    expect(offered).toBeGreaterThan(close)
    expect(((offered - close) * hr) / timeTuning.clockRate).toBeLessThan(10)
    for (const hour of [close - 0.5, close - 0.01, offered - 0.01]) {
      expect(goals({ ...createCampaign(), absSeconds: at(hour) }, far)).toEqual([])
    }
    const evening = { ...createCampaign(), absSeconds: at(offered + 0.01) }
    expect(goals(evening, far)).toEqual(['sunrise'])
    expect(sleepOffers(evening, far)[0].reason).toBe('Evening · Percy has stopped driving for the day')
    expect(sunAt(evening.absSeconds, timeTuning).elevation).toBeGreaterThan(0)
    expect(goals({ ...createCampaign(), absSeconds: at(23) }, far)).toEqual(['sunrise'])
  })

  it.each([18.1, 23, 24 + 3])('sleeping from %s:00 wakes just before Percy starts driving, with the sun up', (from) => {
    const wake = at(from) + sunriseWakeSeconds(at(from))
    const wakeHour = clockAt(wake, timeTuning).hour
    expect(clockAt(wake, timeTuning).sol).toBe(2)
    expect(sunAt(wake, timeTuning).elevation).toBeGreaterThan(0)
    expect(wakeHour).toBeLessThan(roverTuning.driveStartHour)
    // A few real seconds later Percy rolls.
    expect(((roverTuning.driveStartHour - wakeHour) * hr) / timeTuning.clockRate).toBeLessThan(10)
  })

  it('offers a charge only when it would take a while awake', () => {
    const low = { ...createCampaign(), absSeconds: at(11), batteryWh: 2 }
    expect(goals(low, far)).toEqual(['charge'])
    // A last sliver fills in seconds: no prompt.
    const nearly = { ...createCampaign(), absSeconds: at(11), batteryWh: 9.9 }
    expect(goals(nearly, beside)).toEqual([])
  })

  it("offers a charge at night on Percy's pad, after the morning", () => {
    const night = { ...createCampaign(), absSeconds: at(23), batteryWh: 2 }
    expect(goals(night, onPad)).toEqual(['sunrise', 'charge'])
    // On the ground beside it Percy cannot reach her.
    expect(goals(night, beside)).toEqual(['sunrise'])
  })

  it('offers to wait for Percy only when there is nothing to fly, even while it charges her on its pad', () => {
    const d = roverRoute.stopDistances
    const padClear = ['test-flight', 'five-metre-hop', 'first-hop', 'land-on-pad', 'ventifacts', 'backup-cell', 'basalt-sand']
    const driving = idle({
      ...createCampaign(),
      absSeconds: at(10),
      rover: { distance: d[0] + 50, stop: 0 },
      missions: createCampaign().missions.map((state) =>
        padClear.includes(state.id) ? { ...state, status: 'complete' as const } : state,
      ),
    })
    const offers = sleepOffers(driving, far)
    expect(offers.map((offer) => offer.goal)).toEqual(['parked'])
    expect(offers[0].action).toBe('Sleep until Percy reaches the flats')
    // Percy drives on with her aboard, charging or not.
    expect(goals(driving, beside)).toEqual(['parked'])
    expect(goals({ ...driving, batteryWh: 2 }, onPad)).toContain('parked')
    // With a mission on the board, there is something to do instead.
    expect(goals({ ...driving, missions: createCampaign().missions }, far)).toEqual([])
  })

  it.each([['percy-stair', 6]] as const)('can ride to the photo site for %s', (id, stop) => {
    const fresh = createCampaign()
    const index = fresh.missions.findIndex((state) => state.id === id)
    const campaign: Campaign = {
      ...fresh,
      absSeconds: at(7),
      rover: { stop, distance: roverRoute.stopDistances[stop] },
      missions: fresh.missions.map((state, i) => ({
        ...state, status: i < index ? 'complete' : i === index ? 'available' : 'locked',
      })),
    }
    const offer = sleepOffers(campaign, onPad).find((entry) => entry.goal === 'parked')
    expect(offer?.action).toMatch(/Sleep until Percy reaches/)
    const run = planSleep(campaign, 'parked', onPad.roverDistance, true)!
    const wake = sleepStep(campaign, run, run.seconds, onPad.roverDistance, undefined, true)
    expect(wake.done).toBe(true)
    expect(wake.campaign.rover.distance).toBeGreaterThan(campaign.rover.distance)
    expect(wake.campaign.rover.stop).toBe(stop)
    expect(goals(wake.campaign, onPad)).not.toContain('parked')
    // Percy waits there for the camera, below the loose rock it gets stuck in.
    if (id === 'percy-stair') expect(wake.campaign.rover.stuck).toBeUndefined()
  })

  it('says waits in real time', () => {
    expect(realWait(30 * timeTuning.clockRate)).toBe('under a minute')
    expect(realWait(240 * timeTuning.clockRate)).toBe('about 4 min')
  })

  it.each([11, 17.9, 23])('gets her flying again from an empty pack at %s:00, far from Percy, under the thickest dust', (hour) => {
    let campaign: Campaign = { ...createCampaign(), absSeconds: at(hour), batteryWh: 0, panelDust: 1 }
    // Whatever it offers, taking it a few times over fills the pack: never nothing to do.
    for (let round = 0; round < 6 && batteryFraction(campaign.batteryWh, powerFor(campaign)) < 0.9; round += 1) {
      const offer = sleepOffers(campaign, far)[0]
      expect(offer, `round ${round}`).toBeDefined()
      const run = planSleep(campaign, offer.goal, far.roverDistance)!
      campaign = sleepStep(campaign, run, run.seconds, far.roverDistance).campaign
    }
    expect(batteryFraction(campaign.batteryWh, powerFor(campaign))).toBeGreaterThanOrEqual(0.9)
  })
})
