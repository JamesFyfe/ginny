import { describe, expect, it } from 'vitest'
import { depositById, depositsOf } from '../config/deposits.ts'
import { createCampaign, type Campaign } from './campaign.ts'
import { formatPatchMetres, goalPatch, nearestPatch, upgradeGoal } from './goal.ts'
import { spendDeposit } from './deposits.ts'

/** After the first patch of sand, with the scanner and the sample box fitted: the battery pack is open. */
const flats: Campaign = {
  ...createCampaign(),
  owned: ['scoop-1', 'scanner-1', 'sample-box-1'],
  // The first patch is home, and used up.
  analysed: ['basalt-sand'],
  missions: createCampaign().missions.map((state) =>
    ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad', 'lines-in-the-sand', 'resource-scanner', 'black-sand'].includes(state.id)
      ? { ...state, status: 'complete' as const }
      : state,
  ),
}

describe('the next upgrade', () => {
  it('is the one nearest to done, and says when it is ready', () => {
    expect(upgradeGoal({ ...flats, owned: ['scoop-1'], insight: 0 })).toMatchObject({ def: { id: 'scanner-1' }, ready: false })
    expect(upgradeGoal({ ...flats, owned: ['scoop-1'], insight: 15 })).toMatchObject({ def: { id: 'scanner-1' }, ready: true })
  })

  it('puts a tool a coming mission needs first', () => {
    const before = flats.missions.findIndex((state) => state.id === 'the-oldest-mud')
    const missions = flats.missions.map((state, index) => (index < before ? { ...state, status: 'complete' as const } : state))
    expect(upgradeGoal({ ...flats, missions, finds: ['hematite'], insight: 0 })?.def.id).toBe('sampler-1')
  })

  it('counts samples on their way, and points at a patch only while some are missing', () => {
    const short = { ...flats, store: { 'basalt-sand': 1 } }
    const sand = depositsOf('basalt-sand')[0]
    const goal = upgradeGoal(short)!
    expect(goal.needs).toEqual([{ material: 'basalt-sand', name: 'Basalt sand', need: 2, have: 1, coming: 0 }])
    expect(goalPatch(short, goal, sand.x + 5, sand.z)?.deposit.id).toBe(sand.id)
    const carrying = { ...short, carried: [{ sampleId: 'basalt-sand', missionId: '', depositId: sand.id }] }
    expect(upgradeGoal(carrying)!.needs[0].coming).toBe(1)
    expect(goalPatch(carrying, upgradeGoal(carrying), 0, 0)).toBeNull()
    expect(goalPatch({ ...short, owned: [] }, goal, 0, 0)).toBeNull()
  })

  it('leaves a material the mission sends the player to find for them to find', () => {
    const beads = depositsOf('spherule-glass')[0]
    const goal = { def: upgradeGoal(flats)!.def, needs: [{ material: 'spherule-glass', name: 'Impact glass', need: 1, have: 0, coming: 0 }], ready: false }
    expect(goalPatch(flats, goal, beads.x, beads.z)).toBeNull()
    const known = { ...flats, analysed: ['spherule-glass'] }
    expect(goalPatch(known, goal, beads.x, beads.z)?.deposit.id).toBe(beads.id)
    const looking = { ...known, missions: flats.missions.map((state) => (state.id === 'black-beads' ? { ...state, status: 'available' as const } : state)) }
    expect(goalPatch(looking, goal, beads.x, beads.z)).toBeNull()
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
