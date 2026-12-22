import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { gripperTuning } from '../config/rover.ts'
import { collecting, createCampaign, planInstall, sleepStep, stepCampaign, type Campaign, type CampaignTick } from './campaign.ts'
import { gripPose, stepCollect } from './collect.ts'
import { sleepOffers } from './sleep.ts'
import { storeSlotsFor } from './upgrades.ts'

const { extendSeconds, gripSeconds, retractSeconds, reachTimeout } = gripperTuning
const grab = extendSeconds + gripSeconds + retractSeconds

/** Ginny with a deposit's sample aboard. */
const carrying: Campaign = { ...createCampaign(), carried: [{ sampleId: 'basalt-sand', missionId: '', depositId: 'test' }] }
/** Parked on Percy's pad, rotors stopped, the arm on its way. */
const onPad: CampaignTick = { dt: 0.1, drawWatts: 0, roverDistance: 3, grounded: true, onPad: true, rotorSpeed: 0, arm: 'reaching' }

function ticks(campaign: Campaign, seconds: number, tick: CampaignTick): Campaign {
  let next = campaign
  for (let t = 0; t < seconds - 1e-6; t += tick.dt) next = stepCampaign(next, tick)
  return next
}

describe('the gripper', () => {
  it('goes out open, closes on the tube, then draws back with it', () => {
    expect(gripPose(-1)).toEqual({ reach: 0, closed: 0, holding: false, done: false })
    expect(gripPose(extendSeconds)).toEqual({ reach: 1, closed: 0, holding: false, done: false })
    expect(gripPose(extendSeconds + gripSeconds)).toMatchObject({ reach: 1, closed: 1, holding: true, done: false })
    expect(gripPose(grab - 0.05)).toMatchObject({ holding: true, done: false })
    expect(gripPose(grab + 1e-6)).toMatchObject({ reach: 0, closed: 1, holding: true, done: true })
  })

  it('always finishes before the safety timeout', () => {
    expect(reachTimeout + grab).toBeLessThan(campaignTuning.collectTimeoutSeconds)
  })
})

describe('collecting a sample', () => {
  it('keeps the sample aboard, with no analysis, until the arm has it', () => {
    const waiting = ticks(carrying, 8, onPad)
    expect(waiting.carried).toHaveLength(1)
    expect(waiting.analyses).toHaveLength(0)
    expect(collecting(waiting)).toBe(true)
    const taken = stepCampaign(waiting, { ...onPad, arm: 'taken' })
    expect(taken.carried).toHaveLength(0)
    expect(collecting(taken)).toBe(false)
    // The analysis runs from now, not from the landing.
    expect(taken.analyses[0].startedAt).toBeCloseTo(taken.absSeconds)
  })

  it('leaves it with her when she spins up or lifts off first, and starts again after', () => {
    const waiting = ticks(carrying, 8, onPad)
    for (const leaving of [{ ...onPad, rotorSpeed: 0.5 }, { ...onPad, onPad: false }, { ...onPad, grounded: false, airborne: true, onPad: false }]) {
      const left = stepCampaign(waiting, { ...leaving, arm: 'taken' })
      expect(left.carried).toHaveLength(1)
      expect(collecting(left)).toBe(false)
    }
  })

  it('waits while the arm is busy, and goes over anyway if the arm never reports', () => {
    expect(ticks(carrying, 40, { ...onPad, arm: 'busy' }).carried).toHaveLength(1)
    expect(ticks(carrying, campaignTuning.collectTimeoutSeconds + 1, onPad).carried).toHaveLength(0)
    expect(stepCollect(3, { ready: false, arm: 'taken', dt: 0.1 })).toEqual({ seconds: 0, due: false })
  })

  it('says at once when the store has no room', () => {
    const full = { ...carrying, store: { 'basalt-sand': storeSlotsFor([]) } }
    const next = stepCampaign(full, onPad)
    expect(next.carried).toHaveLength(1)
    expect(collecting(next)).toBe(false)
    expect(next.hint).toMatch(/store is full/)
  })

  it('offers no sleep on the pad until the sample is in', () => {
    const night = { ...carrying, absSeconds: 23 * 3700 }
    expect(sleepOffers(night, { roverDistance: 2, onPad: true })).toEqual([])
    expect(sleepOffers({ ...night, carried: [] }, { roverDistance: 2, onPad: true }).length).toBeGreaterThan(0)
  })

  it('is not done behind the arm while it fits an upgrade', () => {
    const run = planInstall(carrying, 'battery-pack')!
    expect(sleepStep(carrying, run, run.seconds, 3, undefined, true).campaign.carried).toHaveLength(1)
  })
})
