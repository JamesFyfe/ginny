import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { meteoriteTuning } from '../config/meteorite.ts'
import { timeTuning } from '../config/time.ts'
import { campaignFromSave, createCampaign, planSleep, sleepStep, stepCampaign, callMeteorite, type Campaign } from './campaign.ts'
import { discardMaterial } from './lab.ts'
import { impactSite, meteoriteDue, meteoriteFalling, pieceOut, pieceSite, sinceImpact, thumpDelay, waitForDark } from './meteorite.ts'
import { missions } from './mission.ts'
import { roverRoute } from './rover.ts'
import { shortestOffer, sleepOffers } from './sleep.ts'
import { saveFromCampaign } from '../state/save.ts'

const sol = timeTuning.solSeconds
const rate = timeTuning.clockRate
const noon = 200.5 * sol
const midnight = 201 * sol

/** Percy at the foot of the volcano with everything up to `last` done. */
function foothills(last = 'practice-slope', absSeconds = noon): Campaign {
  const start = createCampaign()
  const until = missions.findIndex((def) => def.id === last)
  const stop = 10
  return {
    ...start,
    absSeconds,
    owned: ['scoop-1', 'light-1'],
    batteryWh: 10,
    rover: { ...start.rover, stop, distance: roverRoute.stopDistances[stop] },
    finds: missions.slice(0, until + 1).flatMap((def) => def.finds),
    missions: start.missions.map((state, i) => (i <= until ? { ...state, status: 'complete' as const, availableAt: 1 } : { ...state, status: 'locked' as const, taken: [], availableAt: null })),
    landed: true,
  }
}

const parked = { dt: 0.1, drawWatts: 0, roverDistance: 30, grounded: true, airborne: false, rotorSpeed: 0, agl: 0 }
const statusOf = (campaign: Campaign, id: string) => campaign.missions.find((state) => state.id === id)?.status

function watch(campaign: Campaign, seconds: number): Campaign {
  for (let t = 0; t < seconds; t += parked.dt) campaign = stepCampaign(campaign, parked)
  return campaign
}

describe('the meteorite', () => {
  it('falls on a dark night with Ginny parked between missions', () => {
    expect(meteoriteDue(foothills('practice-slope', midnight))).toBe(true)
    expect(meteoriteDue(foothills('practice-slope', noon))).toBe(false)
    expect(meteoriteDue({ ...foothills('practice-slope', midnight), landed: false })).toBe(false)
    expect(meteoriteDue(foothills('practice-slope', midnight), impactSite)).toBe(false)
    const early = foothills('practice-slope', midnight)
    expect(meteoriteDue({ ...early, rover: { ...early.rover, stop: 9 } })).toBe(false)
    const busy = foothills('through-the-lava', midnight)
    expect(meteoriteDue({ ...busy, missions: busy.missions.map((state) => (state.id === 'practice-slope' ? { ...state, status: 'active' as const } : state)) })).toBe(false)
  })

  it('is seen, then heard, then opens its mission and the climb', () => {
    let campaign = stepCampaign(foothills('practice-slope', midnight), parked)
    expect(meteoriteFalling(campaign)).toBe(true)
    expect(sinceImpact(campaign)).toBeCloseTo(-meteoriteTuning.lead, 0)
    // The next chain mission holds until it is down.
    expect(statusOf(campaign, 'the-climb')).toBe('locked')
    campaign = watch(campaign, meteoriteTuning.lead - meteoriteTuning.burn + 0.5)
    expect(campaign.notice).toMatch(/^Fireball/)
    expect(statusOf(campaign, 'a-new-crater')).toBe('locked')
    campaign = watch(campaign, meteoriteTuning.burn + meteoriteTuning.missionAfter)
    expect(statusOf(campaign, 'a-new-crater')).toBe('available')
    expect(statusOf(campaign, 'the-climb')).toBe('available')
    expect(campaign.messages.map((item) => item.id)).toContain('find-meteorite')
    // Once a game, and it never goes away.
    expect(callMeteorite(campaign)).toBe(campaign)
    expect(statusOf(watch({ ...campaign, absSeconds: campaign.absSeconds + 30 * sol }, 1), 'a-new-crater')).toBe('available')
  })

  it('offers a sleep until dark when nothing else is left, and wakes her in time to see it', () => {
    const day = foothills()
    expect(waitForDark(day)).toBeGreaterThan(0)
    expect(shortestOffer(sleepOffers(day, { roverDistance: 30 }))?.goal).toBe('dark')
    const run = planSleep(day, 'dark', 30)!
    let next = { campaign: day, run, done: false }
    for (let i = 0; i < 2000 && !next.done; i += 1) next = sleepStep(next.campaign, next.run, 60, 30)
    expect(meteoriteFalling(next.campaign)).toBe(true)
    expect(sinceImpact(next.campaign)!).toBeLessThan(-meteoriteTuning.burn)
    expect(next.run.elapsed).toBeLessThanOrEqual(run.seconds)
    expect(sleepOffers(next.campaign, { roverDistance: 30, anytime: true })).toEqual([])
    expect(run.seconds - waitForDark(day)!).toBe(campaignTuning.afterDarkSeconds)
  })

  it('wakes her from a sleep for something else', () => {
    const evening = foothills('through-the-lava', noon)
    const run = planSleep(evening, 'sunrise', 30)!
    let next = { campaign: evening, run, done: false }
    for (let i = 0; i < 5000 && !next.done; i += 1) next = sleepStep(next.campaign, next.run, 60, 30)
    expect(meteoriteFalling(next.campaign)).toBe(true)
    expect(next.run.elapsed).toBeLessThan(run.seconds)
  })

  it('is kept in a save, on its way and down', () => {
    const falling = stepCampaign(foothills('practice-slope', midnight), parked)
    const saved = JSON.parse(JSON.stringify(saveFromCampaign(falling)))
    expect(campaignFromSave(saved).meteorite).toEqual(falling.meteorite)
  })

  it('leaves one piece, which cannot be thrown away', () => {
    const def = missions.find((mission) => mission.id === 'a-new-crater')!
    const down = foothills('practice-slope', midnight)
    expect(pieceOut(down)).toBe(true)
    const picked = { ...down, missions: down.missions.map((state) => (state.id === def.id ? { ...state, status: 'active' as const, taken: [1] } : state)) }
    expect(pieceOut(picked)).toBe(false)
    const stocked = { ...down, store: { pallasite: 1, clay: 1 } }
    expect(discardMaterial(stocked, 'pallasite')).toBe(stocked)
    expect(discardMaterial(stocked, 'clay').store).toEqual({ pallasite: 1 })
    expect(def.shots[1].site).toBe(pieceSite.id)
  })

  it('is heard later from further off', () => {
    expect(thumpDelay(480)).toBeCloseTo(2)
    expect(thumpDelay(1e5)).toBe(meteoriteTuning.latest)
    expect(rate).toBeGreaterThan(1)
  })
})
