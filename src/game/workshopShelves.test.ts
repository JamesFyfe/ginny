import { describe, expect, it } from 'vitest'
import { createCampaign, type Campaign } from './campaign.ts'
import { effortLeft } from './goal.ts'
import { availableUpgrades, buyCheck, finishInstall } from './upgrades.ts'
import { missions } from './mission.ts'
import { shelves, topShelf } from './workshopShelves.ts'

const rich: Campaign = {
  ...createCampaign(),
  insight: 40,
  owned: ['scoop-1'],
  store: { 'basalt-sand': 2 },
  missions: createCampaign().missions.map((state) => (['check-on-percy', 'black-sand', 'rounded-pebbles'].includes(state.id) ? { ...state, status: 'complete' as const } : state)),
}

describe('the workshop shelves', () => {
  it('puts everything she can have now on top, and the rest below, the nearest to done first', () => {
    const top = topShelf(rich)
    expect(top.length).toBeGreaterThan(0)
    for (const id of top) expect(buyCheck(rich, id), id).toBe('ok')
    const laid = shelves(rich, top)
    const shown = [...laid.top, ...laid.rest].map((def) => def.id)
    expect(shown.toSorted()).toEqual(availableUpgrades(rich).map((def) => def.id).toSorted())
    for (const def of laid.rest) expect(buyCheck(rich, def.id), def.id).not.toBe('ok')
    // The least left to do comes first.
    const effort = laid.rest.map((def) => effortLeft(rich, def))
    expect(effort).toEqual(effort.toSorted((a, b) => a - b))
  })

  it('leads with the tool the next mission needs, even before it can be paid for', () => {
    const before = missions.slice(0, missions.findIndex((def) => def.id === 'the-oldest-mud')).map((def) => def.id)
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
})
