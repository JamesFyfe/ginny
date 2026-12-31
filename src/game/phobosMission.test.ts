import { describe, expect, it } from 'vitest'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { timeTuning } from '../config/time.ts'
import { saveFromCampaign } from '../state/save.ts'
import { filmFrom, filmTick } from '../test/work.ts'
import { campaignFromSave, createCampaign, equipContext, planSleep, sleepStep, stepCampaign, waitSeconds, type Campaign } from './campaign.ts'
import { expiresAt, judgeShot, missionById, missions } from './mission.ts'
import { crossingToFilm, wakingClockRate } from './phobosMission.ts'
import { easeRate, nextCrossing } from './phobosSun.ts'
import { roverRoute } from './rover.ts'
import { sleepOffers } from './sleep.ts'
import { clockAt, formatLocalTime } from './time.ts'

const def = missionById(missions, 'phobos-crosses-the-sun')!
const shot = def.shots[0]
const crossing = nextCrossing(0)!
const { lead, minLead, wakeLead } = phobosSunTuning

/** At the hot springs between missions, `before` game seconds ahead of the first crossing. */
function springs(before: number, stop = 8): Campaign {
  const fresh = createCampaign()
  const chain = missions.filter((item) => !item.urgent)
  const next = chain.find((item) => item.stop === stop)!
  return {
    ...fresh,
    absSeconds: crossing.start - before,
    rover: { stop, distance: roverRoute.stopDistances[stop] },
    missions: fresh.missions.map((state) => {
      const item = missionById(missions, state.id)!
      if (item.urgent) return { ...state, status: item.id === def.id ? 'locked' : 'expired', availableAt: null }
      if (item.id === next.id) return { ...state, status: 'available', availableAt: 0 }
      return { ...state, status: chain.indexOf(item) < chain.indexOf(next) ? 'complete' : 'locked', availableAt: null }
    }),
  }
}

const parked = { dt: 0.1, drawWatts: 0, roverDistance: 100, grounded: true, rotorSpeed: 0 }
const state = (campaign: Campaign) => campaign.missions.find((item) => item.id === def.id)!
const open = (campaign: Campaign) => state(campaign).status === 'available'

describe('the crossing on the board', () => {
  it('opens some minutes before a crossing and says when it is', () => {
    expect(open(stepCampaign(springs(lead + 600), parked))).toBe(false)
    const opened = stepCampaign(springs(lead - 600), parked)
    expect(open(opened)).toBe(true)
    const at = formatLocalTime(clockAt(crossing.on.start, timeTuning))
    expect(opened.messages.find((item) => item.id === 'find-phobos-sun')?.text).toContain(`cross the sun at ${at}`)
    expect(crossingToFilm(opened)?.middle).toBe(crossing.middle)
    // Too late to get ready: the next one will do.
    expect(open(stepCampaign(springs(minLead - 100), parked))).toBe(false)
  })

  it('waits for the hot springs, a landing, the end of the mission in hand and clear air', () => {
    expect(open(stepCampaign(springs(lead - 600, 7), parked))).toBe(false)
    expect(open(stepCampaign(springs(lead - 600), { ...parked, grounded: false, airborne: true }))).toBe(false)
    const busy = springs(lead - 600)
    busy.missions = busy.missions.map((item) => (item.status === 'available' ? { ...item, status: 'active' } : item))
    const still = stepCampaign(busy, parked)
    expect(open(still)).toBe(false)
    expect(still.finds).not.toContain('phobos-sun')
    const last = springs(lead - 600, 10)
    last.missions = last.missions.map((item) => (item.id === 'the-source' ? { ...item, status: 'available' } : { ...item, status: item.status === 'available' ? 'complete' : item.status }))
    expect(open(stepCampaign(last, parked))).toBe(false)
    const stormy = springs(lead - 600)
    stormy.storms = { count: 1, wait: null, at: stormy.absSeconds, fromDeg: 90 }
    expect(open(stepCampaign(stormy, parked))).toBe(false)
  })

  it('goes just after the crossing, and comes back for a later one', () => {
    const opened = stepCampaign(springs(lead - 600), parked)
    expect(expiresAt(def, state(opened), timeTuning.solSeconds)).toBeCloseTo(crossing.end, 0)
    const missed = waitSeconds(opened, crossing.end - opened.absSeconds + 60, 100)
    expect(state(missed).status).toBe('locked')
    expect(missed.finds).not.toContain('phobos-sun')
    const second = nextCrossing(crossing.end)!
    const again = waitSeconds(missed, second.start - lead + 600 - missed.absSeconds, 100)
    expect(open(again)).toBe(true)
    expect(crossingToFilm(again)?.middle).toBe(second.middle)
    // Both announcements are in the log, the new one unread.
    expect(again.messages.filter((item) => item.id.startsWith('find-phobos-sun'))).toHaveLength(2)
    expect(again.messages.find((item) => item.id === 'find-phobos-sun')?.read).toBe(false)
  })

  it('is the same crossing after a save and a load', () => {
    const opened = stepCampaign(springs(lead - 600), parked)
    const loaded = campaignFromSave(saveFromCampaign(opened))
    expect(open(loaded)).toBe(true)
    expect(crossingToFilm(loaded)?.middle).toBe(crossing.middle)
  })

  it('loads a save from before there was one', () => {
    const old = springs(lead + 600)
    const loaded = campaignFromSave(saveFromCampaign({ ...old, missions: old.missions.filter((item) => item.id !== def.id) }))
    expect(state(loaded).status).toBe('locked')
  })
})

describe('sleeping before the crossing', () => {
  const opened = stepCampaign(springs(lead - 600), parked)
  const wake = crossing.start - wakeLead

  it('offers a sleep that ends about 20 real seconds before it', () => {
    const offer = sleepOffers(opened, { roverDistance: 100 }).find((item) => item.goal === 'crossing')!
    expect(offer.note).toMatch(/Phobos crosses the sun at \d\d:\d\d/)
    const run = planSleep(opened, 'crossing', 100)!
    const slept = sleepStep(opened, run, run.seconds, 100)
    expect(slept.done).toBe(true)
    expect(slept.campaign.absSeconds).toBeCloseTo(wake, -1)
    expect(sleepOffers(slept.campaign, { roverDistance: 100, anytime: true })).toEqual([])
  })

  it('ends any other sleep there too, in one step or in many', () => {
    const run = { ...planSleep(opened, 'sunrise', 100)! }
    const long = sleepStep(opened, run, run.seconds, 100)
    expect(long.done).toBe(true)
    expect(long.campaign.absSeconds).toBeCloseTo(wake, -1)
    let step = { campaign: opened, run, done: false }
    for (let i = 0; i < 2000 && !step.done; i += 1) step = sleepStep(step.campaign, step.run, 47, 100)
    expect(step.campaign.absSeconds).toBeCloseTo(wake, -1)
  })

  it('wakes when the mission opens, even in one long step', () => {
    const before = springs(lead + 20_000)
    const run = planSleep(before, 'sunrise', 100)!
    const slept = sleepStep(before, { ...run, seconds: 80_000 }, 80_000, 100)
    expect(slept.done).toBe(true)
    expect(open(slept.campaign)).toBe(true)
    expect(crossing.start - slept.campaign.absSeconds).toBeCloseTo(lead, -2)
  })
})

describe('filming it', () => {
  /** Awake from the wake-up on, camera on the sun, recording once `from` says so. Returns the real seconds left on the disc. */
  function play(record: (campaign: Campaign) => boolean, look = (campaign: Campaign) => filmFrom(campaign, shot)) {
    let campaign = waitSeconds(stepCampaign(springs(lead - 600), parked), 0, 100)
    campaign = waitSeconds(campaign, crossing.start - wakeLead - campaign.absSeconds, 100)
    let rate: number = timeTuning.clockRate
    let spare = 0
    let waited = 0
    const dt = 1 / 30
    while (campaign.absSeconds < crossing.end + 60) {
      rate = easeRate(rate, wakingClockRate(campaign), dt)
      campaign = filmTick(campaign, look(campaign), dt, record(campaign), rate)
      if (campaign.absSeconds < crossing.on.start) waited += dt
      if (state(campaign).status !== 'available' && campaign.absSeconds < crossing.on.end) spare += dt
    }
    return { campaign, spare, waited }
  }

  it('leaves time to get ready, and seconds to spare after the clip', () => {
    // Recording from two real seconds after Phobos is on the disc: a late start still makes it.
    const { campaign, spare, waited } = play((now) => now.absSeconds > crossing.on.start + 2 * phobosSunTuning.slowRate)
    expect(['captured', 'complete']).toContain(state(campaign).status)
    expect(campaign.files.length + campaign.outbound.length > 0 || state(campaign).status === 'complete').toBe(true)
    expect(waited).toBeGreaterThan(18)
    expect(spare).toBeGreaterThan(3)
  })

  it('does not count the sun alone', () => {
    const { campaign } = play((now) => now.absSeconds < crossing.on.start)
    expect(state(campaign).status).toBe('locked')
  })

  it('says what is missing, in the order to fix it', () => {
    const opened = stepCampaign(springs(lead - 600), parked)
    const ctx = filmFrom(opened, shot)
    const judge = (campaign: Campaign, from = ctx) => judgeShot(shot, equipContext(campaign, from))
    expect(judge(opened)).toMatchObject({ reason: 'wait', message: 'Wait for Phobos.' })
    expect(judge(opened, { ...ctx, view: { ...ctx.view!, dy: -1, dx: 0, dz: 0 } })).toMatchObject({ message: 'Point the camera at the sun.' })
    expect(judge(opened, { ...ctx, grounded: false, airborne: true })).toMatchObject({ reason: 'land' })
    // In the dark of the lava tube.
    expect(judge(opened, { ...ctx, view: { ...ctx.view!, x: 3075, y: -500, z: -1175 } })).toMatchObject({ reason: 'hidden', message: expect.stringMatching(/^Hidden by terrain/) })
    const now = { ...opened, absSeconds: crossing.middle }
    expect(judge(now, filmFrom(now, shot))).toEqual({ ok: true })
    // From Percy's pad it counts as well.
    expect(judge(now, { ...filmFrom(now, shot), onPad: true })).toEqual({ ok: true })
  })
})
