import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import { depositById, depositDistance, deposits } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createCampaign } from './campaign.ts'
import { depositInSight, pulseScanner, scanDeposits, scanDiscovery, scannerCooldownLeft, scannerReady, scanSummary } from './scanner.ts'
import { materials } from './materials.ts'
import { terrainHeight } from './terrain.ts'
import { buyCheck, howToUse, scanRangeFor, upgradeById } from './upgrades.ts'

const glass = depositById('flats-glass-west')!

/** Ginny `up` metres over (x, z). */
const over = (x: number, z: number, up: number) => ({ x, y: terrainHeight(x, z, terrainTuning) + up, z })
const store = { 'spherule-glass': 1, 'basalt-sand': 1 }
const above = over(glass.x + 5, glass.z, 20)

describe('resource scanner', () => {
  it('hides unseen deposits, even when tagged in an older save', () => {
    const fresh = { ...createCampaign(), identified: [glass.material], owned: ['scanner-2'] }
    expect(scanDeposits(fresh, above, 200)).toEqual([])
    expect(pulseScanner(fresh, above, 0, -Infinity).message).toContain('no matching deposits')
  })

  it('groups different leads under a single anonymous name and keeps a lone hit short', () => {
    const campaign = createCampaign()
    const bead = { deposit: glass, metres: 5 }
    const sand = { deposit: depositById('pad-drift')!, metres: 47 }
    expect(scanSummary(campaign, [bead], 100, bead)).toBe('unknown deposit at 5 m')
    expect(scanSummary(campaign, [bead, sand], 100, bead)).toBe('2 unknown deposits in sight within 100 m. Marked: unknown deposit at 5 m')
  })

  it('distinguishes observations on the drive from actual samples Percy collected', () => {
    const live = { ...createCampaign(), finds: ['pebbles', 'shore-carbonate', 'sinter-texture', 'hematite'] }
    expect(scanDiscovery(live, 'river-pebbles')).toBe('noticed')
    expect(scanDiscovery(live, 'carbonate')).toBe('noticed')
    expect(scanDiscovery(live, 'opal')).toBe('noticed')
    expect(scanDiscovery(live, 'hematite')).toBe('known')
    expect(scanDiscovery(live, 'clay')).toBe('hidden')
  })

  it('the range grows by level, the highest fitted wins, and the second needs the first', () => {
    expect(scanRangeFor([])).toBe(0)
    expect(scanRangeFor(['scanner-1'])).toBe(100)
    expect(scanRangeFor(['scanner-1', 'scanner-2'])).toBe(200)
    const fresh = createCampaign()
    const missions = fresh.missions.map((state) => (['the-lakes-edge', 'black-sand'].includes(state.id) ? { ...state, status: 'complete' as const } : state))
    const rich = { ...fresh, missions, insight: 999, owned: ['scoop-1'], store: { magnetite: 3, 'spherule-glass': 1 } }
    expect(buyCheck(rich, 'scanner-2')).toBe('prerequisite')
    expect(buyCheck({ ...rich, owned: [...rich.owned, 'scanner-1'] }, 'scanner-2')).toBe('ok')
    // Early, and Insight only.
    expect(upgradeById('scanner-1')?.after).toBe('lines-in-the-sand')
    expect(upgradeById('scanner-1')?.materials).toBeUndefined()
  })

  it.each([
    { owned: ['scanner-1'], range: 100 },
    { owned: ['scanner-1', 'scanner-2'], range: 200 },
  ])('includes a visible deposit at $range m and excludes it one metre farther out', ({ owned, range }) => {
    const campaign = { ...createCampaign(), store, owned }
    const seesGlass = (metres: number) => {
      const pulse = pulseScanner(campaign, over(glass.x, glass.z + metres, 100), 0, -Infinity)
      if (!pulse.ok) throw new Error(pulse.message)
      return pulse.hits.some((hit) => hit.deposit.id === glass.id)
    }
    expect(seesGlass(range)).toBe(true)
    expect(seesGlass(range + 1)).toBe(false)
  })

  it('finds known unspent deposits in range and in sight, nearest first', () => {
    const campaign = { ...createCampaign(), store }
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
    const fitted = { ...fresh, store, owned: ['scanner-1'] }
    const pulse = pulseScanner(fitted, above, 100, -Infinity)
    expect(pulse.ok).toBe(true)
    if (pulse.ok) expect(pulse.hits[0].deposit.id).toBe(glass.id)
    expect(pulse.message).toMatch(/^Scan: \d impact glass and \d basalt sand in sight within 100 m\. Marked: impact glass at \d+ m\.$/)
    expect(pulseScanner(fitted, above, 105, 100).ok).toBe(false)
    expect(scannerCooldownLeft(105, 100)).toBeCloseTo(scannerTuning.cooldownSeconds - 5)
    expect(pulseScanner(fitted, above, 100 + scannerTuning.cooldownSeconds, 100).ok).toBe(true)
    expect(pulseScanner(fitted, above, 100, -Infinity, true).ok).toBe(false)
  })

  it('marks the nearest of what a mission wants, over nearer deposits of anything else', () => {
    const fresh = { ...createCampaign(), store: { 'spherule-glass': 1 }, owned: ['scanner-1'] }
    const looking = { ...fresh, missions: fresh.missions.map((state) => (state.id === 'black-sand' ? { ...state, status: 'available' as const } : state)) }
    const pulse = pulseScanner(looking, above, 100, -Infinity)
    if (!pulse.ok) throw new Error(pulse.message)
    const sand = pulse.hits.filter((hit) => hit.deposit.material === 'basalt-sand')
    expect(pulse.hits[0]).toBe(sand[0])
    expect(pulse.hits[0].metres).toBe(Math.min(...sand.map((hit) => hit.metres)))
    expect(pulse.hits[1].deposit.id).toBe(glass.id)
    expect(pulse.message).toMatch(/Marked: unknown deposit at/)
    expect(pulse.message).not.toMatch(/basalt/i)
    expect(pulse.message).toMatch(/impact glass/)
  })

  it('marks every material in a colour of its own', () => {
    // OKLab distance: 0.02 is just noticeable side by side; these are seen apart, over orange ground.
    const lab = (hex: string) => {
      const [r, g, b] = new Color(hex).toArray()
      const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b)
      const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b)
      const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b)
      return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]
    }
    for (const a of materials) {
      for (const b of materials) {
        if (a.id >= b.id) continue
        const [p, q] = [lab(a.scanColour), lab(b.scanColour)]
        expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), `${a.name} and ${b.name}`).toBeGreaterThan(0.1)
      }
    }
  })

  it('explains the scanner when fitted', () => {
    expect(howToUse('scanner-1')).toMatch(/Press G.*within 100 m.*clear line.*unknown deposit.*compass/)
    expect(howToUse('scanner-2')).toContain('within 200 m')
    expect(howToUse('scoop-1')).toBeNull()
  })

  it('hides Scan until fitted and marks it ready when the cooldown ends', () => {
    const owned = ['scanner-1']
    const pulse = 100
    const readyAt = pulse + scannerTuning.cooldownSeconds
    expect(scannerReady([], 0, -Infinity)).toBeNull()
    expect(scannerReady(owned, 0, -Infinity)).toBe(true)
    expect(scannerReady(owned, pulse, pulse)).toBe(false)
    expect(scannerReady(owned, readyAt - 0.01, pulse)).toBe(false)
    expect(scannerReady(owned, readyAt, pulse)).toBe(true)
  })
})

it('combines the spectrometer and long-range scanner to flag unseen material without naming it', () => {
  const survey = { ...createCampaign(), owned: ['scanner-1', 'scanner-2', 'spectrometer'] }
  expect(scanDiscovery(survey, glass.material)).toBe('noticed')
  expect(pulseScanner(survey, above, 0, -Infinity).message).toContain('unknown deposit')
  expect(scanDiscovery({ ...survey, store }, glass.material)).toBe('known')
})

it('keeps the sulfur lead after the springs even without the scanner upgrade', () => {
  const fresh = createCampaign()
  expect(scanDiscovery(fresh, 'sulfur')).toBe('hidden')
  const missions = fresh.missions.map(m => m.id === 'the-hot-springs' ? { ...m, status: 'complete' as const } : m)
  expect(scanDiscovery({ ...fresh, missions }, 'sulfur')).toBe('noticed')
})

it('uses low magnetic passes after the boulder without giving away the mineral', () => {
  const fresh = { ...createCampaign(), owned: ['scanner-1'] }
  const target = deposits.find(d => d.material === 'magnetite')!
  const low = over(target.x + 4, target.z, 5)
  const missions = fresh.missions.map(m => m.id === 'the-black-boulder' ? { ...m, status: 'complete' as const } : m)
  const survey = { ...fresh, missions }
  expect(scanDeposits(fresh, low, 100, [target])).toEqual([])
  expect(scanDeposits(survey, over(target.x, target.z, 30), 100, [target])).toEqual([])
  expect(pulseScanner(survey, low, 0, -Infinity).message).toMatch(/^Magnetic signal at 4 m/)
  expect(scanDiscovery(survey, target.material)).toBe('hidden')
  expect(pulseScanner({ ...survey, store: { magnetite: 1 } }, low, 0, -Infinity).message).toContain('magnetite')
})
