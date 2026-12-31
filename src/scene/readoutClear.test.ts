import { describe, expect, it } from 'vitest'
import { siteById } from '../config/sites.ts'
import { createCampaign, refreshMissions } from '../game/campaign.ts'
import { missionById, missions } from '../game/mission.ts'
import { setWork } from '../game/work.ts'
import { clearReadout } from './readoutClear.ts'
import { useFlightHud, type HudState } from './hud.ts'

const def = missionById(missions, 'the-black-boulder')!
const rock = siteById('float-rock')!
const start = createCampaign()
const live = refreshMissions({
  ...start,
  missions: start.missions.map((state) => (state.id === def.id ? { ...state, status: 'available' as const, availableAt: 0 } : state)),
})

function reading(north: number, agl: number, over: Partial<HudState> = {}, campaign = live) {
  const hud = { ...useFlightHud.getState(), craftX: rock.x, craftZ: rock.z + north, agl, airborne: true, crashed: false, ...over }
  return clearReadout(def, 0, hud, campaign)
}

describe('the board while dust is being cleared', () => {
  it('says how far, then how high, then how much is gone', () => {
    expect(reading(410, 3)?.text).toBe('400 m N')
    expect(reading(30, 3)?.text).toBe('30 m N')
    expect(reading(8.5, 3)?.text).toBe('9 m N')
    expect(reading(4, 9)?.text).toBe('Hover lower')
    expect(reading(4, 1)?.text).toBe('Too low')
    expect(reading(4, 0, { airborne: false })?.text).toBe('Lift off')
    expect(reading(4, 2)).toEqual({ text: '0%', good: true })
    expect(reading(4, 2, {}, setWork(live, def.id, 0, 4.5))).toEqual({ text: '45%', good: true })
  })

  it('says nothing after a crash', () => {
    expect(reading(4, 2, { crashed: true })).toBeUndefined()
  })
})
