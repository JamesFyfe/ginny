import { describe, expect, it } from 'vitest'
import { campaignTuning, dustTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { radioTuning } from '../config/radio.ts'
import { timeTuning } from '../config/time.ts'
import { sleepPlaySeconds } from '../state/campaign.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { sites } from '../config/sites.ts'
import { plan, routeStops } from '../config/map.ts'
import { terrainHeight } from './terrain.ts'
import { roverRange } from './roverRange.ts'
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
import {
  createFlightState,
  flightFixedDt,
  flightPowerWatts,
  rotorPowerWatts,
  simulateFlight,
  stepFlight,
  thrustNewtons,
  type FlightInput,
} from './flight.ts'
import { fullBattery, stepBattery } from './power.ts'
import { linkBytesPerSecond } from './transfer.ts'
import { missions } from './mission.ts'
import {
  availableUpgrades,
  beginInstall,
  buyCheck,
  buyUpgrade,
  carryCapacityFor,
  craftStats,
  hasLandingLight,
  instrumentsFor,
  materialIds,
  materialName,
  partLevels,
  percyChargeFor,
  maxZoomFor,
  hasMineralFilter,
  toolsFor,
  dustConfigFor,
  flightConfigFor,
  newlyOffered,
  normalizeOwned,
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

/** Percy's store with what the Extra battery pack uses. */
const sand = { 'basalt-sand': 1 }

/** Content values read from upgrades.json, so retuning an upgrade does not break these. */
const def = (id: string) => upgrades.find((upgrade) => upgrade.id === id)!
const cost = (id: string) => def(id).cost

describe('upgrade content', () => {
  it('restores the corresponding parts from older saves without counting any twice', () => {
    const restored = normalizeOwned([
      'scoop-1', 'battery-1', 'battery-2', 'battery-3', 'antenna-1', 'antenna-2',
      'solar-1', 'solar-2', 'charge-1', 'charge-2', 'rotors-2', 'battery-pack',
    ])
    expect(restored).toEqual([
      'scoop-1', 'battery-pack', 'battery-dense', 'battery-deep', 'antenna-mast', 'antenna-power',
      'solar-wide', 'solar-grade', 'charge-lead', 'charge-converter', 'rotors-motors',
    ])
    expect(normalizeOwned(restored)).toEqual(restored)
  })

  it('rejects malformed entries', () => {
    const good = {
      id: 'x',
      name: 'X',
      part: 'battery',
      description: 'd',
      cost: 1,
      stop: 0,
      effects: { capacityWh: 20 },
    }
    expect(parseUpgrades([good])).toHaveLength(1)
    expect(() => parseUpgrades({})).toThrow(/array/)
    expect(() => parseUpgrades([{ ...good, cost: '1' }])).toThrow(/cost/)
    expect(() => parseUpgrades([{ ...good, part: 'wings' }])).toThrow(/part/)
    expect(() => parseUpgrades([{ ...good, effects: { warp: 2 } }])).toThrow(/unknown effect/)
    expect(() => parseUpgrades([{ ...good, effects: { thrustScale: 0 } }])).toThrow(/thrustScale/)
    expect(() => parseUpgrades([good, good])).toThrow(/duplicate/)
    expect(() => parseUpgrades([{ ...good, effects: { windScale: 0 } }])).toThrow(/windScale/)
  })
})

describe('offers and buying', () => {
  it('offers by rover stop, only a few at a time early on', () => {
    const pad = campaign()
    expect(offeredUpgrades(pad).map((def) => def.id)).toEqual(['scoop-1', 'backup-cell'])
    expect(upcomingUpgrades(pad).map((def) => def.id)).toContain('battery-pack')
    const silt = campaign({ rover: atStop(1) })
    const siltIds = ['scoop-1', 'backup-cell', 'legs-thick', 'battery-pack', 'scanner-1', 'motor-tune', 'radio-lna']
    expect(offeredUpgrades(silt).map((def) => def.id)).toEqual(siltIds)
    const knolls = campaign({ rover: atStop(2) })
    expect(offeredUpgrades(knolls).map((def) => def.id)).toEqual([...siltIds, 'rack-1', 'antenna-mast', 'panel-wiper', 'camera-tele'])
  })

  it('the workshop shows only what is on offer and not yet installed', () => {
    const c = campaign({ owned: ['antenna-mast'], rover: atStop(2) })
    expect(availableUpgrades(c).map((def) => def.id)).toEqual([
      'scoop-1',
      'backup-cell',
      'legs-thick',
      'battery-pack',
      'scanner-1',
      'motor-tune',
      'radio-lna',
      'rack-1',
      'panel-wiper',
      'camera-tele',
    ])
  })

  it('names what a newly reached stop offers', () => {
    expect(newlyOffered(0, 1).map((def) => def.id)).toEqual(['legs-thick', 'battery-pack', 'scanner-1', 'motor-tune', 'radio-lna'])
    expect(newlyOffered(1, 1)).toEqual([])
    expect(upgradeNews(0, 1)).toBe(
      ' New upgrades at the rover workshop: Thicker legs, Extra battery pack, Resource scanner I, Motor tune and Low-noise amplifier.',
    )
    expect(upgradeNews(5, 6)).toBe(
      ' New upgrades at the rover workshop: Stronger transmitter, Charge converter, Gust damper, Landing light and Multispectral filter.',
    )
    expect(upgradeNews(8, 9)).toBe(' New upgrade at the rover workshop: Battery heater.')
    expect(upgradeNews(1, 1)).toBe('')
  })

  it('spends Insight and installs, without an update: the player did it', () => {
    const before = campaign({ insight: cost('battery-pack') + 10, rover: atStop(1), store: { 'basalt-sand': 2 } })
    const after = buyUpgrade(before, 'battery-pack')
    expect(after.insight).toBe(10)
    expect(after.owned).toEqual(['battery-pack'])
    expect(after.store).toEqual({ 'basalt-sand': 1 })
    expect(after.noticeId).toBe(before.noticeId)
  })

  it('refuses without enough Insight', () => {
    const poor = campaign({ insight: cost('battery-pack') - 1, rover: atStop(1) })
    expect(buyCheck(poor, 'battery-pack')).toBe('insight')
    const after = buyUpgrade(poor, 'battery-pack')
    expect(after.insight).toBe(poor.insight)
    expect(after.owned).toEqual([])
    expect(after.hint).toMatch(new RegExp(`needs ${cost('battery-pack')} Insight`))
  })

  it('refuses one not offered yet', () => {
    const rich = campaign({ insight: 100 })
    expect(buyCheck(rich, 'battery-pack')).toBe('not-offered')
    expect(buyUpgrade(rich, 'battery-pack').owned).toEqual([])
    expect(buyCheck({ ...rich, rover: atStop(1), store: sand }, 'battery-pack')).toBe('ok')
  })

  it('the drill waits on the scoop', () => {
    const ready = campaign({ insight: 200, rover: atStop(3), store: { hematite: 1 } })
    expect(buyCheck(ready, 'sampler-1')).toBe('prerequisite')
    expect(availableUpgrades(ready).map((def) => def.id)).not.toContain('sampler-1')
    const withScoop = { ...ready, owned: ['scoop-1'] }
    expect(buyCheck(withScoop, 'sampler-1')).toBe('ok')
    expect(availableUpgrades(withScoop).map((def) => def.id)).toContain('sampler-1')
  })

  it('Camera II does not wait on a Camera I', () => {
    const ready = campaign({ insight: 200, rover: atStop(5), store: { 'spherule-glass': 1, carbonate: 1 } })
    expect(buyCheck(ready, 'camera-2')).toBe('ok')
  })

  it('refuses one already owned, and unknown ids', () => {
    const owned = campaign({ insight: 100, owned: ['antenna-mast'], rover: atStop(2) })
    expect(buyCheck(owned, 'antenna-mast')).toBe('owned')
    expect(buyUpgrade(owned, 'antenna-mast').insight).toBe(100)
    expect(buyCheck(owned, 'nope')).toBe('unknown')
  })

  it('keeps the stored charge when the pack grows', () => {
    const half = campaign({
      insight: cost('battery-pack'),
      batteryWh: powerTuning.capacityWh / 2,
      rover: atStop(1),
      store: sand,
    })
    const after = buyUpgrade(half, 'battery-pack')
    expect(after.batteryWh).toBe(half.batteryWh)
    expect(powerFor(after).capacityWh).toBeGreaterThan(powerTuning.capacityWh)
  })

  it('installing takes Percy a few seconds at the normal clock: paid at once, fitted at the end, no update', () => {
    const start = campaign({ insight: cost('battery-pack') + 20, rover: atStop(1), store: sand })
    const begun = beginInstall(start, 'battery-pack')
    expect(begun.ok).toBe(true)
    expect(begun.campaign.insight).toBe(20)
    expect(begun.campaign.owned).toEqual([])
    expect(begun.campaign.noticeId).toBe(start.noticeId)
    const run = planInstall(begun.campaign, 'battery-pack')!
    expect(run.goal).toBe('install')
    expect(run.seconds).toBe(campaignTuning.installSeconds * timeTuning.clockRate)
    expect(sleepPlaySeconds(run.seconds, 'install')).toBeCloseTo(campaignTuning.installSeconds)
    const halfway = run.seconds / 2
    const half = sleepStep(begun.campaign, run, halfway, 4)
    expect(half.done).toBe(false)
    expect(half.campaign.owned).toEqual([])
    expect(half.campaign.absSeconds).toBeCloseTo(start.absSeconds + halfway)
    const end = sleepStep(half.campaign, half.run, run.seconds * 4, 4)
    expect(end.done).toBe(true)
    expect(end.campaign.absSeconds).toBeCloseTo(start.absSeconds + run.seconds)
    const woken = wakeFromSleep(end.campaign, end.run, 4)
    expect(woken.owned).toEqual(['battery-pack'])
    expect(woken.noticeId).toBe(end.campaign.noticeId)
  })

  it('Percy stays put while it fits an upgrade', () => {
    const rolling = campaign({
      insight: cost('legs-thick'),
      rover: { distance: 10, stop: 1 },
      store: { 'basalt-sand': 1 },
    })
    const begun = beginInstall(rolling, 'legs-thick').campaign
    const run = planInstall(begun, 'legs-thick')!
    const end = sleepStep(begun, run, run.seconds, 4)
    expect(end.campaign.rover.distance).toBe(rolling.rover.distance)
  })

  it('refuses to start an install it cannot pay for', () => {
    const poor = beginInstall(campaign({ insight: cost('battery-pack') - 1 }), 'battery-pack')
    expect(poor.ok).toBe(false)
    expect(poor.campaign.insight).toBe(cost('battery-pack') - 1)
  })

  it('maps owned ids to model parts', () => {
    expect([...ownedParts(['rotors-1', 'battery-pack', 'bogus'])].sort()).toEqual(['battery', 'rotors'])
  })

  it('the pad pays for the scoop', () => {
    const padInsight = missions.filter((mission) => mission.stop === 0).reduce((sum, mission) => sum + mission.insight, 0)
    expect(padInsight).toBeGreaterThanOrEqual(def('scoop-1').cost)
  })

  it('keeps pad, Silt Flats and Knolls prices in the early Insight range, with several choices to spend on', () => {
    const early = upgrades.filter((item) => item.stop <= 2)
    for (const upgrade of early) {
      expect(upgrade.cost, upgrade.id).toBeGreaterThanOrEqual(5)
      expect(upgrade.cost, upgrade.id).toBeLessThanOrEqual(25)
    }
    expect(early.length).toBeGreaterThanOrEqual(8)
    // Several need no material at all, so Insight from the first missions has somewhere to go.
    expect(early.filter((upgrade) => !upgrade.materials && upgrade.id !== 'scoop-1').length).toBeGreaterThanOrEqual(3)
    // A player finishing the Knolls with about 100 Insight still has well over that to spend.
    expect(early.reduce((sum, upgrade) => sum + upgrade.cost, 0)).toBeGreaterThan(150)
  })
})

describe('derived configs', () => {
  it('leaves the base configs alone with nothing owned', () => {
    expect(powerConfigFor([])).toEqual(powerTuning)
    expect(radioConfigFor([])).toEqual(radioTuning)
    expect(flightConfigFor(flightTuning, [])).toBe(flightTuning)
  })

  it('Extra battery pack: bigger pack, heavier craft', () => {
    expect(powerConfigFor(['battery-pack']).capacityWh).toBeGreaterThan(powerTuning.capacityWh)
    const heavy = flightConfigFor(flightTuning, ['battery-pack'])
    expect(heavy.mass).toBeGreaterThan(flightTuning.mass)
    const ratio = heavy.mass / flightTuning.mass
    expect(heavy.thrustToWeight).toBeCloseTo(flightTuning.thrustToWeight / ratio)
    expect(heavy.hoverPowerWatts).toBeCloseTo(flightTuning.hoverPowerWatts * ratio ** 1.5)
    expect(thrustNewtons(1, 50, heavy)).toBeCloseTo(thrustNewtons(1, 50, flightTuning))
    expect(rotorPowerWatts(1, heavy)).toBeCloseTo(rotorPowerWatts(1, flightTuning))
    expect(heavy.maxTilt).toBeLessThanOrEqual(Math.acos(1 / heavy.thrustToWeight) + 1e-9)
  })

  it('Bigger mast: longer range', () => {
    const radio = radioConfigFor(['antenna-mast'])
    expect(radio.maxRangeMetres).toBeGreaterThan(radioTuning.maxRangeMetres)
    const between = (radio.maxRangeMetres + radioTuning.maxRangeMetres) / 2
    expect(linkBytesPerSecond(between, radio)).toBeGreaterThan(0)
    expect(linkBytesPerSecond(between, radioTuning)).toBe(0)
  })

  it('Stronger transmitter: faster link, holds up further out', () => {
    const radio = radioConfigFor(['antenna-power'])
    expect(radio.nearBytesPerSecond).toBeGreaterThan(radioTuning.nearBytesPerSecond)
    expect(radio.falloffMetres).toBeGreaterThan(radioTuning.falloffMetres)
    for (const d of [4, 50, 200]) {
      expect(linkBytesPerSecond(d, radio)).toBeGreaterThan(linkBytesPerSecond(d, radioTuning))
    }
  })

  it('Wider cells: a bigger panel', () => {
    expect(powerConfigFor(['solar-wide']).panelPeakWatts).toBeGreaterThan(powerTuning.panelPeakWatts)
  })

  it('Efficient blades: less hover power and more thrust', () => {
    const rotors = flightConfigFor(flightTuning, ['rotors-1'])
    expect(rotors.hoverPowerWatts).toBeLessThan(flightTuning.hoverPowerWatts)
    expect(rotors.thrustToWeight).toBeGreaterThan(flightTuning.thrustToWeight)
    const both = flightConfigFor(flightTuning, ['battery-pack', 'rotors-1'])
    expect(both.thrustToWeight).toBeGreaterThan(flightTuning.thrustToWeight)
    expect(both.hoverPowerWatts).toBeLessThan(flightTuning.hoverPowerWatts)
  })

  it('caches by owned list', () => {
    const a = flightConfigFor(flightTuning, ['battery-pack'])
    expect(flightConfigFor(flightTuning, ['battery-pack'])).toBe(a)
  })

  it('Sturdy legs: survive a firmer touchdown', () => {
    const legs = flightConfigFor(flightTuning, ['legs-1'])
    expect(legs.hardLandingSpeed).toBeGreaterThan(flightTuning.hardLandingSpeed)
    expect(legs.legBreakImpulse).toBeGreaterThan(flightTuning.legBreakImpulse)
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

  it('Bigger mast shows range; Stronger transmitter shows peak upload', () => {
    const mast = statChanges([], 'antenna-mast')
    expect(mast.some((change) => change.key === 'radioRangeMetres' && change.improves)).toBe(true)
    const radio = statChanges([], 'antenna-power')
    expect(radio.some((change) => change.key === 'peakUploadKbps' && change.improves)).toBe(true)
    expect(radio[0]?.from).toMatch(/ kbps$/)
  })

  it('Extra battery pack lists the gain first and the weight it costs last', () => {
    const changes = statChanges([], 'battery-pack')
    expect(changes[0]?.key).toBe('capacityWh')
    expect(changes.some((change) => change.key === 'hoverSeconds' && change.improves)).toBe(true)
    const mass = changes.find((change) => change.key === 'massKg')
    expect(mass).toMatchObject({ from: `${flightTuning.mass.toFixed(2)} kg`, improves: false })
    expect(changes[changes.length - 1]?.improves).toBe(false)
  })

  it('changes build on what is already owned', () => {
    const changes = statChanges(['battery-pack'], 'legs-1')
    const withBattery = flightConfigFor(flightTuning, ['battery-pack']).mass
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
    const clean = waitSeconds(campaign({ batteryWh: 2 }), 3600, 100)
    const dusty = waitSeconds(campaign({ batteryWh: 2, panelDust: 0.5 }), 3600, 100)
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
    expect(already.hint).toMatch(/already clean/)
  })

  it('does not charge or send with the rotors turning, even on the ground', () => {
    const midday = campaign({ batteryWh: 4 })
    const idle = stepCampaign(midday, { dt: 60, drawWatts: 0, roverDistance: 4, rotorSpeed: 0, agl: 0, grounded: true })
    const spinning = stepCampaign(midday, { dt: 60, drawWatts: 0, roverDistance: 4, rotorSpeed: 0.2, agl: 0, grounded: true })
    expect(idle.batteryWh).toBeGreaterThan(4)
    expect(spinning.batteryWh).toBeLessThanOrEqual(4)
  })

  it('a bigger battery charges past the stock capacity', () => {
    const owned = campaign({ owned: ['battery-pack'], batteryWh: powerTuning.capacityWh - 0.1 })
    const after = waitSeconds(owned, 3 * 3600, 4)
    expect(after.batteryWh).toBeGreaterThan(powerTuning.capacityWh)
  })
})

const parts: [id: string, stop: number, cost: number, materials?: Record<string, number>][] = [
  ['scoop-1', 0, 10],
  ['backup-cell', 0, 15],
  ['legs-thick', 1, 20, { 'basalt-sand': 1 }],
  ['battery-pack', 1, 15, { 'basalt-sand': 1 }],
  ['scanner-1', 1, 20],
  ['motor-tune', 1, 25],
  ['radio-lna', 1, 14],
  ['rack-1', 2, 12, { 'basalt-sand': 2 }],
  ['antenna-mast', 2, 10, { 'spherule-glass': 1 }],
  ['panel-wiper', 2, 16],
  ['camera-tele', 2, 22, { 'spherule-glass': 1 }],
  ['legs-1', 3, 45, { 'river-pebbles': 1 }],
  ['rotors-1', 3, 45, { 'olivine-sand': 1 }],
  ['coating-1', 3, 25, { clay: 1 }],
  ['battery-dense', 3, 50, { hematite: 1 }],
  ['sampler-1', 3, 40, { hematite: 1 }],
  ['solar-wide', 4, 35, { 'spherule-glass': 2 }],
  ['charge-lead', 4, 35, { magnetite: 1 }],
  ['scanner-2', 4, 40, { magnetite: 1 }],
  ['spectrometer', 4, 50, { clay: 1 }],
  ['rotors-long', 5, 70, { 'olivine-sand': 2 }],
  ['camera-2', 5, 40, { 'spherule-glass': 1, carbonate: 1 }],
  ['rotors-motors', 5, 60, { magnetite: 2 }],
  ['antenna-power', 6, 70, { gypsum: 1 }],
  ['charge-converter', 6, 60, { magnetite: 2 }],
  ['gyro-1', 6, 50, { hematite: 1 }],
  ['light-1', 6, 50, { opal: 1 }],
  ['filter-1', 6, 45, { gypsum: 1 }],
  ['solar-grade', 7, 60, { opal: 2 }],
  ['scanner-3', 7, 60, { gypsum: 1 }],
  ['battery-deep', 8, 90, { opal: 1, 'olivine-sand': 1 }],
  ['radar-1', 8, 80, { opal: 1 }],
  ['heater-1', 9, 60, { ice: 1 }],
]

describe('the upgrade list', () => {
  it('has every upgrade with its stop, cost and materials', () => {
    // Other upgrades (the backup cell) are checked in their own tests.
    const listed = new Set(parts.map(([id]) => id))
    expect(upgrades.filter((def) => listed.has(def.id)).map((def) => [def.id, def.stop, def.cost, def.materials])).toEqual(
      parts.map(([id, stop, cost, materials]) => [id, stop, cost, materials]),
    )
  })

  it('lists stops in order, so the workshop reads down the list', () => {
    const stops = upgrades.map((def) => def.stop)
    expect(stops).toEqual([...stops].sort((a, b) => a - b))
  })

  it('names every material, and keeps amounts small', () => {
    expect(materialIds).toHaveLength(11)
    for (const id of materialIds) expect(upgrades.some((part) => part.materials?.[id]), id).toBe(true)
    for (const def of upgrades) {
      for (const [id, count] of Object.entries(def.materials ?? {})) {
        expect(materialIds, def.id).toContain(id)
        expect(materialName(id)).not.toBe(id)
        expect(count, `${def.id} ${id}`).toBeLessThanOrEqual(2)
      }
      expect(Object.values(def.materials ?? {}).reduce((a, b) => a + b, 0), def.id).toBeLessThanOrEqual(2)
    }
  })

  it('needs no material for the scoop, and a material for every upgrade from the Quarry on', () => {
    expect(def('scoop-1').materials).toBeUndefined()
    for (const upgrade of upgrades) if (upgrade.stop >= 3) expect(upgrade.materials, upgrade.id).toBeDefined()
  })

  it('refuses a buy without its materials, and uses them up once bought', () => {
    const rich = campaign({ insight: 1000, rover: atStop(5), store: { magnetite: 1 } })
    expect(buyCheck(rich, 'rotors-motors')).toBe('material')
    const refused = buyUpgrade(rich, 'rotors-motors')
    expect(refused.owned).toEqual([])
    expect(refused.insight).toBe(1000)
    expect(refused.store).toEqual({ magnetite: 1 })
    expect(refused.hint).toMatch(/2 Magnetite sand/)
    const stocked = { ...rich, store: { magnetite: 3, hematite: 1 } }
    expect(buyCheck(stocked, 'rotors-motors')).toBe('ok')
    const once = buyUpgrade(stocked, 'rotors-motors')
    expect(once.owned).toEqual(['rotors-motors'])
    expect(once.store).toEqual({ magnetite: 1, hematite: 1 })
    expect(buyCheck({ ...once, rover: atStop(6) }, 'charge-converter')).toBe('material')
    expect(buyCheck({ ...rich, insight: 0 }, 'rotors-motors')).toBe('insight')
  })

  it("the Sample rack raises Percy's store from 8 to 10 units", () => {
    expect(craftStats([]).storeSlots).toBe(8)
    expect(craftStats(['rack-1']).storeSlots).toBe(10)
    expect(statChanges([], 'rack-1').map((change) => change.key)).toEqual(['storeSlots'])
  })
})

describe('stacking parts', () => {
  it('battery packs add watt-hours, and mass always adds', () => {
    expect(powerConfigFor(['battery-pack']).capacityWh).toBe(13)
    expect(powerConfigFor(['battery-dense']).capacityWh).toBe(14)
    expect(powerConfigFor(['battery-pack', 'battery-dense']).capacityWh).toBe(17)
    expect(powerConfigFor(['battery-pack', 'battery-dense', 'battery-deep']).capacityWh).toBe(21)
    const two = flightConfigFor(flightTuning, ['battery-pack', 'battery-dense']).mass
    const three = flightConfigFor(flightTuning, ['battery-pack', 'battery-dense', 'battery-deep']).mass
    expect(two).toBeGreaterThan(flightConfigFor(flightTuning, ['battery-pack']).mass)
    expect(three).toBeGreaterThan(two)
    expect(flightConfigFor(flightTuning, ['battery-dense']).mass).toBeLessThan(
      flightConfigFor(flightTuning, ['battery-pack']).mass,
    )
  })

  it('Wider cells and Better cells add panel peak', () => {
    expect(powerConfigFor(['solar-wide']).panelPeakWatts).toBe(20)
    expect(powerConfigFor(['solar-grade']).panelPeakWatts).toBe(22)
    expect(powerConfigFor(['solar-wide', 'solar-grade']).panelPeakWatts).toBe(28)
  })

  it('Charge lead and converter add Percy charge rate', () => {
    expect(percyChargeFor([])).toBe(campaignTuning.percyChargeWatts)
    expect(percyChargeFor(['charge-lead'])).toBe(18)
    expect(percyChargeFor(['charge-converter'])).toBe(22)
    expect(percyChargeFor(['charge-lead', 'charge-converter'])).toBe(30)
    expect(percyChargeFor(['battery-deep'])).toBe(18)
    expect(percyChargeFor(['charge-lead', 'charge-converter', 'battery-deep'])).toBe(38)
    expect(statChanges([], 'charge-lead')[0]).toMatchObject({ key: 'percyChargeWatts', improves: true })
    expect(statChanges([], 'battery-deep').some((change) => change.key === 'percyChargeWatts' && change.improves)).toBe(true)
  })

  it('Stronger motors stack with Efficient blades and Long blades', () => {
    const one = flightConfigFor(flightTuning, ['rotors-1'])
    const both = flightConfigFor(flightTuning, ['rotors-1', 'rotors-motors'])
    expect(both.hoverPowerWatts).toBeCloseTo(one.hoverPowerWatts * def('rotors-motors').effects.hoverPowerScale!)
    expect(both.thrustToWeight).toBeCloseTo(one.thrustToWeight * def('rotors-motors').effects.thrustScale!)
    const all = flightConfigFor(flightTuning, ['rotors-1', 'rotors-long', 'rotors-motors'])
    expect(all.hoverPowerWatts).toBeLessThan(both.hoverPowerWatts)
  })

  it('mast adds range; transmitter adds link rate; both stack', () => {
    const mast = radioConfigFor(['antenna-mast'])
    const power = radioConfigFor(['antenna-power'])
    const both = radioConfigFor(['antenna-mast', 'antenna-power'])
    expect(mast.maxRangeMetres).toBe(radioTuning.maxRangeMetres + def('antenna-mast').effects.radioRangeMetres!)
    expect(power.maxRangeMetres).toBe(radioTuning.maxRangeMetres)
    expect(both.maxRangeMetres).toBe(mast.maxRangeMetres)
    expect(mast.nearBytesPerSecond).toBe(radioTuning.nearBytesPerSecond)
    expect(power.nearBytesPerSecond).toBeGreaterThan(radioTuning.nearBytesPerSecond)
    expect(both.nearBytesPerSecond).toBe(power.nearBytesPerSecond)
  })

  it('reaches the summit rim from the relay ridge, including the height difference', () => {
    const ridge = plan(routeStops[routeStops.length - 1].at)
    const rim = sites['summit-rim']
    const distance = roverRange({ ...rim, y: terrainHeight(rim.x, rim.z, terrainTuning) + 0.4 }, ridge).radio
    const panorama = missions.find((mission) => mission.id === 'summit-panorama')!.shots[0]
    const mast = radioConfigFor(['antenna-mast'])
    const both = radioConfigFor(['antenna-mast', 'antenna-power'])
    expect(mast.maxRangeMetres).toBeGreaterThan(distance + panorama.radius!)
    expect(linkBytesPerSecond(distance, radioConfigFor(['antenna-power']))).toBe(0)
    const mastTime = panorama.bytes / linkBytesPerSecond(distance, mast)
    const bothTime = panorama.bytes / linkBytesPerSecond(distance, both)
    expect(mastTime).toBeLessThan(4 * 3600)
    expect(bothTime).toBeLessThan(mastTime)
    expect(bothTime).toBeLessThan(3600)
  })

  it('Thicker legs and Sturdy legs both fit, and Sturdy is stronger', () => {
    const thick = craftStats(['legs-thick'])
    const sturdy = craftStats(['legs-1'])
    const both = craftStats(['legs-thick', 'legs-1'])
    expect(thick.maxLandingSpeed).toBeGreaterThan(craftStats([]).maxLandingSpeed)
    expect(sturdy.maxLandingSpeed).toBeGreaterThan(thick.maxLandingSpeed)
    expect(both.maxLandingSpeed).toBe(sturdy.maxLandingSpeed)
    expect(both.legDamping).toBeGreaterThan(sturdy.legDamping)
    expect(thick.massKg).toBeGreaterThan(craftStats([]).massKg)
  })

  it('tools: the scoop with the Sample scoop, both with the Drill sampler', () => {
    expect(toolsFor([])).toEqual([])
    expect(toolsFor(['scoop-1'])).toEqual(['scoop'])
    expect(toolsFor(['battery-pack', 'sampler-1'])).toEqual(['scoop', 'drill'])
  })

  it('carry: one sample, two with the Drill sampler', () => {
    expect(carryCapacityFor([])).toBe(1)
    expect(carryCapacityFor(['battery-dense'])).toBe(1)
    expect(carryCapacityFor(['sampler-1'])).toBe(2)
  })

  it('instruments: spectrometer and ground radar', () => {
    expect(instrumentsFor([])).toEqual([])
    expect(instrumentsFor(['spectrometer'])).toEqual(['spectrometer'])
    expect(instrumentsFor(['radar-1', 'spectrometer'])).toEqual(['spectrometer', 'radar'])
  })

  it('landing light, battery heater and Camera II', () => {
    expect(hasLandingLight([])).toBe(false)
    expect(hasLandingLight(['light-1'])).toBe(true)
    expect(maxZoomFor([])).toBe(2)
    expect(maxZoomFor(['camera-2'])).toBe(4)
    expect(hasMineralFilter([])).toBe(false)
    expect(hasMineralFilter(['filter-1'])).toBe(true)
  })

  it('the workshop names the new effects', () => {
    expect(statChanges([], 'sampler-1').slice(0, 2)).toMatchObject([
      { key: 'drill', from: 'none', to: 'fitted', improves: true },
      { key: 'carryCapacity', from: '1 sample', to: '2 samples', improves: true },
    ])
    expect(statChanges([], 'spectrometer')[0]).toMatchObject({ key: 'spectrometer', improves: true })
    expect(statChanges([], 'radar-1')[0]).toMatchObject({ key: 'radar', improves: true })
    expect(statChanges([], 'light-1')[0]).toMatchObject({ key: 'landingLight', improves: true })
    expect(statChanges([], 'camera-2')[0]).toMatchObject({ key: 'maxZoom', from: '2×', to: '4×' })
    expect(statChanges([], 'filter-1')[0]).toMatchObject({ key: 'mineralFilter', from: 'none', to: 'fitted', improves: true })
    expect(statChanges([], 'heater-1')[0]).toMatchObject({ key: 'capacityWh', improves: true })
    expect(statChanges([], 'heater-1').some((change) => change.key === 'massKg')).toBe(true)
  })

  it('counts stacked parts for the model', () => {
    const levels = partLevels(['battery-pack', 'battery-dense', 'antenna-mast'], 'battery-deep')
    expect(levels.get('battery')).toBe(3)
    expect(levels.get('antenna')).toBe(1)
    expect(partLevels(['battery-pack'], 'battery-pack').get('battery')).toBe(1)
    expect(partLevels(['battery-deep']).get('battery')).toBe(1)
    expect(partLevels(['antenna-power']).get('antenna')).toBe(1)
    expect(partLevels(['scoop-1', 'sampler-1']).get('scoop')).toBe(2)
    expect(partLevels([]).size).toBe(0)
  })
})

describe('range per charge with stacked packs and rotor parts', () => {
  const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }

  it('can arrest a fall with the extra pack or every heavy part on stock rotors', () => {
    const heavy = upgrades.filter((part) => !part.effects.thrustScale).map((part) => part.id)
    for (const owned of [['battery-pack'], heavy]) {
      const config = flightConfigFor(flightTuning, owned)
      const hover = Math.sqrt(1 / config.thrustToWeight)
      expect(config.hoverRotorMax).toBeGreaterThan(hover)
      expect(config.hoverRotorMax).toBeLessThanOrEqual(1)
      const falling = createFlightState({
        airborne: true, position: { x: 0, y: 150, z: 0 }, velocity: { x: 0, y: -2, z: 0 },
        assistedClimb: -2, collective: hover, rotorSpeed: hover,
      })
      // Every heavy part settles more slowly; 45 s from 150 m still leaves it airborne.
      const recovered = simulateFlight(falling, { pitch: 0, roll: 0, yaw: 0, collective: 0, controlMode: 'assisted' }, 45, config, flat)
      expect(recovered.airborne).toBe(true)
      expect(Math.abs(recovered.velocity.y)).toBeLessThan(0.2)
    }
  })

  it('climbs a 150 m ledge on stock rotors with the required tools and stacked packs', () => {
    const tools = ['scoop-1', 'sampler-1', 'spectrometer', 'light-1', 'radar-1']
    for (const owned of [tools, [...tools, 'battery-pack', 'battery-dense', 'battery-deep']]) {
      const config = flightConfigFor(flightTuning, owned)
      const hover = Math.sqrt(1 / config.thrustToWeight)
      const start = createFlightState({
        airborne: true, position: { x: 0, y: 20, z: 0 }, collective: hover, rotorSpeed: hover,
      })
      const climb = simulateFlight(start, { pitch: 0, roll: 0, yaw: 0, collective: 1, controlMode: 'assisted' }, 40, config, flat)
      expect(climb.position.y - start.position.y).toBeGreaterThan(150)
      expect(rotorPowerWatts(1, config) * 40 / 3600).toBeLessThan(fullBattery(powerConfigFor(owned)))
    }
  })

  function cruise(owned: string[]): number {
    const config = { ...flightConfigFor(flightTuning, owned), windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    const power = powerConfigFor(owned)
    const hover = Math.sqrt(1 / config.thrustToWeight)
    const input: FlightInput = { pitch: -0.8, roll: 0, yaw: 0, collective: 0, controlMode: 'assisted' }
    const start = createFlightState({
      airborne: true,
      collective: hover,
      rotorSpeed: hover,
      position: { x: 0, y: 200, z: 0 },
    })
    let state = simulateFlight(start, input, 40, config, flat)
    let wh = fullBattery(power)
    let metres = 0
    let seconds = 0
    while (wh > 0 && seconds < 900) {
      wh = stepBattery(wh, flightFixedDt, flightPowerWatts(state.rotorSpeed, state.velocity, config), 0, 1, 1, power)
      state = stepFlight(state, input, flightFixedDt, config, flat)
      metres += Math.hypot(state.velocity.x, state.velocity.z) * flightFixedDt
      seconds += flightFixedDt
    }
    return metres
  }

  it('Extra battery pack, Dense cells and Stronger motors cruise about 2 km', () => {
    const metres = cruise(['battery-pack', 'battery-dense', 'rotors-motors'])
    expect(metres).toBeGreaterThan(1900)
    expect(metres).toBeLessThan(2200)
  })
})
