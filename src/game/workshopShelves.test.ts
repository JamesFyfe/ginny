import { describe, expect, it } from 'vitest'
import { createCampaign, type Campaign } from './campaign.ts'
import { availableUpgrades, buyCheck, finishInstall, upgrades } from './upgrades.ts'
import { missions } from './mission.ts'
import { shelves, topShelf, upgradeGroup, upgradeGroups } from './workshopShelves.ts'

const rich: Campaign = {
  ...createCampaign(),
  insight: 40,
  owned: ['scoop-1', 'backup-cell'],
  store: { 'basalt-sand': 1 },
  missions: createCampaign().missions.map((state) => (['test-flight', 'basalt-sand'].includes(state.id) ? { ...state, status: 'complete' as const } : state)),
}

describe('the workshop shelves', () => {
  it('puts everything she can have now on top, and the rest in groups', () => {
    const top = topShelf(rich)
    expect(top.length).toBeGreaterThan(0)
    for (const id of top) expect(buyCheck(rich, id), id).toBe('ok')
    const laid = shelves(rich, top)
    const shown = [...laid.top, ...laid.groups.flatMap((group) => group.defs)].map((def) => def.id)
    expect(shown.toSorted()).toEqual(availableUpgrades(rich).map((def) => def.id).toSorted())
    for (const group of laid.groups) for (const def of group.defs) expect(buyCheck(rich, def.id), def.id).not.toBe('ok')
  })

  it('leads with the tool the next mission needs, even before it can be paid for', () => {
    const before = missions.slice(0, missions.findIndex((def) => def.id === 'quarry-floor')).map((def) => def.id)
    const blocked: Campaign = {
      ...rich,
      insight: 5,
      store: { hematite: 1 },
      missions: rich.missions.map((state) => (before.includes(state.id) ? { ...state, status: 'complete' as const } : state)),
    }
    expect(topShelf(blocked)[0]).toBe('sampler-1')
  })

  it('keeps its order while the window is open: buying one takes only that one away', () => {
    const top = topShelf(rich)
    const after = shelves(finishInstall({ ...rich, insight: 0 }, top[0]), top)
    expect(after.top.map((def) => def.id)).toEqual(top.slice(1))
  })

  it('has a group for every upgrade', () => {
    const ids = upgradeGroups.map((group) => group.id)
    for (const def of upgrades) expect(ids, def.id).toContain(upgradeGroup(def))
  })
})
