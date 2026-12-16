import { describe, expect, it } from 'vitest'
import { dustTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { radioTuning } from '../config/radio.ts'
import { flightTuning } from '../config/tuning.ts'
import {
  cleanPanel,
  createCampaign,
  planInstall,
  sleepStep,
  stepCampaign,
  upgradeNews,
  waitSeconds,
  wakeFromSleep,
  type Campaign,
} from './campaign.ts'
import { panelFactor, stepDust } from './dust.ts'
import { rotorPowerWatts, thrustNewtons } from './flight.ts'
import { linkBytesPerSecond } from './transfer.ts'
import {
  availableUpgrades,
  beginInstall,
  buyCheck,
  buyUpgrade,
  craftStats,
  dustConfigFor,
  flightConfigFor,
  newlyOffered,
  statChanges,
  windScaleFor,
  offeredUpgrades,
  ownedParts,
  parseUpgrades,
  powerConfigFor,
  powerFor,
  radioConfigFor,
  upcomingUpgrades,
  upgrades,
} from './upgrades.ts'

function campaign(overrides: Partial<Campaign> = {}): Campaign {
  return { ...createCampaign(), ...overrides }
}

const atStop = (stop: number) => ({ distance: 0, stop })

/** Content values read from upgrades.json, so retuning an upgrade does not break these. */
const def = (id: string) => upgrades.find((upgrade) => upgrade.id === id)!
const cost = (id: string) => def(id).cost

describe('upgrade content', () => {
  it('rejects malformed entries', () => {
    const good = {
      id: 'x',
      name: 'X',
      part: 'battery',
      description: 'd',
      cost: 1,
      stop: 0,
      installMinutes: 2,
      effects: { capacityWh: 20 },
    }
    expect(parseUpgrades([good])).toHaveLength(1)
    expect(() => parseUpgrades({})).toThrow(/array/)
    expect(() => parseUpgrades([{ ...good, cost: '1' }])).toThrow(/cost/)
    expect(() => parseUpgrades([{ ...good, part: 'wings' }])).toThrow(/part/)
    expect(() => parseUpgrades([{ ...good, effects: { warp: 2 } }])).toThrow(/unknown effect/)
    expect(() => parseUpgrades([{ ...good, effects: { thrustScale: 0 } }])).toThrow(/thrustScale/)
    expect(() => parseUpgrades([good, good])).toThrow(/duplicate/)
    expect(() => parseUpgrades([{ ...good, installMinutes: 0 }])).toThrow(/installMinutes/)
    expect(() => parseUpgrades([{ ...good, effects: { windScale: 0 } }])).toThrow(/windScale/)
  })
})

describe('offers and buying', () => {
  it('offers by rover stop', () => {
    const pad = campaign()
    expect(offeredUpgrades(pad).map((def) => def.id)).toEqual(['battery-1', 'antenna-1', 'legs-1'])
    expect(upcomingUpgrades(pad).map((def) => def.id)).toContain('solar-1')
    const silt = campaign({ rover: atStop(1) })
    expect(offeredUpgrades(silt).map((def) => def.id)).toEqual([
      'battery-1',
      'antenna-1',
      'legs-1',
      'solar-1',
      'rotors-1',
      'coating-1',
      'blades-tough',
    ])
    expect(upcomingUpgrades(silt).map((def) => def.id)).toEqual(['rotors-long', 'gyro-1'])
  })

  it('the workshop shows only what is on offer and not yet installed', () => {
    const c = campaign({ owned: ['antenna-1'] })
    expect(availableUpgrades(c).map((def) => def.id)).toEqual(['battery-1', 'legs-1'])
  })

  it('names what a newly reached stop offers', () => {
    expect(newlyOffered(0, 1).map((def) => def.id)).toEqual(['solar-1', 'rotors-1', 'coating-1', 'blades-tough'])
    expect(newlyOffered(1, 1)).toEqual([])
    expect(upgradeNews(1, 2)).toBe(' New upgrade at the rover workshop: Long blades.')
    expect(upgradeNews(5, 6)).toBe(' New upgrade at the rover workshop: Gust damper.')
    expect(upgradeNews(1, 1)).toBe('')
  })

  it('spends Insight, installs, and says so', () => {
    const before = campaign({ insight: cost('battery-1') + 10 })
    const after = buyUpgrade(before, 'battery-1')
    expect(after.insight).toBe(10)
    expect(after.owned).toEqual(['battery-1'])
    expect(after.notice).toMatch(/Battery I installed/)
    expect(after.noticeId).toBe(before.noticeId + 1)
  })

  it('refuses without enough Insight', () => {
    const poor = campaign({ insight: cost('battery-1') - 1 })
    expect(buyCheck(poor, 'battery-1')).toBe('insight')
    const after = buyUpgrade(poor, 'battery-1')
    expect(after.insight).toBe(poor.insight)
    expect(after.owned).toEqual([])
    expect(after.notice).toMatch(new RegExp(`needs ${cost('battery-1')} Insight`))
  })

  it('refuses one not offered yet', () => {
    const rich = campaign({ insight: 100 })
    expect(buyCheck(rich, 'solar-1')).toBe('not-offered')
    expect(buyUpgrade(rich, 'solar-1').owned).toEqual([])
    expect(buyCheck({ ...rich, rover: atStop(1) }, 'solar-1')).toBe('ok')
  })

  it('refuses one already owned, and unknown ids', () => {
    const owned = campaign({ insight: 100, owned: ['antenna-1'] })
    expect(buyCheck(owned, 'antenna-1')).toBe('owned')
    expect(buyUpgrade(owned, 'antenna-1').insight).toBe(100)
    expect(buyCheck(owned, 'nope')).toBe('unknown')
  })

  it('keeps the stored charge when the pack grows', () => {
    const half = campaign({ insight: cost('battery-1'), batteryWh: powerTuning.capacityWh / 2 })
    const after = buyUpgrade(half, 'battery-1')
    expect(after.batteryWh).toBe(half.batteryWh)
    expect(powerFor(after).capacityWh).toBeGreaterThan(powerTuning.capacityWh)
  })

  it('installing takes Percy a few minutes: paid at once, fitted at the end', () => {
    const start = campaign({ insight: cost('battery-1') + 20, rover: atStop(0) })
    const begun = beginInstall(start, 'battery-1')
    expect(begun.ok).toBe(true)
    expect(begun.campaign.insight).toBe(20)
    expect(begun.campaign.owned).toEqual([])
    expect(begun.campaign.notice).toMatch(/fitting Battery I/)
    const run = planInstall(begun.campaign, 'battery-1')!
    expect(run.goal).toBe('install')
    expect(run.seconds).toBe(def('battery-1').installMinutes * 60)
    const halfway = run.seconds / 2
    const half = sleepStep(begun.campaign, run, halfway, 4)
    expect(half.done).toBe(false)
    expect(half.campaign.owned).toEqual([])
    expect(half.campaign.absSeconds).toBeCloseTo(start.absSeconds + halfway)
    const end = sleepStep(half.campaign, half.run, run.seconds * 4, 4)
    expect(end.done).toBe(true)
    expect(end.campaign.absSeconds).toBeCloseTo(start.absSeconds + run.seconds)
    const woken = wakeFromSleep(end.campaign, end.run, 4)
    expect(woken.owned).toEqual(['battery-1'])
    expect(woken.notice).toMatch(/^Battery I installed\./)
  })

  it('Percy stays put while it fits an upgrade', () => {
    const rolling = campaign({ insight: cost('legs-1'), rover: { distance: 10, stop: 0 } })
    const begun = beginInstall(rolling, 'legs-1').campaign
    const run = planInstall(begun, 'legs-1')!
    // Late morning, inside the drive window: a plain sleep would roll the rover on.
    const end = sleepStep(begun, run, run.seconds, 4)
    expect(end.campaign.rover.distance).toBe(rolling.rover.distance)
  })

  it('refuses to start an install it cannot pay for', () => {
    const poor = beginInstall(campaign({ insight: cost('battery-1') - 1 }), 'battery-1')
    expect(poor.ok).toBe(false)
    expect(poor.campaign.insight).toBe(cost('battery-1') - 1)
  })

  it('maps owned ids to model parts', () => {
    expect([...ownedParts(['rotors-1', 'battery-1', 'bogus'])].sort()).toEqual(['battery', 'rotors'])
  })
})

describe('derived configs', () => {
  it('leaves the base configs alone with nothing owned', () => {
    expect(powerConfigFor([])).toEqual(powerTuning)
    expect(radioConfigFor([])).toEqual(radioTuning)
    expect(flightConfigFor(flightTuning, [])).toBe(flightTuning)
  })

  it('Battery I: bigger pack, heavier craft', () => {
    expect(powerConfigFor(['battery-1']).capacityWh).toBeGreaterThan(powerTuning.capacityWh)
    const heavy = flightConfigFor(flightTuning, ['battery-1'])
    expect(heavy.mass).toBeGreaterThan(flightTuning.mass)
    const ratio = heavy.mass / flightTuning.mass
    expect(heavy.thrustToWeight).toBeCloseTo(flightTuning.thrustToWeight / ratio)
    expect(heavy.hoverPowerWatts).toBeCloseTo(flightTuning.hoverPowerWatts * ratio ** 1.5)
    // Same rotors: full thrust and full-rotor power do not change with mass alone.
    expect(thrustNewtons(1, 50, heavy)).toBeCloseTo(thrustNewtons(1, 50, flightTuning))
    expect(rotorPowerWatts(1, heavy)).toBeCloseTo(rotorPowerWatts(1, flightTuning))
    expect(heavy.maxTilt).toBeLessThanOrEqual(Math.acos(1 / heavy.thrustToWeight) + 1e-9)
  })

  it('Antenna I: longer range, faster link', () => {
    const radio = radioConfigFor(['antenna-1'])
    expect(radio.maxRangeMetres).toBeGreaterThan(radioTuning.maxRangeMetres)
    const between = (radio.maxRangeMetres + radioTuning.maxRangeMetres) / 2
    expect(linkBytesPerSecond(between, radio)).toBeGreaterThan(0)
    expect(linkBytesPerSecond(between, radioTuning)).toBe(0)
    for (const d of [4, 50, 200]) {
      expect(linkBytesPerSecond(d, radio)).toBeGreaterThan(linkBytesPerSecond(d, radioTuning))
    }
  })

  it('Solar I: a bigger panel', () => {
    expect(powerConfigFor(['solar-1']).panelPeakWatts).toBeGreaterThan(powerTuning.panelPeakWatts)
  })

  it('Rotors I: less hover power and more thrust', () => {
    const rotors = flightConfigFor(flightTuning, ['rotors-1'])
    expect(rotors.hoverPowerWatts).toBeLessThan(flightTuning.hoverPowerWatts)
    expect(rotors.thrustToWeight).toBeGreaterThan(flightTuning.thrustToWeight)
    // Together with the battery the craft still climbs better than stock and hovers cheaper.
    const both = flightConfigFor(flightTuning, ['battery-1', 'rotors-1'])
    expect(both.thrustToWeight).toBeGreaterThan(flightTuning.thrustToWeight)
    expect(both.hoverPowerWatts).toBeLessThan(flightTuning.hoverPowerWatts)
  })

  it('caches by owned list', () => {
    const a = flightConfigFor(flightTuning, ['battery-1'])
    expect(flightConfigFor(flightTuning, ['battery-1'])).toBe(a)
  })

  it('Sturdy legs: survive a firmer touchdown', () => {
    const legs = flightConfigFor(flightTuning, ['legs-1'])
    expect(legs.hardLandingSpeed).toBeGreaterThan(flightTuning.hardLandingSpeed)
    expect(legs.legBreakImpulse).toBeGreaterThan(flightTuning.legBreakImpulse)
  })

  it('Carbon blade edges: tougher rotors', () => {
    expect(flightConfigFor(flightTuning, ['blades-tough']).bladeToughness).toBeGreaterThan(1)
    expect(flightConfigFor(flightTuning, []).bladeToughness ?? 1).toBe(1)
  })

  it('Long blades: more lift, cheaper hover, even with the weight', () => {
    const long = flightConfigFor(flightTuning, ['rotors-long'])
    expect(long.thrustToWeight).toBeGreaterThan(flightTuning.thrustToWeight)
    expect(long.hoverPowerWatts).toBeLessThan(flightTuning.hoverPowerWatts)
  })

  it('Dust-shedding coat and Gust damper', () => {
    expect(dustConfigFor(['coating-1']).perSecond).toBeLessThan(dustTuning.perSecond)
    expect(dustConfigFor([])).toBe(dustTuning)
    expect(windScaleFor(['gyro-1'])).toBeLessThan(1)
    expect(windScaleFor([])).toBe(1)
    const c = campaign({ owned: ['coating-1'] })
    const coated = stepCampaign(c, { dt: 30, drawWatts: 0, roverDistance: 4, agl: 1, rotorSpeed: 0.9 })
    const bare = stepCampaign(campaign(), { dt: 30, drawWatts: 0, roverDistance: 4, agl: 1, rotorSpeed: 0.9 })
    expect(coated.panelDust).toBeLessThan(bare.panelDust)
  })

  it('every content upgrade has at least one effect', () => {
    for (const def of upgrades) expect(Object.keys(def.effects).length).toBeGreaterThan(0)
  })
})

describe('workshop stats', () => {
  it('stock Ginny', () => {
    const stock = craftStats([])
    expect(stock.massKg).toBeCloseTo(flightTuning.mass)
    expect(stock.capacityWh).toBe(powerTuning.capacityWh)
    expect(stock.peakUploadKbps).toBeCloseTo((radioTuning.nearBytesPerSecond * 8) / 1000)
    expect(stock.hoverSeconds).toBeCloseTo((powerTuning.capacityWh * 3600) / flightTuning.hoverPowerWatts)
  })

  it('Antenna I shows peak upload in kbps and range', () => {
    const changes = statChanges([], 'antenna-1')
    expect(changes.map((change) => change.key)).toEqual(['peakUploadKbps', 'radioRangeMetres'])
    expect(changes[0]).toMatchObject({ improves: true })
    expect(changes[0]?.from).toMatch(/ kbps$/)
    expect(changes[1]).toMatchObject({ from: `${radioTuning.maxRangeMetres} m`, improves: true })
  })

  it('Battery I lists the gain first and the weight it costs last', () => {
    const changes = statChanges([], 'battery-1')
    expect(changes[0]?.key).toBe('capacityWh')
    expect(changes.some((change) => change.key === 'hoverSeconds' && change.improves)).toBe(true)
    const mass = changes.find((change) => change.key === 'massKg')
    expect(mass).toMatchObject({ from: `${flightTuning.mass.toFixed(2)} kg`, improves: false })
    expect(changes[changes.length - 1]?.improves).toBe(false)
  })

  it('changes build on what is already owned', () => {
    const changes = statChanges(['battery-1'], 'legs-1')
    const withBattery = flightConfigFor(flightTuning, ['battery-1']).mass
    expect(changes.find((change) => change.key === 'massKg')).toMatchObject({ from: `${withBattery.toFixed(2)} kg` })
  })
})

describe('panel dust', () => {
  it('builds only near the ground with the rotors turning', () => {
    expect(stepDust(0, 10, 1, 0)).toBe(0)
    expect(stepDust(0, 10, dustTuning.height + 0.5, 1)).toBe(0)
    const low = stepDust(0, 10, 0.5, 0.9)
    const higher = stepDust(0, 10, 2.5, 0.9)
    expect(low).toBeGreaterThan(higher)
    expect(higher).toBeGreaterThan(0)
  })

  it('saturates below 1 and matches small steps', () => {
    let small = 0
    for (let i = 0; i < 600; i += 1) small = stepDust(small, 1 / 60, 1, 1)
    expect(stepDust(0, 10, 1, 1)).toBeCloseTo(small, 6)
    expect(stepDust(0.5, 1e6, 0, 1)).toBeLessThanOrEqual(1)
  })

  it('stepCampaign accumulates dust from the tick', () => {
    const c = campaign()
    const hovering = stepCampaign(c, { dt: 5, drawWatts: 0, roverDistance: 4, agl: 1, rotorSpeed: 0.9 })
    expect(hovering.panelDust).toBeGreaterThan(0)
    const high = stepCampaign(c, { dt: 5, drawWatts: 0, roverDistance: 4, agl: 20, rotorSpeed: 0.9 })
    expect(high.panelDust).toBe(0)
    const noInfo = stepCampaign(c, { dt: 5, drawWatts: 0, roverDistance: 4 })
    expect(noInfo.panelDust).toBe(0)
  })

  it('dust slows charging', () => {
    expect(panelFactor(0)).toBe(1)
    expect(panelFactor(1)).toBeCloseTo(1 - dustTuning.panelLoss)
    const clean = waitSeconds(campaign({ batteryWh: 2 }), 3600, 4)
    const dusty = waitSeconds(campaign({ batteryWh: 2, panelDust: 0.5 }), 3600, 4)
    expect(clean.batteryWh).toBeGreaterThan(2)
    expect(dusty.batteryWh).toBeGreaterThan(2)
    expect(dusty.batteryWh).toBeLessThan(clean.batteryWh)
  })

  it('cleaning resets dust at once, without skipping time', () => {
    const dusty = campaign({ panelDust: 0.4, batteryWh: 4 })
    const cleaned = cleanPanel(dusty)
    expect(cleaned.panelDust).toBe(0)
    expect(cleaned.absSeconds).toBe(dusty.absSeconds)
    expect(cleaned.notice).toBe(dusty.notice)
    const already = cleanPanel(campaign())
    expect(already.absSeconds).toBe(campaign().absSeconds)
    expect(already.notice).toMatch(/already clean/)
  })

  it('does not charge or send with the rotors turning, even on the ground', () => {
    const midday = campaign({ batteryWh: 4 })
    const idle = stepCampaign(midday, { dt: 60, drawWatts: 0, roverDistance: 4, rotorSpeed: 0, agl: 0, grounded: true })
    const spinning = stepCampaign(midday, { dt: 60, drawWatts: 0, roverDistance: 4, rotorSpeed: 0.2, agl: 0, grounded: true })
    expect(idle.batteryWh).toBeGreaterThan(4)
    expect(spinning.batteryWh).toBeLessThanOrEqual(4)
  })

  it('a bigger battery charges past the stock capacity', () => {
    const owned = campaign({ owned: ['battery-1'], batteryWh: powerTuning.capacityWh - 0.1 })
    const after = waitSeconds(owned, 3 * 3600, 4)
    expect(after.batteryWh).toBeGreaterThan(powerTuning.capacityWh)
  })
})
