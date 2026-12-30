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
import { scienceOnly } from './materials.ts'
import { missions } from './mission.ts'
import {
  availableUpgrades,
  beginInstall,
  finishInstall,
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
  normalizeOwned,
  statChanges,
  windScaleFor,
  ownedParts,
  parseUpgrades,
  powerConfigFor,
  powerFor,
  radioConfigFor,
  upgradeLevels,
  upgradeLines,
  upgradeParts,
  upgrades,
} from './upgrades.ts'

function campaign(overrides: Partial<Campaign> = {}): Campaign {
  return { ...createCampaign(), ...overrides }
}

/** The tools the opening missions wait for, so the workshop sells anything else. */
const kit = ['scoop-1', 'backup-cell']

/** Percy's store with what the Extra battery pack uses. */
const sand = { 'basalt-sand': 2 }

/** `game` with these missions complete. */
function done(game: Campaign, ...ids: string[]): Campaign {
  return { ...game, missions: game.missions.map((state) => (ids.includes(state.id) ? { ...state, status: 'complete' as const } : state)) }
}

/** Content values read from upgrades.json, so retuning an upgrade does not break these. */
const def = (id: string) => upgrades.find((upgrade) => upgrade.id === id)!
const cost = (id: string) => def(id).cost

describe('upgrade content', () => {
  it('restores the corresponding parts from older saves without counting any twice', () => {
    const old = ['scoop-1', 'battery-1', 'battery-2', 'antenna-1', 'antenna-2', 'solar-1', 'charge-1', 'charge-2', 'rotors-2', 'battery-pack']
    const restored = ['scoop-1', 'battery-pack', 'battery-dense', 'antenna-mast', 'antenna-power', 'solar-wide', 'charge-lead', 'charge-converter', 'rotors-motors']
    expect(normalizeOwned(old)).toEqual({ owned: restored, refund: 0 })
    expect(normalizeOwned(restored)).toEqual({ owned: restored, refund: 0 })
  })

  it('hands back the Insight for parts the workshop no longer makes, once', () => {
    const { owned, refund } = normalizeOwned(['scoop-1', 'motor-tune', 'battery-3'])
    expect(owned).toEqual(['scoop-1'])
    expect(refund).toBe(25 + 90)
    expect(normalizeOwned(owned).refund).toBe(0)
  })

  it('every id in the list is a level of a named line', () => {
    for (const part of upgradeParts) expect(upgradeLevels(part).length, part).toBeGreaterThan(0)
    expect(Object.keys(upgradeLines).toSorted()).toEqual([...upgradeParts].toSorted())
  })

  it('rejects malformed entries', () => {
    const good = {
      id: 'x',
      name: 'X',
      part: 'battery',
      description: 'd',
      cost: 1,
      effects: { capacityWh: 20 },
    }
    expect(parseUpgrades([good])).toHaveLength(1)
    expect(() => parseUpgrades([{ ...good, materials: { gypsum: 1 } }])).toThrow(/science-only/)
    expect(() => parseUpgrades({})).toThrow(/array/)
    expect(() => parseUpgrades([{ ...good, cost: '1' }])).toThrow(/cost/)
    expect(() => parseUpgrades([{ ...good, part: 'wings' }])).toThrow(/part/)
    expect(() => parseUpgrades([{ ...good, effects: { warp: 2 } }])).toThrow(/unknown effect/)
    expect(() => parseUpgrades([{ ...good, effects: { thrustScale: 0 } }])).toThrow(/thrustScale/)
    expect(() => parseUpgrades([good, good])).toThrow(/duplicate/)
    expect(() => parseUpgrades([{ ...good, effects: { windScale: 0 } }])).toThrow(/windScale/)
    expect(() => parseUpgrades([{ ...good, after: 'nope' }])).toThrow(/unknown mission/)
    expect(() => parseUpgrades([{ ...good, needs: ['nope'] }])).toThrow(/unknown upgrade/)
    expect(() => parseUpgrades([{ ...good, needs: 'x' }])).toThrow(/needs/)
  })
})

describe('offers and buying', () => {
  it('spends Insight and installs, without an update: the player did it', () => {
    const before = done(campaign({ insight: cost('battery-pack') + 10, owned: kit, store: { 'basalt-sand': 3 } }), 'basalt-sand')
    const after = buyUpgrade(before, 'battery-pack')
    expect(after.insight).toBe(10)
    expect(after.owned).toEqual([...kit, 'battery-pack'])
    expect(after.store).toEqual({ 'basalt-sand': 1 })
    expect(after.noticeId).toBe(before.noticeId)
  })

  it('refuses without enough Insight', () => {
    const poor = done(campaign({ insight: cost('battery-pack') - 1, owned: kit, store: sand }), 'basalt-sand')
    expect(buyCheck(poor, 'battery-pack')).toBe('insight')
    const after = buyUpgrade(poor, 'battery-pack')
    expect(after.insight).toBe(poor.insight)
    expect(after.owned).toEqual(kit)
    expect(after.hint).toMatch(new RegExp(`needs ${cost('battery-pack')} Insight`))
  })

  it('refuses one not offered yet', () => {
    const rich = campaign({ insight: 100, owned: kit })
    expect(buyCheck(rich, 'battery-pack')).toBe('not-offered')
    expect(buyUpgrade(rich, 'battery-pack').owned).toEqual(kit)
    // Its mission opens it, with or without the material: the card says what to bring.
    const open = done(rich, 'basalt-sand')
    expect(availableUpgrades(open).map((def) => def.id)).toContain('battery-pack')
    expect(buyCheck(open, 'battery-pack')).toBe('material')
    expect(buyCheck({ ...open, store: sand }, 'battery-pack')).toBe('ok')
  })

  it('opens the Double sample box at the canyon mouth', () => {
    const ready = campaign({ insight: 100, owned: [...kit, 'sample-box-1'], store: { 'basalt-sand': 1, 'meteoric-iron': 1 } })
    const early = done(ready, 'basalt-sand', 'rounded-pebbles')
    expect(buyCheck(early, 'sample-box-2')).toBe('not-offered')
    expect(buyCheck(done(early, 'the-gate'), 'sample-box-2')).toBe('ok')
  })

  it('the drill waits on the scoop', () => {
    const ready = done(campaign({ insight: 200, store: { hematite: 1 } }), 'butte-lookout')
    expect(buyCheck(ready, 'sampler-1')).toBe('prerequisite')
    expect(availableUpgrades(ready).map((def) => def.id)).not.toContain('sampler-1')
    const withScoop = { ...ready, owned: kit }
    expect(buyCheck(withScoop, 'sampler-1')).toBe('ok')
    expect(availableUpgrades(withScoop).map((def) => def.id)).toContain('sampler-1')
  })

  it('levels of a line go on in order', () => {
    const ready = done(campaign({ insight: 200, owned: kit, store: { 'spherule-glass': 1, carbonate: 1 } }), 'spherule-patch', 'shore-hill')
    expect(buyCheck(ready, 'camera-2')).toBe('prerequisite')
    expect(availableUpgrades(ready).map((def) => def.id)).not.toContain('camera-2')
    expect(buyCheck({ ...ready, owned: [...kit, 'camera-tele'] }, 'camera-2')).toBe('ok')
  })

  it('refuses one already owned, and unknown ids', () => {
    const owned = campaign({ insight: 100, owned: ['antenna-mast'] })
    expect(buyCheck(owned, 'antenna-mast')).toBe('owned')
    expect(buyUpgrade(owned, 'antenna-mast').insight).toBe(100)
    expect(buyCheck(owned, 'nope')).toBe('unknown')
  })

  it('a battery part comes charged: its watt-hours are in the pack at once', () => {
    for (const id of ['backup-cell', 'battery-pack', 'battery-dense', 'battery-solid']) {
      const added = def(id).effects.capacityWh!
      const half = campaign({ batteryWh: powerTuning.capacityWh / 2 })
      const after = finishInstall(half, id)
      expect(after.batteryWh, id).toBeCloseTo(half.batteryWh + added)
      expect(powerFor(after).capacityWh, id).toBe(powerTuning.capacityWh + added)
    }
    // A full pack stays exactly full, and other parts leave the charge alone.
    const full = campaign({ batteryWh: powerTuning.capacityWh })
    expect(finishInstall(full, 'backup-cell').batteryWh).toBe(powerTuning.capacityWh + 2)
    expect(finishInstall(full, 'legs-thick').batteryWh).toBe(powerTuning.capacityWh)
    // The same through the arm's install.
    const begun = beginInstall(campaign({ insight: 20, batteryWh: 3 }), 'backup-cell').campaign
    expect(begun.batteryWh).toBe(3)
    const run = planInstall(begun, 'backup-cell')!
    expect(wakeFromSleep({ ...begun, batteryWh: 4 }, run, 4).batteryWh).toBe(6)
  })

  it('installing takes Percy a few seconds at the normal clock: paid at once, fitted at the end, no update', () => {
    const start = done(campaign({ insight: cost('battery-pack') + 20, owned: kit, store: sand }), 'basalt-sand')
    const begun = beginInstall(start, 'battery-pack')
    expect(begun.ok).toBe(true)
    expect(begun.campaign.insight).toBe(20)
    expect(begun.campaign.owned).toEqual(kit)
    expect(begun.campaign.noticeId).toBe(start.noticeId)
    const run = planInstall(begun.campaign, 'battery-pack')!
    expect(run.goal).toBe('install')
    expect(run.seconds).toBe(campaignTuning.installSeconds * timeTuning.clockRate)
    expect(sleepPlaySeconds(run.seconds, 'install')).toBeCloseTo(campaignTuning.installSeconds)
    const halfway = run.seconds / 2
    const half = sleepStep(begun.campaign, run, halfway, 4)
    expect(half.done).toBe(false)
    expect(half.campaign.owned).toEqual(kit)
    expect(half.campaign.absSeconds).toBeCloseTo(start.absSeconds + halfway)
    const end = sleepStep(half.campaign, half.run, run.seconds * 4, 4)
    expect(end.done).toBe(true)
    expect(end.campaign.absSeconds).toBeCloseTo(start.absSeconds + run.seconds)
    const woken = wakeFromSleep(end.campaign, end.run, 4)
    expect(woken.owned).toEqual([...kit, 'battery-pack'])
    expect(woken.noticeId).toBe(end.campaign.noticeId)
  })

  it('Percy stays put while it fits an upgrade', () => {
    const rolling = done(campaign({ insight: cost('legs-thick'), owned: kit, rover: { distance: 10, stop: 1 }, store: sand }), 'route-bend')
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

describe('the upgrade list', () => {
  it('uses every workshop material, excludes scientific discoveries and keeps amounts small', () => {
    expect(materialIds).toHaveLength(14)
    for (const id of materialIds) expect(upgrades.some((part) => part.materials?.[id]), id).toBe(!scienceOnly(id))
    for (const def of upgrades) {
      for (const [id, count] of Object.entries(def.materials ?? {})) {
        expect(materialIds, def.id).toContain(id)
        expect(materialName(id)).not.toBe(id)
        expect(count, `${def.id} ${id}`).toBeLessThanOrEqual(2)
      }
      expect(Object.values(def.materials ?? {}).reduce((a, b) => a + b, 0), def.id).toBeLessThanOrEqual(4)
    }
  })

  it('opens every upgrade after the first two on a mission', () => {
    for (const upgrade of upgrades) expect(upgrade.after === undefined, upgrade.id).toBe(['scoop-1', 'backup-cell'].includes(upgrade.id))
  })

  it('refuses a buy without its materials, and uses them up once bought', () => {
    const fitted = [...kit, 'charge-lead']
    const rich = done(campaign({ insight: 1000, owned: fitted, store: { magnetite: 1 } }), 'ripples', 'stair-scout')
    expect(buyCheck(rich, 'charge-converter')).toBe('material')
    const refused = buyUpgrade(rich, 'charge-converter')
    expect(refused.owned).toEqual(fitted)
    expect(refused.insight).toBe(1000)
    expect(refused.store).toEqual({ magnetite: 1 })
    expect(refused.hint).toMatch(/2 Magnetite sand/)
    const stocked = { ...rich, store: { magnetite: 3, clay: 1, hematite: 1 } }
    expect(buyCheck(stocked, 'charge-converter')).toBe('ok')
    const once = buyUpgrade(stocked, 'charge-converter')
    expect(once.owned).toEqual([...fitted, 'charge-converter'])
    expect(once.store).toEqual({ magnetite: 1, hematite: 1 })
    expect(buyCheck({ ...rich, insight: 0 }, 'charge-converter')).toBe('insight')
  })

  it("the Sample rack raises Percy's store from 8 to 16 units", () => {
    expect(craftStats([]).storeSlots).toBe(8)
    expect(craftStats(['rack-1']).storeSlots).toBe(16)
    expect(statChanges([], 'rack-1').map((change) => change.key)).toEqual(['storeSlots'])
  })
})

describe('stacking parts', () => {
  it('battery packs add watt-hours, and mass always adds', () => {
    const stock = powerTuning.capacityWh
    expect(powerConfigFor(['battery-pack']).capacityWh).toBe(stock + 3)
    expect(powerConfigFor(['battery-pack', 'battery-dense']).capacityWh).toBe(stock + 8)
    expect(powerConfigFor(['backup-cell', 'battery-pack', 'battery-dense', 'battery-solid']).capacityWh).toBe(stock + 18)
    const two = flightConfigFor(flightTuning, ['battery-pack', 'battery-dense']).mass
    const three = flightConfigFor(flightTuning, ['battery-pack', 'battery-dense', 'battery-solid']).mass
    expect(two).toBeGreaterThan(flightConfigFor(flightTuning, ['battery-pack']).mass)
    expect(three).toBeGreaterThan(two)
  })

  it('cell parts add panel peak', () => {
    expect(powerConfigFor(['solar-wide']).panelPeakWatts).toBe(powerTuning.panelPeakWatts + 8)
    expect(powerConfigFor(['solar-wide', 'solar-tandem']).panelPeakWatts).toBe(powerTuning.panelPeakWatts + 24)
  })

  it('charge parts add Percy charge rate: twice, then twice again', () => {
    const stock = campaignTuning.percyChargeWatts
    expect(percyChargeFor([])).toBe(stock)
    expect(percyChargeFor(['charge-lead'])).toBe(2 * stock)
    expect(percyChargeFor(['charge-lead', 'charge-converter'])).toBe(4 * stock)
    expect(statChanges([], 'charge-lead')[0]).toMatchObject({ key: 'percyChargeWatts', improves: true })
  })

  it('Stronger motors stack with Efficient blades and Composite blades', () => {
    const one = flightConfigFor(flightTuning, ['rotors-1'])
    const both = flightConfigFor(flightTuning, ['rotors-1', 'rotors-motors'])
    expect(both.hoverPowerWatts).toBeCloseTo(one.hoverPowerWatts * def('rotors-motors').effects.hoverPowerScale!)
    expect(both.thrustToWeight).toBeCloseTo(one.thrustToWeight * def('rotors-motors').effects.thrustScale!)
    const all = flightConfigFor(flightTuning, ['rotors-1', 'rotors-motors', 'rotors-carbon'])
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

  it('the fairing cuts drag', () => {
    const one = flightConfigFor(flightTuning, ['fairing-1'])
    expect(one.speedDrag).toBeCloseTo(flightTuning.speedDrag * 0.72)
    expect(one.dragArea).toBeCloseTo(flightTuning.dragArea * 0.72)
    expect(statChanges([], 'fairing-1')[0]).toMatchObject({ key: 'drag', from: '100%', to: '72%', improves: true })
  })

  it('sample boxes add 1, then 2 in all, on top of what the tools hold', () => {
    expect(carryCapacityFor(['sample-box-1'])).toBe(2)
    expect(carryCapacityFor(['sample-box-1', 'sample-box-2'])).toBe(3)
    expect(carryCapacityFor(['sampler-1', 'sample-box-1'])).toBe(3)
    expect(carryCapacityFor(['sampler-1', 'sample-box-1', 'sample-box-2'])).toBe(4)
    expect(statChanges(['sample-box-1'], 'sample-box-2')[0]).toMatchObject({ key: 'carryCapacity', from: '2 samples', to: '3 samples' })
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

  it('landing light, lenses and the mineral filter', () => {
    expect(hasLandingLight([])).toBe(false)
    expect(hasLandingLight(['light-1'])).toBe(true)
    expect(maxZoomFor([])).toBe(1)
    expect(maxZoomFor(['camera-2'])).toBe(8)
    expect(hasMineralFilter([])).toBe(false)
    expect(hasMineralFilter(['scanner-2'])).toBe(true)
  })

  it('the workshop names the new effects', () => {
    expect(statChanges([], 'sampler-1').slice(0, 2)).toMatchObject([
      { key: 'drill', from: 'none', to: 'fitted', improves: true },
      { key: 'carryCapacity', from: '1 sample', to: '2 samples', improves: true },
    ])
    expect(statChanges([], 'spectrometer')[0]).toMatchObject({ key: 'spectrometer', improves: true })
    expect(statChanges([], 'radar-1')[0]).toMatchObject({ key: 'radar', improves: true })
    expect(statChanges([], 'light-1')[0]).toMatchObject({ key: 'landingLight', improves: true })
    expect(statChanges([], 'camera-2')[0]).toMatchObject({ key: 'maxZoom', from: '1×', to: '8×' })
    expect(statChanges(['scanner-1'], 'scanner-2').map((change) => change.key)).toEqual(['mineralFilter', 'scanRange'])
  })

  it('counts stacked parts for the model', () => {
    const levels = partLevels(['battery-pack', 'battery-dense', 'antenna-mast'], 'battery-solid')
    expect(levels.get('battery')).toBe(3)
    expect(levels.get('antenna')).toBe(1)
    expect(partLevels(['battery-pack'], 'battery-pack').get('battery')).toBe(1)
    expect(partLevels(['battery-solid']).get('battery')).toBe(1)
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
      // Every heavy part settles more slowly; 75 s from 150 m still leaves it airborne.
      const recovered = simulateFlight(falling, { pitch: 0, roll: 0, yaw: 0, collective: 0, controlMode: 'assisted' }, 75, config, flat)
      expect(recovered.airborne).toBe(true)
      expect(Math.abs(recovered.velocity.y)).toBeLessThan(0.2)
    }
  })

  it('climbs a 150 m ledge on stock rotors with the required tools and stacked packs', () => {
    const tools = ['scoop-1', 'sampler-1', 'spectrometer', 'light-1', 'radar-1']
    for (const owned of [tools, [...tools, 'battery-pack', 'battery-dense', 'battery-solid']]) {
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
    const input: FlightInput = { pitch: -0.57, roll: 0, yaw: 0, collective: 0, controlMode: 'assisted' }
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
    expect(metres).toBeLessThan(2400)
  })
})
