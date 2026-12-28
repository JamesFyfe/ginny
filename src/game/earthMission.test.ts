import { describe, expect, it } from 'vitest'
import { earthPhotoTuning } from '../config/earthPhoto.ts'
import { timeTuning } from '../config/time.ts'
import { saveFromCampaign } from '../state/save.ts'
import { earthFrom } from '../test/work.ts'
import { campaignFromSave, createCampaign, equipContext, planSleep, sleepStep, stepCampaign, takePhoto, waitSeconds, type Campaign } from './campaign.ts'
import { earthToShoot } from './earthMission.ts'
import { nextEarthEvening } from './earthSky.ts'
import { expiresAt, judgeShot, missionById, missions } from './mission.ts'
import { jumpToMission } from './missionJump.ts'
import { roverRoute } from './rover.ts'
import { sleepOffers } from './sleep.ts'
import { clockAt } from './time.ts'

const def = missionById(missions, 'earth-photo')!
const shot = def.shots[0]
const { solSeconds } = timeTuning
const evening = nextEarthEvening(3 * solSeconds)!
const opens = evening.start - earthPhotoTuning.lead
const parked = { dt: 0.1, drawWatts: 0, roverDistance: 100, grounded: true, rotorSpeed: 0 }

/** Between missions at Percy's stop 3, with every chain mission before `next` done. */
function campaignAt(absSeconds: number, next = 'wall-strata'): Campaign {
  const fresh = createCampaign()
  const chain = missions.filter((item) => !item.urgent).map((item) => item.id)
  const stop = 3
  return {
    ...fresh,
    absSeconds,
    rover: { stop, distance: roverRoute.stopDistances[stop] },
    missions: fresh.missions.map((state) => {
      if (state.id === def.id) return state
      const at = chain.indexOf(state.id)
      if (at < 0) return { ...state, status: 'expired' }
      const status = state.id === next ? 'available' : at < chain.indexOf(next) ? 'complete' : 'locked'
      return { ...state, status, availableAt: status === 'available' ? 0 : null }
    }),
  }
}

const state = (campaign: Campaign) => campaign.missions.find((item) => item.id === def.id)!
const open = (campaign: Campaign) => state(campaign).status === 'available'
const hour = (absSeconds: number) => clockAt(absSeconds, timeTuning).hour
const opened = stepCampaign(campaignAt(opens + 60), parked)

describe('Earth in the evening sky', () => {
  it('is out at dusk every evening of the story, for a few real minutes', () => {
    for (let sol = 0; sol < 60; sol += 1) {
      const { start, end } = nextEarthEvening(sol * solSeconds)!
      expect(hour(start)).toBeGreaterThan(18.3)
      expect(hour(start)).toBeLessThan(18.9)
      expect((end - start) / timeTuning.clockRate).toBeGreaterThan(120)
    }
  })
})

describe('the mission on the board', () => {
  it('opens late in the day, and says when Earth is out', () => {
    expect(hour(opens)).toBeGreaterThan(16.5)
    expect(open(stepCampaign(campaignAt(opens - 600), parked))).toBe(false)
    expect(open(opened)).toBe(true)
    expect(opened.messages.find((item) => item.id === 'find-earth-photo')?.text).toMatch(/from 18:\d\d\.$/)
    // Hardly any of the evening left: tomorrow will do.
    expect(open(stepCampaign(campaignAt(evening.end - 600), parked))).toBe(false)
  })

  it('waits for the butte, a landing and clear air, but not for the mission in hand', () => {
    expect(open(stepCampaign(campaignAt(opens + 60, 'butte-lookout'), parked))).toBe(false)
    const flying = stepCampaign(campaignAt(opens + 60), { ...parked, grounded: false, airborne: true, rotorSpeed: 1 })
    expect(open(flying)).toBe(false)
    expect(flying.finds).not.toContain('earth-photo')
    expect(open(stepCampaign(flying, parked))).toBe(true)
    const stormy = { ...campaignAt(opens + 60), storms: { count: 1, wait: null, at: opens, fromDeg: 90 } }
    expect(open(stepCampaign(stormy, parked))).toBe(false)
    const busy = campaignAt(opens + 60)
    busy.missions = busy.missions.map((item) => (item.status === 'available' ? { ...item, status: 'active' } : item))
    expect(open(stepCampaign(busy, parked))).toBe(true)
  })

  it('goes when Earth sets, and comes back late the next day', () => {
    expect(expiresAt(def, state(opened), solSeconds)).toBe(evening.end)
    const missed = waitSeconds(opened, evening.end - opened.absSeconds + 60, 100)
    expect(state(missed).status).toBe('locked')
    const later = waitSeconds(missed, solSeconds - (evening.end - opens), 100)
    expect(open(later)).toBe(true)
    expect(earthToShoot(later)!.start).toBeGreaterThan(evening.end)
  })

  it('is for the same evening after a save and a load', () => {
    const loaded = campaignFromSave(saveFromCampaign(opened))
    expect(earthToShoot(loaded)).toEqual(evening)
  })

  it('opens late in the day from the sandbox list too', () => {
    const jumped = jumpToMission(createCampaign(), def.id)
    expect(open(jumped)).toBe(true)
    expect(hour(jumped.absSeconds)).toBeGreaterThan(16.5)
    expect(hour(jumped.absSeconds)).toBeLessThan(17.5)
  })
})

describe('sleeping until Earth is up', () => {
  it('is the one sleep on offer, and ends as Earth comes out', () => {
    const low = { ...opened, batteryWh: 3 }
    expect(sleepOffers(low, { roverDistance: 100 }).map((item) => item.action)).toEqual(['Sleep until Earth is up'])
    const run = planSleep(low, 'earth', 100)!
    const slept = sleepStep(low, run, run.seconds, 100)
    expect(slept.done).toBe(true)
    expect(slept.campaign.absSeconds).toBeCloseTo(evening.start, 0)
    // Nothing to sleep through the view with, until the picture is in.
    expect(sleepOffers(slept.campaign, { roverDistance: 100, anytime: true })).toEqual([])
    const taken = takePhoto(slept.campaign, earthFrom(slept.campaign))
    expect(sleepOffers(taken, { roverDistance: 100 }).map((item) => item.goal)).toContain('sunrise')
  })

  it('wakes from a longer sleep when the mission opens, even in one long step', () => {
    const before = campaignAt(opens - 20_000)
    const run = { ...planSleep(before, 'sunrise', 100)!, seconds: 60_000 }
    const slept = sleepStep(before, run, 60_000, 100)
    expect(slept.done).toBe(true)
    expect(open(slept.campaign)).toBe(true)
    expect(slept.campaign.absSeconds).toBeCloseTo(opens, -1)
  })
})

describe('taking the picture', () => {
  const dusk = waitSeconds(opened, evening.start + 60 - opened.absSeconds, 100)
  const judge = (campaign: Campaign, from = earthFrom(campaign)) => judgeShot(shot, equipContext(campaign, from))

  it('says what is missing', () => {
    expect(judge(opened)).toMatchObject({ reason: 'wait' })
    const ctx = earthFrom(dusk)
    expect(judge(dusk, { ...ctx, grounded: false, airborne: true })).toMatchObject({ reason: 'land' })
    expect(judge(dusk, { ...ctx, view: { ...ctx.view!, dx: 1, dy: 0, dz: 0 } })).toMatchObject({ reason: 'not-in-frame' })
    // In the lava tube.
    expect(judge(dusk, { ...ctx, view: { ...ctx.view!, x: 3075, y: -500, z: -1175 } })).toMatchObject({ reason: 'hidden' })
  })

  it('counts from the ground or the pad, and completes once it is sent', () => {
    expect(judge(dusk)).toEqual({ ok: true })
    expect(judge(dusk, { ...earthFrom(dusk), onPad: true })).toEqual({ ok: true })
    const sent = waitSeconds(takePhoto(dusk, earthFrom(dusk)), 3600, 20)
    expect(state(sent).status).toBe('complete')
    // It does not come back.
    expect(state(waitSeconds(sent, solSeconds, 20)).status).toBe('complete')
  })
})
