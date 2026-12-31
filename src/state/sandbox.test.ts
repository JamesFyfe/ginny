import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCampaign } from '../game/campaign.ts'
import { jumpToMission } from '../game/missionJump.ts'
import { buyCheck, freeUpgrades } from '../game/upgrades.ts'
import { useCampaign } from './campaign.ts'
import { useSandbox } from './sandbox.ts'
import { useSave } from './save.ts'

describe('sandbox mode', () => {
  beforeEach(() => useCampaign.setState({ live: createCampaign(), savePoint: createCampaign(), flightStart: null, sleep: null }))
  afterEach(() => useSandbox.setState({ on: false }))

  it('fits an upgrade for no Insight and no materials', () => {
    const poor = { ...jumpToMission(createCampaign(), 'the-lakes-edge'), insight: 0, store: { clay: 1 } }
    useCampaign.setState({ live: poor })
    useCampaign.getState().buy('fairing-1')
    expect(useCampaign.getState().sleep).toBeNull()

    useSandbox.setState({ on: true })
    useCampaign.getState().buy('fairing-1')
    expect(useCampaign.getState().sleep).toMatchObject({ goal: 'install', upgradeId: 'fairing-1' })
    expect(useCampaign.getState().live).toMatchObject({ insight: 0, store: { clay: 1 } })
  })

  it('does not hold a free part back for the tool the next mission needs', () => {
    const start = { ...jumpToMission(createCampaign(), 'black-beads'), owned: [], insight: 500, store: {} }
    expect(buyCheck(start, 'battery-pack')).toBe('tool-first')
    expect(buyCheck(start, 'battery-pack', freeUpgrades)).toBe('ok')
  })

  it('jumps only in the sandbox, saves it, and opens no debriefs', () => {
    const before = useCampaign.getState()
    before.jumpTo('the-lakes-edge')
    expect(useCampaign.getState().live).toBe(before.live)

    useSandbox.setState({ on: true })
    before.jumpTo('the-lakes-edge')
    const { live, jumps, savePoint, flightStart } = useCampaign.getState()
    expect(jumps).toBe(before.jumps + 1)
    expect(live.debriefs).toEqual([])
    expect(savePoint.rover).toEqual(live.rover)
    expect(flightStart?.craft.padYaw).toBe(0)
    expect(useSave.getState().rover.stop).toBe(4)
  })
})
