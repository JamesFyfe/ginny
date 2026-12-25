import { describe, expect, it } from 'vitest'
import { depositById, depositsOf } from '../config/deposits.ts'
import { createCampaign, type Campaign } from './campaign.ts'
import { formatPatchMetres, goalPatch, nearestPatch, trackUpgrade, upgradeGoal } from './goal.ts'
import { spendDeposit } from './deposits.ts'

/** After the first patch of sand: the battery pack, the scanner and the sample box are open. */
const flats: Campaign = {
  ...createCampaign(),
  owned: ['scoop-1', 'backup-cell'],
  missions: createCampaign().missions.map((state) =>
    ['test-flight', 'five-metre-hop', 'first-hop', 'land-on-pad', 'ventifacts', 'backup-cell', 'basalt-sand'].includes(state.id)
      ? { ...state, status: 'complete' as const }
      : state,
  ),
}

describe('the next upgrade', () => {
  it('is the one nearest to done, and says when it is ready', () => {
    expect(upgradeGoal({ ...flats, insight: 0 })).toMatchObject({ def: { id: 'scanner-1' }, tracked: false, ready: false })
    expect(upgradeGoal({ ...flats, insight: 15 })).toMatchObject({ def: { id: 'scanner-1' }, ready: true })
  })

  it('is the tracked one while it is on offer, and tracking it again lets go', () => {
    const tracked = trackUpgrade(flats, 'battery-pack')
    expect(upgradeGoal(tracked)).toMatchObject({ def: { id: 'battery-pack' }, tracked: true })
    expect(trackUpgrade(tracked, 'battery-pack').goal).toBeUndefined()
    expect(upgradeGoal({ ...tracked, owned: [...tracked.owned, 'battery-pack'] })?.def.id).not.toBe('battery-pack')
    expect(upgradeGoal(trackUpgrade(flats, 'radar-1'))?.def.id).not.toBe('radar-1')
  })

  it('puts a tool a coming mission needs first', () => {
    const missions = flats.missions.map((state, index) => (index < 13 ? { ...state, status: 'complete' as const } : state))
    expect(upgradeGoal({ ...flats, missions, insight: 0 })?.def.id).toBe('sampler-1')
  })

  it('counts samples on their way, and points at a patch only while some are missing', () => {
    const tracked = { ...trackUpgrade(flats, 'battery-pack'), store: { 'basalt-sand': 1 } }
    const sand = depositsOf('basalt-sand')[0]
    const goal = upgradeGoal(tracked)!
    expect(goal.needs).toEqual([{ material: 'basalt-sand', name: 'Basalt sand', need: 2, have: 1, coming: 0 }])
    expect(goalPatch(tracked, goal, sand.x + 5, sand.z)?.deposit.id).toBe(sand.id)
    const carrying = { ...tracked, carried: [{ sampleId: 'basalt-sand', missionId: '', depositId: sand.id }] }
    expect(upgradeGoal(carrying)!.needs[0].coming).toBe(1)
    expect(goalPatch(carrying, upgradeGoal(carrying), 0, 0)).toBeNull()
    expect(goalPatch({ ...tracked, owned: [] }, goal, 0, 0)).toBeNull()
  })

  it('skips patches that are used up', () => {
    const sand = depositsOf('basalt-sand')[0]
    const spent = spendDeposit({ ...flats, missions: [] }, depositById(sand.id)!)
    expect(nearestPatch({ ...flats, missions: [] }, 'basalt-sand', sand.x, sand.z)?.deposit.id).toBe(sand.id)
    expect(nearestPatch(spent, 'basalt-sand', sand.x, sand.z)?.deposit.id).not.toBe(sand.id)
  })

  it('rounds distances for reading', () => {
    expect([3, 143, 994, 1240].map(formatPatchMetres)).toEqual(['10 m', '140 m', '990 m', '1.2 km'])
  })
})
