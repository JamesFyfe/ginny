import { describe, expect, it } from 'vitest'
import { depositById, deposits } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { createCampaign } from './campaign.ts'
import { pulseScanner, scanDeposits, scannerCooldownLeft, scannerStatus } from './scanner.ts'
import { buyCheck, howToUse, scanRangeFor, upgradeById } from './upgrades.ts'

const glass = depositById('flats-glass-west')!

describe('resource scanner', () => {
  it('ranges grow by tier, the highest owned wins, and each tier needs the one before', () => {
    expect(scanRangeFor([])).toBe(0)
    expect(scanRangeFor(['scanner-1'])).toBe(400)
    expect(scanRangeFor(['scanner-1', 'scanner-2'])).toBe(800)
    expect(scanRangeFor(['scanner-1', 'scanner-2', 'scanner-3'])).toBe(1500)
    const rich = { ...createCampaign(), insight: 999, store: { magnetite: 3 } }
    expect(buyCheck(rich, 'scanner-2')).toBe('prerequisite')
    expect(buyCheck({ ...rich, owned: ['scanner-1'] }, 'scanner-2')).toBe('ok')
    // Early, and Insight only.
    expect(upgradeById('scanner-1')?.after).toBe('basalt-sand')
    expect(upgradeById('scanner-1')?.materials).toBeUndefined()
  })

  it('finds every unspent deposit within range, nearest first, met or not', () => {
    const campaign = createCampaign()
    const hits = scanDeposits(campaign, glass.x, glass.z, 400)
    expect(hits[0].deposit.id).toBe(glass.id)
    for (const hit of hits) expect(hit.metres).toBeLessThanOrEqual(400)
    for (let i = 1; i < hits.length; i += 1) expect(hits[i].metres).toBeGreaterThanOrEqual(hits[i - 1].metres)
    // A new player has met no material, and still sees them all.
    expect(scanDeposits(campaign, glass.x, glass.z, 1e6)).toHaveLength(deposits.length)
    // A sampled-out deposit is gone.
    const spent = scanDeposits({ ...campaign, deposits: { [glass.id]: glass.uses } }, glass.x, glass.z, 400)
    expect(spent.some((hit) => hit.deposit.id === glass.id)).toBe(false)
    expect(spent).toHaveLength(hits.length - 1)
  })

  it('pulses only with a scanner, after the cooldown, and with the craft up', () => {
    const fresh = createCampaign()
    expect(pulseScanner(fresh, glass.x, glass.z, 100, -Infinity).ok).toBe(false)
    const fitted = { ...fresh, owned: ['scanner-1'] }
    const pulse = pulseScanner(fitted, glass.x, glass.z, 100, -Infinity)
    expect(pulse.ok).toBe(true)
    if (pulse.ok) expect(pulse.hits[0].deposit.id).toBe(glass.id)
    expect(pulse.message).toMatch(/deposits? within 400 m, nearest Spherule glass/)
    expect(pulseScanner(fitted, glass.x, glass.z, 105, 100).ok).toBe(false)
    expect(scannerCooldownLeft(105, 100)).toBeCloseTo(scannerTuning.cooldownSeconds - 5)
    expect(pulseScanner(fitted, glass.x, glass.z, 100 + scannerTuning.cooldownSeconds, 100).ok).toBe(true)
    expect(pulseScanner(fitted, glass.x, glass.z, 100, -Infinity, true).ok).toBe(false)
  })

  it('tells the player how it works: when it is fitted, and on the HUD', () => {
    expect(howToUse('scanner-1')).toMatch(/Press G.*within 400 m/)
    expect(howToUse('scoop-1')).toBeNull()
    const never = { at: -Infinity, range: 0, hits: [] }
    expect(scannerStatus([], 0, never)).toBeNull()
    expect(scannerStatus(['scanner-1'], 0, never)).toEqual({ ready: true, text: 'Scanner ready · finds deposits within 400 m' })
    const hits = scanDeposits(createCampaign(), glass.x, glass.z, 400)
    const after = scannerStatus(['scanner-1'], 103, { at: 100, range: 400, hits })!
    expect(after.ready).toBe(false)
    expect(after.text).toMatch(new RegExp(`recharging 5 s · ${hits.length} deposit`))
    // The marks have faded: back to what it does.
    expect(scannerStatus(['scanner-1'], 101 + scannerTuning.showSeconds, { at: 100, range: 400, hits })!.text).toMatch(/ready · finds/)
  })
})
