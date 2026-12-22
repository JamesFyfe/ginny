import { describe, expect, it } from 'vitest'
import { depositById, deposits } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { createCampaign } from './campaign.ts'
import { knownMaterials, pulseScanner, scanDeposits, scannerCooldownLeft } from './scanner.ts'
import { buyCheck, scanRangeFor, upgradeById } from './upgrades.ts'

const glass = depositById('flats-glass-west')!

describe('resource scanner', () => {
  it('ranges grow by tier, the highest owned wins, and each tier needs the one before', () => {
    expect(scanRangeFor([])).toBe(0)
    expect(scanRangeFor(['scanner-1'])).toBe(150)
    expect(scanRangeFor(['scanner-1', 'scanner-2'])).toBe(300)
    expect(scanRangeFor(['scanner-1', 'scanner-2', 'scanner-3'])).toBe(500)
    const rich = { ...createCampaign(), insight: 999, store: { magnetite: 3 }, rover: { ...createCampaign().rover, stop: 9 } }
    expect(buyCheck(rich, 'scanner-2')).toBe('prerequisite')
    expect(buyCheck({ ...rich, owned: ['scanner-1'] }, 'scanner-2')).toBe('ok')
    expect(upgradeById('scanner-1')?.stop).toBeLessThanOrEqual(1)
  })

  it('knows only materials found or tagged', () => {
    const fresh = createCampaign()
    expect(knownMaterials(fresh).size).toBe(0)
    expect([...knownMaterials({ ...fresh, store: { 'spherule-glass': 1 } })]).toEqual(['spherule-glass'])
    expect(knownMaterials({ ...fresh, identified: ['clay'] }).has('clay')).toBe(true)
  })

  it('finds known, unspent deposits within range, nearest first, and nothing else', () => {
    const campaign = { ...createCampaign(), store: { 'spherule-glass': 1 } }
    const hits = scanDeposits(campaign, glass.x, glass.z, 150)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].deposit.id).toBe(glass.id)
    for (const hit of hits) {
      expect(hit.deposit.material).toBe('spherule-glass')
      expect(hit.metres).toBeLessThanOrEqual(150)
    }
    for (let i = 1; i < hits.length; i += 1) expect(hits[i].metres).toBeGreaterThanOrEqual(hits[i - 1].metres)
    // Further glass shows only with more range.
    const far = scanDeposits(campaign, glass.x, glass.z, 2000)
    expect(far.length).toBeGreaterThanOrEqual(hits.length)
    // A sampled-out deposit is gone.
    const spent = scanDeposits({ ...campaign, deposits: { [glass.id]: glass.uses } }, glass.x, glass.z, 150)
    expect(spent.some((hit) => hit.deposit.id === glass.id)).toBe(false)
    // Unknown materials never show.
    const all = scanDeposits(campaign, glass.x, glass.z, 1e6)
    expect(all.length).toBe(deposits.filter((deposit) => deposit.material === 'spherule-glass').length)
  })

  it('pulses only with a scanner, something to look for, and after the cooldown', () => {
    const fresh = createCampaign()
    expect(pulseScanner(fresh, glass.x, glass.z, 100, -Infinity).ok).toBe(false)
    const fitted = { ...fresh, owned: ['scanner-1'] }
    expect(pulseScanner(fitted, glass.x, glass.z, 100, -Infinity).ok).toBe(false)
    const knowing = { ...fitted, store: { 'spherule-glass': 1 } }
    const pulse = pulseScanner(knowing, glass.x, glass.z, 100, -Infinity)
    expect(pulse.ok).toBe(true)
    if (pulse.ok) expect(pulse.hits[0].deposit.id).toBe(glass.id)
    expect(pulseScanner(knowing, glass.x, glass.z, 105, 100).ok).toBe(false)
    expect(scannerCooldownLeft(105, 100)).toBeCloseTo(scannerTuning.cooldownSeconds - 5)
    expect(pulseScanner(knowing, glass.x, glass.z, 100 + scannerTuning.cooldownSeconds, 100).ok).toBe(true)
    expect(pulseScanner(knowing, glass.x, glass.z, 100, -Infinity, true).ok).toBe(false)
  })
})
