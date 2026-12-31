import { describe, expect, it } from 'vitest'
import { holdPoint, percyHolds } from '../config/holds.ts'
import { createCampaign, stepCampaign, type Campaign } from './campaign.ts'
import { jumpToMission } from './missionJump.ts'
import { sinceImpact } from './meteorite.ts'
import { crossingToFilm } from './phobosMission.ts'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { missions } from './mission.ts'
import { roverPose, roverRoute } from './rover.ts'

const status = (campaign: Campaign, id: string) => campaign.missions.find((state) => state.id === id)?.status
const chain = missions.filter((def) => !def.urgent)
/** A moment of play, parked on Percy's pad (or beside it at the start). */
const tick = (campaign: Campaign) =>
  stepCampaign(campaign, { dt: 0.1, drawWatts: 0, roverDistance: 2, grounded: true, onPad: campaign.spawn != null, rotorSpeed: 0 })

describe('jumping to a mission (sandbox)', () => {
  const fresh = createCampaign()
  const end = jumpToMission(fresh, missions[missions.length - 1].id)

  it.each(missions.map((def, index) => [def.id, index] as const))('opens %s from the start and from the end', (id, index) => {
    for (const from of [fresh, end]) {
      const jumped = tick(jumpToMission(from, id))
      expect(status(jumped, id)).toBe('available')
      expect(jumped.focus).toBe(id)
      for (const def of missions.slice(0, index)) expect(status(jumped, def.id), def.id).toBe('complete')
      for (const def of missions.slice(index + 1)) {
        // The next chain mission may be on the board beside an urgent one.
        expect(['locked', 'available'], def.id).toContain(status(jumped, def.id))
        if (def.urgent) expect(status(jumped, def.id), def.id).toBe('locked')
      }
      for (const tool of missions[index].upgrades) expect(jumped.owned).toContain(tool)
    }
  })

  it('puts Percy where the briefing measures from', () => {
    for (const def of chain) {
      const { stop, at, rendezvous } = percyHolds[def.id]
      // The start skirts the landing pad, and a drive to film waits short of its site.
      if (rendezvous || (stop === 0 && at == null)) continue
      const percy = roverPose(jumpToMission(fresh, def.id).rover)
      const hold = holdPoint(stop, at)
      expect(Math.hypot(percy.x - hold.x, percy.z - hold.z), def.id).toBeLessThan(15)
    }
  })

  it('stops Percy at the event for a rescue, and has not yet dug it in before', () => {
    const stuck = jumpToMission(fresh, 'stuck-on-the-ramp')
    const event = roverRoute.urgent.find((item) => item.find === 'stuck-stair')!
    expect(stuck.rover).toMatchObject({ distance: event.distance, stuck: 'stuck-stair' })
    expect(stuck.messages.some((item) => item.id === 'find-stuck-stair' && !item.read)).toBe(true)
    const climb = jumpToMission(stuck, 'percy-on-the-ramp')
    expect(climb.rover.stuck).toBeUndefined()
    expect(climb.rover.distance).toBeLessThan(event.distance)
    expect(climb.finds).not.toContain('stuck-stair')
  })

  it('has a crossing coming up for the mission that films one', () => {
    const jumped = jumpToMission(fresh, 'phobos-crosses-the-sun')
    const wait = crossingToFilm(jumped)!.start - jumped.absSeconds
    expect(wait).toBeGreaterThan(phobosSunTuning.minLead)
    expect(wait).toBeLessThanOrEqual(phobosSunTuning.lead + 1)
  })

  it('has the meteorite just down for its mission, long down after it, and still to fall before it', () => {
    const there = jumpToMission(fresh, 'a-new-crater')
    expect(sinceImpact(there)).toBeGreaterThan(0)
    expect(sinceImpact(there)).toBeLessThan(60)
    expect(sinceImpact(jumpToMission(fresh, 'the-climb'))).toBeGreaterThan(600)
    const back = jumpToMission(there, 'practice-slope')
    expect(back.meteorite).toBeUndefined()
    expect(back.finds).not.toContain('meteorite')
  })

  it('takes back what it pays, and forgets the work on a mission it opens again', () => {
    const there = jumpToMission(fresh, 'the-dry-waterfall')
    expect(there.insight).toBeGreaterThan(0)
    expect(there.analysed).toContain('basalt-sand')
    const worked = { ...there, work: { 'the-black-boulder/0': 1, 'the-dry-waterfall/0': 1 }, placed: [{ kind: 'marker' as const, missionId: 'a-way-up', index: 0, x: 0, z: 0, at: 0 }] }
    const back = jumpToMission(worked, 'black-sand')
    expect(back.insight).toBe(chain.slice(0, chain.findIndex((def) => def.id === 'black-sand')).reduce((sum, def) => sum + def.insight, 0))
    expect(back.analysed).not.toContain('basalt-sand')
    expect(back.work).toEqual({})
    expect(back.placed).toEqual([])
    expect(jumpToMission(back, 'check-on-percy').insight).toBe(0)
  })

  it('takes off a part the mission is to fit, so it is not done on arrival', () => {
    expect(end.owned).toContain('scanner-1')
    const back = jumpToMission(end, 'resource-scanner')
    expect(back.owned).not.toContain('scanner-1')
    expect(status(tick(tick(back)), 'resource-scanner')).toBe('available')
  })

  it('starts Ginny on the pad, or beside Percy while the pad is still to be learned', () => {
    expect(jumpToMission(end, 'percys-pad').spawn).toBeNull()
    expect(jumpToMission(fresh, 'the-lakes-edge').spawn?.padYaw).toBe(0)
  })

  it('leaves the campaign alone for a mission that does not exist', () => {
    expect(jumpToMission(fresh, 'nope')).toBe(fresh)
  })
})
