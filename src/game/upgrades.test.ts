import { describe, expect, it } from 'vitest'
import { campaignTuning, dustTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { radioTuning } from '../config/radio.ts'
import { timeTuning } from '../config/time.ts'
import { sleepPlaySeconds } from '../state/campaign.ts'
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
import {
  availableUpgrades,
  beginInstall,
  buyCheck,
  buyUpgrade,
  carryCapacityFor,
  craftStats,
  hasLandingLight,
  heaterScaleFor,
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

/** Percy's store with what Battery I uses. */
const sand = { 'basalt-sand': 1 }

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
    expect(offeredUpgrades(pad).map((def) => def.id)).toEqual(['scoop-1'])
    expect(upcomingUpgrades(pad).map((def) => def.id)).toContain('battery-1')
    const silt = campaign({ rover: atStop(1) })
    expect(offeredUpgrades(silt).map((def) => def.id)).toEqual(['scoop-1', 'battery-1'])
    const knolls = campaign({ rover: atStop(2) })
    expect(offeredUpgrades(knolls).map((def) => def.id)).toEqual(['scoop-1', 'battery-1', 'antenna-1', 'legs-1', 'rack-1'])
  })

  it('the workshop shows only what is on offer and not yet installed', () => {
    const c = campaign({ owned: ['antenna-1'], rover: atStop(2) })
    expect(availableUpgrades(c).map((def) => def.id)).toEqual(['scoop-1', 'battery-1', 'legs-1', 'rack-1'])
  })

  it('names what a newly reached stop offers', () => {
    expect(newlyOffered(0, 1).map((def) => def.id)).toEqual(['battery-1'])
    expect(newlyOffered(1, 1)).toEqual([])
    expect(upgradeNews(0, 1)).toBe(' New upgrade at the rover workshop: Battery I.')
    expect(upgradeNews(5, 6)).toBe(' New upgrades at the rover workshop: Charge link II, Gust damper, Landing light and Multispectral filter.')
    expect(upgradeNews(8, 9)).toBe(' New upgrade at the rover workshop: Battery heater.')
    expect(upgradeNews(1, 1)).toBe('')
  })

  it('spends Insight and installs, without an update: the player did it', () => {
    const before = campaign({ insight: cost('battery-1') + 10, rover: atStop(1), store: { 'basalt-sand': 2 } })
    const after = buyUpgrade(before, 'battery-1')
    expect(after.insight).toBe(10)
    expect(after.owned).toEqual(['battery-1'])
    // Its material is used up.
    expect(after.store).toEqual({ 'basalt-sand': 1 })
    expect(after.noticeId).toBe(before.noticeId)
  })

  it('refuses without enough Insight', () => {
    const poor = campaign({ insight: cost('battery-1') - 1, rover: atStop(1) })
    expect(buyCheck(poor, 'battery-1')).toBe('insight')
    const after = buyUpgrade(poor, 'battery-1')
    expect(after.insight).toBe(poor.insight)
    expect(after.owned).toEqual([])
    expect(after.hint).toMatch(new RegExp(`needs ${cost('battery-1')} Insight`))
  })

  it('refuses one not offered yet', () => {
    const rich = campaign({ insight: 100 })
    expect(buyCheck(rich, 'battery-1')).toBe('not-offered')
    expect(buyUpgrade(rich, 'battery-1').owned).toEqual([])
    expect(buyCheck({ ...rich, rover: atStop(1), store: sand }, 'battery-1')).toBe('ok')
  })

  it('refuses one already owned, and unknown ids', () => {
    const owned = campaign({ insight: 100, owned: ['antenna-1'], rover: atStop(2) })
    expect(buyCheck(owned, 'antenna-1')).toBe('owned')
    expect(buyUpgrade(owned, 'antenna-1').insight).toBe(100)
    expect(buyCheck(owned, 'nope')).toBe('unknown')
  })

  it('keeps the stored charge when the pack grows', () => {
    const half = campaign({ insight: cost('battery-1'), batteryWh: powerTuning.capacityWh / 2, rover: atStop(1), store: sand })
    const after = buyUpgrade(half, 'battery-1')
    expect(after.batteryWh).toBe(half.batteryWh)
    expect(powerFor(after).capacityWh).toBeGreaterThan(powerTuning.capacityWh)
  })

  it('installing takes Percy a few seconds at the normal clock: paid at once, fitted at the end, no update', () => {
    const start = campaign({ insight: cost('battery-1') + 20, rover: atStop(1), store: sand })
    const begun = beginInstall(start, 'battery-1')
    expect(begun.ok).toBe(true)
    expect(begun.campaign.insight).toBe(20)
    expect(begun.campaign.owned).toEqual([])
    expect(begun.campaign.noticeId).toBe(start.noticeId)
    const run = planInstall(begun.campaign, 'battery-1')!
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
    expect(woken.owned).toEqual(['battery-1'])
    expect(woken.noticeId).toBe(end.campaign.noticeId)
  })

  it('Percy stays put while it fits an upgrade', () => {
    const rolling = campaign({ insight: cost('legs-1'), rover: { distance: 10, stop: 0 }, store: { 'river-pebbles': 1 } })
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
    // Out of reach of Percy's arm, so only the panel charges.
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
    const owned = campaign({ owned: ['battery-1'], batteryWh: powerTuning.capacityWh - 0.1 })
    const after = waitSeconds(owned, 3 * 3600, 4)
    expect(after.batteryWh).toBeGreaterThan(powerTuning.capacityWh)
  })
})

/* The full ladder (docs/upgrades.md) */

const ladder: [id: string, stop: number, cost: number, materials?: Record<string, number>][] = [
  ['scoop-1', 0, 15],
  ['battery-1', 1, 30, { 'basalt-sand': 1 }],
  ['antenna-1', 2, 30, { 'spherule-glass': 1 }],
  ['legs-1', 2, 20, { 'river-pebbles': 1 }],
  ['rack-1', 2, 25, { 'basalt-sand': 2 }],
  ['rotors-1', 3, 45, { 'olivine-sand': 1 }],
  ['coating-1', 3, 25, { clay: 1 }],
  ['battery-2', 3, 60, { 'river-pebbles': 1, hematite: 1 }],
  ['sampler-1', 3, 40, { hematite: 1 }],
  ['solar-1', 4, 35, { 'spherule-glass': 2 }],
  ['charge-1', 4, 35, { magnetite: 1 }],
  ['spectrometer', 4, 50, { clay: 1 }],
  ['rotors-long', 5, 70, { 'olivine-sand': 2 }],
  ['camera-2', 5, 40, { 'spherule-glass': 1 }],
  ['rotors-2', 5, 60, { magnetite: 2 }],
  ['charge-2', 6, 60, { magnetite: 2 }],
  ['gyro-1', 6, 50, { hematite: 1 }],
  ['light-1', 6, 50, { opal: 1 }],
  ['filter-1', 6, 45, { gypsum: 1 }],
  ['solar-2', 7, 60, { opal: 2 }],
  ['antenna-2', 7, 70, { gypsum: 2 }],
  ['battery-3', 8, 90, { opal: 1, 'olivine-sand': 1 }],
  ['radar-1', 8, 80, { opal: 1 }],
  ['heater-1', 9, 60, { ice: 1 }],
]

describe('the upgrade ladder', () => {
  it('has all 24 upgrades with their stops, costs and materials', () => {
    expect(upgrades.map((def) => [def.id, def.stop, def.cost, def.materials])).toEqual(
      ladder.map(([id, stop, cost, materials]) => [id, stop, cost, materials]),
    )
  })

  it('lists stops in order, so the workshop reads down the ladder', () => {
    const stops = upgrades.map((def) => def.stop)
    expect(stops).toEqual([...stops].sort((a, b) => a - b))
  })

  it('names every material, and keeps amounts small', () => {
    expect(materialIds).toHaveLength(11)
    for (const def of upgrades) {
      for (const [id, count] of Object.entries(def.materials ?? {})) {
        expect(materialIds, def.id).toContain(id)
        expect(materialName(id)).not.toBe(id)
        expect(count, `${def.id} ${id}`).toBeLessThanOrEqual(2)
      }
      expect(Object.values(def.materials ?? {}).reduce((a, b) => a + b, 0), def.id).toBeLessThanOrEqual(2)
    }
  })

  it('needs no material for the first upgrade, the scoop, and a material for every other', () => {
    expect(def('scoop-1').materials).toBeUndefined()
    for (const upgrade of upgrades) if (upgrade.id !== 'scoop-1') expect(upgrade.materials, upgrade.id).toBeDefined()
  })

  it('refuses a buy without its materials, and uses them up once bought', () => {
    const rich = campaign({ insight: 1000, rover: atStop(5), store: { magnetite: 1 } })
    expect(buyCheck(rich, 'rotors-2')).toBe('material')
    const refused = buyUpgrade(rich, 'rotors-2')
    expect(refused.owned).toEqual([])
    expect(refused.insight).toBe(1000)
    expect(refused.store).toEqual({ magnetite: 1 })
    expect(refused.hint).toMatch(/2 Magnetite sand/)
    const stocked = { ...rich, store: { magnetite: 3, hematite: 1 } }
    expect(buyCheck(stocked, 'rotors-2')).toBe('ok')
    const once = buyUpgrade(stocked, 'rotors-2')
    expect(once.owned).toEqual(['rotors-2'])
    expect(once.store).toEqual({ magnetite: 1, hematite: 1 })
    // Not enough left for a second magnetite upgrade.
    expect(buyCheck({ ...once, rover: atStop(6) }, 'charge-2')).toBe('material')
    // Insight is checked before the material.
    expect(buyCheck({ ...rich, insight: 0 }, 'rotors-2')).toBe('insight')
  })

  it('the Sample rack raises Percy\'s store from 6 to 10 units', () => {
    expect(craftStats([]).storeSlots).toBe(6)
    expect(craftStats(['rack-1']).storeSlots).toBe(10)
    expect(statChanges([], 'rack-1').map((change) => change.key)).toEqual(['storeSlots'])
  })
})

describe('new upgrade effects', () => {
  it('Battery II and III: 17 and 23 Wh, each heavier', () => {
    expect(powerConfigFor(['battery-1']).capacityWh).toBe(13)
    expect(powerConfigFor(['battery-1', 'battery-2']).capacityWh).toBe(17)
    expect(powerConfigFor(['battery-2']).capacityWh).toBe(17)
    expect(powerConfigFor(['battery-1', 'battery-2', 'battery-3']).capacityWh).toBe(23)
    const two = flightConfigFor(flightTuning, ['battery-1', 'battery-2']).mass
    const three = flightConfigFor(flightTuning, ['battery-1', 'battery-2', 'battery-3']).mass
    expect(two).toBeGreaterThan(flightConfigFor(flightTuning, ['battery-1']).mass)
    expect(three).toBeGreaterThan(two)
  })

  it('Solar II: 28 W peak', () => {
    expect(powerConfigFor(['solar-1', 'solar-2']).panelPeakWatts).toBe(28)
  })

  it('Charge link I and II: 20 W, then 30 W from Percy', () => {
    expect(percyChargeFor([])).toBe(campaignTuning.percyChargeWatts)
    expect(percyChargeFor(['charge-1'])).toBe(20)
    expect(percyChargeFor(['charge-2'])).toBe(30)
    expect(percyChargeFor(['charge-1', 'charge-2'])).toBe(30)
    expect(statChanges([], 'charge-1')[0]).toMatchObject({ key: 'percyChargeWatts', improves: true })
  })

  it('Rotors II stacks with Rotors I and Long blades', () => {
    const one = flightConfigFor(flightTuning, ['rotors-1'])
    const both = flightConfigFor(flightTuning, ['rotors-1', 'rotors-2'])
    expect(both.hoverPowerWatts).toBeCloseTo(one.hoverPowerWatts * def('rotors-2').effects.hoverPowerScale!)
    expect(both.thrustToWeight).toBeCloseTo(one.thrustToWeight * def('rotors-2').effects.thrustScale!)
    const all = flightConfigFor(flightTuning, ['rotors-1', 'rotors-long', 'rotors-2'])
    expect(all.hoverPowerWatts).toBeLessThan(both.hoverPowerWatts)
  })

  it('Antenna II: Percy at the foothills camp hears Ginny at the summit, about 1.3 km off', () => {
    const radio = radioConfigFor(['antenna-2'])
    expect(radio.maxRangeMetres).toBeGreaterThanOrEqual(1400)
    expect(linkBytesPerSecond(1300, radio)).toBeGreaterThan(0)
    expect(linkBytesPerSecond(1300, radioConfigFor(['antenna-1']))).toBe(0)
    // A 2 MB picture sends from the summit within a few game hours.
    expect(2_000_000 / linkBytesPerSecond(1300, radio)).toBeLessThan(4 * 3600)
    expect(linkBytesPerSecond(200, radio)).toBeGreaterThan(linkBytesPerSecond(200, radioConfigFor(['antenna-1'])))
  })

  it('tools: the scoop with the Sample scoop, both with the Drill sampler', () => {
    expect(toolsFor([])).toEqual([])
    expect(toolsFor(['scoop-1'])).toEqual(['scoop'])
    expect(toolsFor(['battery-1', 'sampler-1'])).toEqual(['scoop', 'drill'])
  })

  it('carry: one sample, two with the Drill sampler', () => {
    expect(carryCapacityFor([])).toBe(1)
    expect(carryCapacityFor(['battery-2'])).toBe(1)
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
    expect(heaterScaleFor([])).toBe(1)
    expect(heaterScaleFor(['heater-1'])).toBe(0.5)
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
    expect(statChanges([], 'heater-1')[0]).toMatchObject({ key: 'heaterDraw', to: '50%', improves: true })
  })

  it('counts part levels for the model', () => {
    const levels = partLevels(['battery-1', 'battery-2', 'antenna-1'], 'battery-3')
    expect(levels.get('battery')).toBe(3)
    expect(levels.get('antenna')).toBe(1)
    expect(partLevels(['battery-1'], 'battery-1').get('battery')).toBe(1)
    expect(partLevels(['battery-3']).get('battery')).toBe(3)
    expect(partLevels(['antenna-2']).get('antenna')).toBe(2)
    expect(partLevels([]).size).toBe(0)
  })
})

describe('range per charge with Battery II and Rotors II', () => {
  const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }

  /** Cruise a full pack flat with the fixed-step model, as power.test.ts does for stock. */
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

  it('the main path (Battery I, II, Rotors II) cruises about 2 km', () => {
    const metres = cruise(['battery-1', 'battery-2', 'rotors-2'])
    expect(metres).toBeGreaterThan(1900)
    expect(metres).toBeLessThan(2200)
  })
})
