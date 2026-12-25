import { beforeEach, describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign, planInstall, type Campaign } from '../game/campaign.ts'
import { shortestOffer, sleepOffers } from '../game/sleep.ts'
import { marsHourSeconds } from '../game/time.ts'
import { batteryFraction } from '../game/power.ts'
import { powerFor } from '../game/upgrades.ts'
import { sleepPlaySeconds, sleepProgress, sleepSlice, useCampaign } from './campaign.ts'

const hr = marsHourSeconds(timeTuning)
/** Landed on the ground, well away from Percy's pad. */
const away = 60

function start(live: Campaign) {
  useCampaign.setState({ live, sleep: null, spoolDown: false })
}

/** Frames until awake; returns the real seconds it took. */
function play(limit = 60): number {
  let t = 0
  for (; t < limit && useCampaign.getState().sleep; t += 1 / 60) useCampaign.getState().sleepTick(1 / 60, away, false)
  return t
}

describe('sleeping until charged on the ground', () => {
  beforeEach(() => start(createCampaign()))

  // From mid-afternoon a low pack cannot fill before sunset: the offer used to vanish, and Z did nothing.
  it.each([8, 11, 14, 15, 16, 17, 17.9])('Z has a charge to take at %s:00 with a low pack, and it fills the pack', (hour) => {
    const live = { ...createCampaign(), absSeconds: hour * hr, batteryWh: 2 }
    start(live)
    const offer = shortestOffer(sleepOffers(live, { roverDistance: away }))
    expect(offer?.goal).toBe('charge')
    if (hour >= 15) expect(offer?.note).toMatch(/^Not full before sunset · ready about \d\d:\d\d tomorrow$/)
    else expect(offer?.note).toBeUndefined()
    useCampaign.getState().startSleep(offer!.goal, away, false)
    expect(useCampaign.getState().sleep).not.toBeNull()
    play()
    const after = useCampaign.getState().live
    expect(useCampaign.getState().sleep).toBeNull()
    expect(batteryFraction(after.batteryWh, powerFor(after))).toBeGreaterThanOrEqual(campaignTuning.chargedFraction)
    // It wakes about when the offer said.
    expect(Math.abs(after.absSeconds - live.absSeconds - offer!.gameSeconds)).toBeLessThan(0.3 * hr)
  })
})

describe('the sleep fast-forward', () => {
  it('gathers speed, runs level, then slows, and covers the whole sleep', () => {
    const total = 10
    const speed = (t: number) => (sleepProgress(t + 0.01, total) - sleepProgress(t, total)) / 0.01
    expect(sleepProgress(0, total)).toBe(0)
    expect(sleepProgress(total, total)).toBe(1)
    expect(speed(0)).toBeLessThan(0.02 * speed(5))
    for (let t = 0; t < campaignTuning.sleepAnimEaseInSeconds - 0.1; t += 0.1) expect(speed(t + 0.1)).toBeGreaterThan(speed(t))
    expect(speed(3)).toBeCloseTo(speed(7), 6)
    expect(speed(9.9)).toBeLessThan(0.1 * speed(5))
    // No jump where the pieces meet.
    for (const t of [campaignTuning.sleepAnimEaseInSeconds, total - campaignTuning.sleepAnimEaseOutSeconds]) {
      expect(sleepProgress(t + 1e-6, total) - sleepProgress(t - 1e-6, total)).toBeLessThan(1e-6)
    }
  })

  it('plays a sleep in its usual time and lands on its end', () => {
    const live = { ...createCampaign(), absSeconds: 20 * hr }
    start(live)
    useCampaign.getState().startSleep('sunrise', away, false)
    const run = useCampaign.getState().sleep!
    // It starts from the clock as it runs awake.
    expect(sleepSlice(run, 1 / 60)).toBeLessThan(2 * (timeTuning.clockRate / 60))
    expect(Math.abs(play() - sleepPlaySeconds(run.seconds, run.goal))).toBeLessThan(0.1)
    expect(useCampaign.getState().live.absSeconds).toBeCloseTo(live.absSeconds + run.seconds, 0)
  })
})

describe('fitting an upgrade', () => {
  const rich = { ...createCampaign(), absSeconds: 11 * hr, insight: 9999, owned: ['scoop-1', 'backup-cell'], store: { 'basalt-sand': 2 }, missions: createCampaign().missions.map((state) => (state.id === 'basalt-sand' ? { ...state, status: 'complete' as const } : state)) }

  function buy() {
    start(rich)
    useCampaign.getState().buy('battery-pack')
    return useCampaign.getState().sleep
  }

  it('counts the fitting only from when the arm reaches her', () => {
    if (!buy()) throw new Error('battery-pack should be affordable')
    const { sleepTick, installArrived } = useCampaign.getState()
    for (let i = 0; i < 60 * 5; i += 1) sleepTick(1 / 60, 3, true)
    expect(useCampaign.getState().sleep?.elapsed).toBe(0)
    expect(useCampaign.getState().live.owned).not.toContain('battery-pack')
    installArrived()
    const took = play()
    expect(took).toBeCloseTo(campaignTuning.installSeconds, 0)
    expect(useCampaign.getState().live.owned).toContain('battery-pack')
  })

  it('never hangs when the arm does not report', () => {
    buy()
    expect(play()).toBeCloseTo(campaignTuning.installReachSeconds + campaignTuning.installSeconds, 0)
    expect(useCampaign.getState().live.owned).toContain('battery-pack')
  })
  it('sends software over the radio in about the same time, with Percy driving on', () => {
    // Percy is on its way to the first mission of the drive.
    const first = rich.missions.findIndex((state) => state.id === 'ventifacts')
    const missions = rich.missions.map((state, i) => ({ ...state, status: i < first ? ('complete' as const) : i === first ? ('available' as const) : state.status }))
    start({ ...rich, missions })
    const before = useCampaign.getState().live
    const run = planInstall(before, 'scanner-2')!
    expect(run).toMatchObject({ software: true })
    expect(run.reaching).toBeUndefined()
    useCampaign.setState({ sleep: run })
    const took = play()
    expect(Math.abs(took - campaignTuning.installSeconds)).toBeLessThan(8)
    const after = useCampaign.getState().live
    expect(after.owned).toContain('scanner-2')
    // The same time fitting a part by arm leaves it where it was.
    expect(after.rover.distance).toBeGreaterThan(before.rover.distance + 5)
    useCampaign.setState({ live: before, sleep: planInstall(before, 'battery-pack') })
    play()
    expect(useCampaign.getState().live.owned).toContain('battery-pack')
    expect(useCampaign.getState().live.rover.distance).toBe(before.rover.distance)
  })
})
