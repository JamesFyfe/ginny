import { describe, expect, it } from 'vitest'
import { depositById, depositDistance, deposits } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createCampaign } from './campaign.ts'
import { depositInSight, pulseScanner, scanDeposits, scannerCooldownLeft, scannerStatus } from './scanner.ts'
import { terrainHeight } from './terrain.ts'
import { buyCheck, howToUse, scanRangeFor, upgradeById } from './upgrades.ts'

const glass = depositById('flats-glass-west')!

/** Ginny `up` metres over (x, z). */
const over = (x: number, z: number, up: number) => ({ x, y: terrainHeight(x, z, terrainTuning) + up, z })
const above = over(glass.x + 5, glass.z, 20)

describe('resource scanner', () => {
  it('the range grows by level, the highest fitted wins, and the second needs the first', () => {
    expect(scanRangeFor([])).toBe(0)
    expect(scanRangeFor(['scanner-1'])).toBe(150)
    expect(scanRangeFor(['scanner-1', 'scanner-2'])).toBe(400)
    const fresh = createCampaign()
    const missions = fresh.missions.map((state) => (['ripples', 'basalt-sand'].includes(state.id) ? { ...state, status: 'complete' as const } : state))
    const rich = { ...fresh, missions, insight: 999, owned: ['scoop-1', 'backup-cell'], store: { magnetite: 3, 'spherule-glass': 1 } }
    expect(buyCheck(rich, 'scanner-2')).toBe('prerequisite')
    expect(buyCheck({ ...rich, owned: [...rich.owned, 'scanner-1'] }, 'scanner-2')).toBe('ok')
    // Early, and Insight only.
    expect(upgradeById('scanner-1')?.after).toBe('basalt-sand')
    expect(upgradeById('scanner-1')?.materials).toBeUndefined()
  })

  it('finds every unspent deposit in range and in sight, nearest first, met or not', () => {
    const campaign = createCampaign()
    const hits = scanDeposits(campaign, above, 250)
    expect(hits[0].deposit.id).toBe(glass.id)
    expect(hits.length).toBeGreaterThan(1)
    for (const hit of hits) expect(hit.metres).toBeLessThanOrEqual(250)
    for (let i = 1; i < hits.length; i += 1) expect(hits[i].metres).toBeGreaterThanOrEqual(hits[i - 1].metres)
    // A sampled-out deposit is gone.
    const spent = scanDeposits({ ...campaign, deposits: { [glass.id]: 1 } }, above, 250)
    expect(spent.some((hit) => hit.deposit.id === glass.id)).toBe(false)
    expect(spent).toHaveLength(hits.length - 1)
  })

  it('does not see through hills, crater walls or the roof of the lava tube', () => {
    // On the flat south of the south-west hill, its gravel top and the ground beyond are hidden until she climbs.
    const gravel = depositById('west-knoll-pebbles')!
    const foot = { x: gravel.x, z: gravel.z + 60 }
    expect(depositInSight(over(foot.x, foot.z, 0.6), gravel)).toBe(false)
    expect(depositInSight(over(foot.x, foot.z, 60), gravel)).toBe(true)
    const ice = depositById('tube-ice')!
    const outside = { x: ice.x, y: 340, z: ice.z + 20 }
    expect(depositInSight(outside, ice)).toBe(false)
    expect(depositInSight(over(ice.x + 8, ice.z, 1), ice)).toBe(true)
    // High enough over everything, every deposit under the sky shows.
    const sky = deposits.filter((deposit) => deposit.material !== 'ice' && depositDistance(deposit, gravel.x, gravel.z) < 300)
    for (const deposit of sky) expect(depositInSight(over(deposit.x, deposit.z, 200), deposit), deposit.id).toBe(true)
  })

  it('pulses only with a scanner, after the cooldown, and with the craft up', () => {
    const fresh = createCampaign()
    expect(pulseScanner(fresh, above, 100, -Infinity).ok).toBe(false)
    const fitted = { ...fresh, owned: ['scanner-1'] }
    const pulse = pulseScanner(fitted, above, 100, -Infinity)
    expect(pulse.ok).toBe(true)
    if (pulse.ok) expect(pulse.hits[0].deposit.id).toBe(glass.id)
    expect(pulse.message).toMatch(/deposits? in sight within 150 m, nearest Spherule glass/)
    expect(pulseScanner(fitted, above, 105, 100).ok).toBe(false)
    expect(scannerCooldownLeft(105, 100)).toBeCloseTo(scannerTuning.cooldownSeconds - 5)
    expect(pulseScanner(fitted, above, 100 + scannerTuning.cooldownSeconds, 100).ok).toBe(true)
    expect(pulseScanner(fitted, above, 100, -Infinity, true).ok).toBe(false)
  })

  it('tells the player how it works: when it is fitted, and on the HUD', () => {
    expect(howToUse('scanner-1')).toMatch(/Press G.*within 150 m.*clear line/)
    expect(howToUse('scoop-1')).toBeNull()
    const never = { at: -Infinity, range: 0, hits: [] }
    expect(scannerStatus([], 0, never)).toBeNull()
    expect(scannerStatus(['scanner-1'], 0, never)).toEqual({ ready: true, text: 'Scanner ready · finds deposits in sight within 150 m' })
    const hits = scanDeposits(createCampaign(), above, 100)
    const after = scannerStatus(['scanner-1'], 103, { at: 100, range: 100, hits })!
    expect(after.ready).toBe(false)
    expect(after.text).toMatch(new RegExp(`recharging 5 s · ${hits.length} deposit`))
    // The marks have faded: back to what it does.
    expect(scannerStatus(['scanner-1'], 101 + scannerTuning.showSeconds, { at: 100, range: 100, hits })!.text).toMatch(/ready · finds/)
  })
})
