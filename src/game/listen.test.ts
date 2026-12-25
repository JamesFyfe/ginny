import { describe, expect, it } from 'vitest'
import { siteById } from '../config/sites.ts'
import { toneTuning } from '../config/tone.ts'
import { createCampaign, stepCampaign, type Campaign, type CampaignTick } from './campaign.ts'
import { missions } from './mission.ts'

/** A campaign with The tone as the open mission. */
function atTheSprings(): Campaign {
  const campaign = createCampaign()
  const index = campaign.missions.findIndex((state) => state.id === 'the-tone')
  return {
    ...campaign,
    finds: ['the-tone'],
    missions: campaign.missions.map((state, i) =>
      i < index ? { ...state, status: 'complete' as const } : i === index ? { ...state, status: 'available' as const } : state,
    ),
  }
}

const taken = (campaign: Campaign) => campaign.missions.find((state) => state.id === 'the-tone')!.taken
const brown = siteById('tone-1')!

function sit(campaign: Campaign, seconds: number, tick: Partial<CampaignTick> = {}): Campaign {
  let next = campaign
  for (let t = 0; t < seconds; t += 0.25) {
    next = stepCampaign(next, {
      dt: 0.25, drawWatts: 0, roverDistance: 100, grounded: true, rotorSpeed: 0, craft: { x: brown.x, z: brown.z, agl: 0 }, ...tick,
    })
  }
  return next
}

describe('listening for the tone', () => {
  it('has two stops to listen at', () => {
    expect(missions.find((def) => def.id === 'the-tone')!.shots.map((shot) => shot.listen)).toEqual([true, true])
  })

  it('takes a while on the ground with the rotors stopped', () => {
    const half = sit(atTheSprings(), toneTuning.listenSeconds / 2)
    expect(taken(half)).toEqual([])
    expect(half.listened).toBeGreaterThan(0)
    expect(taken(sit(half, toneTuning.listenSeconds))).toEqual([0])
  })

  it('does not count with the rotors turning, away from the stop, or in two halves', () => {
    const long = toneTuning.listenSeconds * 2
    expect(taken(sit(atTheSprings(), long, { rotorSpeed: 0.5 }))).toEqual([])
    expect(taken(sit(atTheSprings(), long, { craft: { x: brown.x + 30, z: brown.z, agl: 0 } }))).toEqual([])
    const most = sit(atTheSprings(), toneTuning.listenSeconds * 0.75)
    const interrupted = sit(most, 1, { rotorSpeed: 0.5 })
    expect(interrupted.listened).toBe(0)
    expect(taken(sit(interrupted, toneTuning.listenSeconds * 0.75))).toEqual([])
  })
})
