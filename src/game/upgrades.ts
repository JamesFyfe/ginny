/**
 * Upgrades the rover's arm installs, and the configs they derive.
 * Effects in upgrades.json are either added amounts (capacity, panel, charge,
 * radio range: owned parts add together), scales (multiplied together), added
 * mass (summed), or on/off flags and a few highest-owned targets (zoom, carry,
 * store slots).
 */

import upgradesJson from '../content/upgrades.json'
import { campaignTuning, dustTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { storeTuning } from '../config/deposits.ts'
import { radioTuning, type RadioConfig } from '../config/radio.ts'
import { legTuning } from '../config/legs.ts'
import { cameraTuning, flightTuning } from '../config/tuning.ts'
import type { Campaign } from './campaign.ts'
import type { DustConfig } from './dust.ts'
import type { FlightConfig } from './flight.ts'
import type { BatteryConfig } from './power.ts'
import { formatCounts, materialById, type MaterialCounts } from './materials.ts'
import type { InstrumentKind, SampleTool } from './mission.ts'

export { materialIds, materialName } from './materials.ts'

export const upgradeParts = [
  'battery',
  'antenna',
  'solar',
  'chargeLink',
  'rotors',
  'legs',
  'coating',
  'longBlades',
  'gyro',
  'camera',
  'spectrometer',
  'scoop',
  'radar',
  'flashlight',
  'heater',
  'rack',
  'filter',
] as const

export type UpgradePart = (typeof upgradeParts)[number]

export type UpgradeEffects = {
  /** Added pack size, Wh. Owned packs add together. */
  capacityWh?: number
  /** Added panel peak, W. Owned cell parts add together. */
  panelPeakWatts?: number
  /** Added watts Percy feeds in when Ginny is parked on its pad. Charge parts add together. */
  percyChargeWatts?: number
  /** Added radio range from the mast, m. */
  radioRangeMetres?: number
  /** Multiplies the radio's rate at zero distance. */
  linkRateScale?: number
  /** Multiplies the radio's falloff distance, so the rate holds up further out. */
  linkFalloffScale?: number
  /** Added to the craft's mass, kg. */
  massKg?: number
  /** Multiplies hover power at the same weight (better blades). */
  hoverPowerScale?: number
  /** Multiplies full-collective thrust (better blades). */
  thrustScale?: number
  /** Multiplies the touchdown speed and skid load a leg survives before it breaks. */
  legStrengthScale?: number
  /** Added to the touchdown speed the legs take without damage, m/s (legTuning.safeTouchdown). */
  safeTouchdownBonus?: number
  /** Multiplies the leg damage a hard landing does. */
  legDamageScale?: number
  /** Leg shock absorbers: how fast a bounce dies away while a foot is down, 1/s. Adds up. */
  legDamping?: number
  /** Multiplies how fast rotor wash coats the solar panel. */
  dustRateScale?: number
  /** Multiplies how much of the wind pushes the craft. */
  windScale?: number
  /** 1: the landing light is fitted (toggle with L). */
  landingLight?: number
  /** 1: the drill sampler is fitted, so drill samples can be taken. */
  drill?: number
  /** 1: the sample scoop is fitted, so loose samples can be taken. */
  scoop?: number
  /** Samples Ginny can carry at once, target. Default 1. */
  carryCapacity?: number
  /** 1: the spectrometer is fitted. */
  spectrometer?: number
  /** 1: the ground radar is fitted. */
  radar?: number
  /** The onboard camera's top zoom, target (Camera II). Default cameraTuning.zoomStockMax. */
  maxZoom?: number
  /** 1: the mineral filter is fitted: the onboard camera outlines deposits in range, by material. */
  mineralFilter?: number
  /** Units Percy's store holds, target. Default storeTuning.baseSlots. */
  storeSlots?: number
}

export type UpgradeDef = {
  id: string
  name: string
  part: UpgradePart
  description: string
  cost: number
  /** Offered once the rover has reached this stop. */
  stop: number
  effects: UpgradeEffects
  /** Units of each material (materials.json ids) the install uses up from Percy's store. */
  materials?: MaterialCounts
}

/** Whether Percy's store holds every material `def` needs. True when it needs none. */
export function hasMaterials(campaign: Partial<Pick<Campaign, 'store'>>, def: UpgradeDef): boolean {
  return Object.keys(missingMaterials(campaign, def)).length === 0
}

/** What the store is short of for `def`, unit counts by material. Empty when it has it all. */
export function missingMaterials(campaign: Partial<Pick<Campaign, 'store'>>, def: UpgradeDef): MaterialCounts {
  const missing: MaterialCounts = {}
  for (const [id, count] of Object.entries(def.materials ?? {})) {
    const short = count - (campaign.store?.[id] ?? 0)
    if (short > 0) missing[id] = short
  }
  return missing
}

/** Upgrades that use a material, with how many units each takes, in content order. */
export function materialUses(id: string, defs: readonly UpgradeDef[] = upgrades): { def: UpgradeDef; count: number }[] {
  return defs.flatMap((def) => {
    const count = def.materials?.[id] ?? 0
    return count > 0 ? [{ def, count }] : []
  })
}

const effectKeys = [
  'capacityWh',
  'panelPeakWatts',
  'percyChargeWatts',
  'radioRangeMetres',
  'linkRateScale',
  'linkFalloffScale',
  'massKg',
  'hoverPowerScale',
  'thrustScale',
  'legStrengthScale',
  'safeTouchdownBonus',
  'legDamageScale',
  'legDamping',
  'dustRateScale',
  'windScale',
  'landingLight',
  'drill',
  'scoop',
  'carryCapacity',
  'spectrometer',
  'radar',
  'maxZoom',
  'mineralFilter',
  'storeSlots',
] as const satisfies readonly (keyof UpgradeEffects)[]

const scaleKeys = [
  'linkRateScale',
  'linkFalloffScale',
  'hoverPowerScale',
  'thrustScale',
  'legStrengthScale',
  'legDamageScale',
  'dustRateScale',
  'windScale',
] as const satisfies readonly (keyof UpgradeEffects)[]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(obj: Record<string, unknown>, key: string, label: string): string {
  const value = obj[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label}: "${key}" must be a non-empty string`)
  }
  return value
}

function requireNumber(obj: Record<string, unknown>, key: string, label: string): number {
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${label}: "${key}" must be a non-negative number`)
  }
  return value
}

function parseEffects(raw: unknown, label: string): UpgradeEffects {
  if (!isRecord(raw)) throw new Error(`${label}: "effects" must be an object`)
  const effects: UpgradeEffects = {}
  for (const key of Object.keys(raw)) {
    if (!(effectKeys as readonly string[]).includes(key)) {
      throw new Error(`${label}: unknown effect "${key}"`)
    }
    const value = raw[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`${label}: effect "${key}" must be a non-negative number`)
    }
    effects[key as keyof UpgradeEffects] = value
  }
  for (const key of scaleKeys) {
    if (effects[key] === 0) throw new Error(`${label}: effect "${key}" cannot be 0`)
  }
  return effects
}

function parseUpgradeDef(raw: unknown, index: number): UpgradeDef {
  const label = `upgrades[${index}]`
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const part = requireString(raw, 'part', label)
  if (!(upgradeParts as readonly string[]).includes(part)) {
    throw new Error(`${label}: unknown part "${part}"`)
  }
  const stop = requireNumber(raw, 'stop', label)
  if (!Number.isInteger(stop)) throw new Error(`${label}: "stop" must be a whole number`)
  return {
    id: requireString(raw, 'id', label),
    name: requireString(raw, 'name', label),
    part: part as UpgradePart,
    description: requireString(raw, 'description', label),
    cost: requireNumber(raw, 'cost', label),
    stop,
    effects: parseEffects(raw.effects, label),
    ...(raw.materials === undefined ? {} : { materials: parseMaterialCounts(raw.materials, label) }),
  }
}

function parseMaterialCounts(raw: unknown, label: string): MaterialCounts {
  if (!isRecord(raw)) throw new Error(`${label}: "materials" must be an object of unit counts`)
  const counts: MaterialCounts = {}
  for (const [id, count] of Object.entries(raw)) {
    if (!materialById(id)) throw new Error(`${label}: unknown material "${id}"`)
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
      throw new Error(`${label}: material "${id}" needs a whole number of units, 1 or more`)
    }
    counts[id] = count
  }
  return counts
}

export function parseUpgrades(raw: unknown): UpgradeDef[] {
  if (!Array.isArray(raw)) throw new Error('upgrades must be an array')
  const defs = raw.map((entry, index) => parseUpgradeDef(entry, index))
  const seen = new Set<string>()
  for (const def of defs) {
    if (seen.has(def.id)) throw new Error(`upgrades: duplicate id "${def.id}"`)
    seen.add(def.id)
  }
  return defs
}

export const upgrades: readonly UpgradeDef[] = Object.freeze(parseUpgrades(upgradesJson))

export function upgradeById(id: string, defs: readonly UpgradeDef[] = upgrades): UpgradeDef | undefined {
  return defs.find((def) => def.id === id)
}

/** Owned parts kept by saves from before the workshop split its numbered ladders. */
const legacyParts = new Map([
  ['battery-1', 'battery-pack'],
  ['battery-2', 'battery-dense'],
  ['battery-3', 'battery-deep'],
  ['antenna-1', 'antenna-mast'],
  ['antenna-2', 'antenna-power'],
  ['solar-1', 'solar-wide'],
  ['solar-2', 'solar-grade'],
  ['charge-1', 'charge-lead'],
  ['charge-2', 'charge-converter'],
  ['rotors-2', 'rotors-motors'],
])

export function normalizeOwned(owned: readonly string[]): string[] {
  return [...new Set(owned.map((id) => legacyParts.get(id) ?? id))]
}

/* Queries */

export function isOwned(campaign: Pick<Campaign, 'owned'>, id: string): boolean {
  return campaign.owned.includes(id)
}

export function isOffered(campaign: Pick<Campaign, 'rover'>, def: UpgradeDef): boolean {
  return campaign.rover.stop >= def.stop
}

export function canAfford(campaign: Pick<Campaign, 'insight'>, def: UpgradeDef): boolean {
  return campaign.insight >= def.cost
}

/** Everything on offer at this stop, owned ones included, in content order. */
export function offeredUpgrades(
  campaign: Pick<Campaign, 'rover'>,
  defs: readonly UpgradeDef[] = upgrades,
): UpgradeDef[] {
  return defs.filter((def) => isOffered(campaign, def))
}

/** The drill fits on the scoop arm. Other parts install independently. */
export function missingPrerequisite(
  campaign: Pick<Campaign, 'owned'>,
  def: UpgradeDef,
  defs: readonly UpgradeDef[] = upgrades,
): UpgradeDef | undefined {
  if (!def.effects.drill) return undefined
  return defs.find((other) => other.effects.scoop && !isOwned(campaign, other.id))
}

/** What the workshop shows: on offer here and not yet installed, in content order. */
export function availableUpgrades(
  campaign: Pick<Campaign, 'rover' | 'owned'>,
  defs: readonly UpgradeDef[] = upgrades,
): UpgradeDef[] {
  return defs.filter((def) => isOffered(campaign, def) && !isOwned(campaign, def.id) && !missingPrerequisite(campaign, def, defs))
}

/** Upgrades first offered on arriving at a stop after `fromStop`, up to and including `toStop`. */
export function newlyOffered(fromStop: number, toStop: number, defs: readonly UpgradeDef[] = upgrades): UpgradeDef[] {
  return defs.filter((def) => def.stop > fromStop && def.stop <= toStop)
}

/** Upgrades a later stop will offer. */
export function upcomingUpgrades(
  campaign: Pick<Campaign, 'rover'>,
  defs: readonly UpgradeDef[] = upgrades,
): UpgradeDef[] {
  return defs.filter((def) => !isOffered(campaign, def))
}

export type BuyCheck = 'ok' | 'unknown' | 'owned' | 'not-offered' | 'prerequisite' | 'insight' | 'material'

export function buyCheck(
  campaign: Pick<Campaign, 'owned' | 'rover' | 'insight'> & Partial<Pick<Campaign, 'store'>>,
  id: string,
  defs: readonly UpgradeDef[] = upgrades,
): BuyCheck {
  const def = upgradeById(id, defs)
  if (!def) return 'unknown'
  if (isOwned(campaign, id)) return 'owned'
  if (!isOffered(campaign, def)) return 'not-offered'
  if (missingPrerequisite(campaign, def, defs)) return 'prerequisite'
  if (!canAfford(campaign, def)) return 'insight'
  if (!hasMaterials(campaign, def)) return 'material'
  return 'ok'
}

/**
 * Pays for an upgrade and hands it to Percy's arm. It counts as installed only
 * once finishInstall runs, after the arm has fitted it. `ok` is false, with a
 * notice saying why, when it cannot be bought.
 */
export function beginInstall(
  campaign: Campaign,
  id: string,
  defs: readonly UpgradeDef[] = upgrades,
): { campaign: Campaign; ok: boolean } {
  const check = buyCheck(campaign, id, defs)
  const def = upgradeById(id, defs)
  if (check !== 'ok' || !def) return { campaign: hint(campaign, buyNotice(check, def)), ok: false }
  // The player bought it and watches it go on: no update for that. Its materials are used up.
  return { campaign: { ...campaign, insight: campaign.insight - def.cost, store: spendMaterials(campaign.store, def) }, ok: true }
}

function spendMaterials(store: MaterialCounts, def: UpgradeDef): MaterialCounts {
  if (!def.materials) return store
  const next = { ...store }
  for (const [id, count] of Object.entries(def.materials)) {
    const left = (next[id] ?? 0) - count
    if (left > 0) next[id] = left
    else delete next[id]
  }
  return next
}

/** The arm is done: the upgrade is on the craft. The stored battery charge stays as it is. */
export function finishInstall(campaign: Campaign, id: string, defs: readonly UpgradeDef[] = upgrades): Campaign {
  const def = upgradeById(id, defs)
  if (!def || isOwned(campaign, id)) return campaign
  return { ...campaign, owned: [...campaign.owned, def.id] }
}

/** Pays and installs at once, skipping the arm's work. For tests and tools. */
export function buyUpgrade(
  campaign: Campaign,
  id: string,
  defs: readonly UpgradeDef[] = upgrades,
): Campaign {
  const started = beginInstall(campaign, id, defs)
  if (!started.ok) return started.campaign
  const def = upgradeById(id, defs)!
  return { ...started.campaign, owned: [...campaign.owned, def.id] }
}

function buyNotice(check: BuyCheck, def: UpgradeDef | undefined): string {
  if (!def || check === 'unknown') return 'That upgrade does not exist.'
  if (check === 'owned') return `${def.name} is already installed.`
  if (check === 'not-offered') return `${def.name} is not on offer at this stop.`
  if (check === 'prerequisite') return `${def.name} needs the Sample scoop first.`
  if (check === 'material') return `${def.name} needs ${formatCounts(def.materials ?? {})} in Percy's store.`
  return `${def.name} needs ${def.cost} Insight.`
}

function hint(campaign: Campaign, text: string): Campaign {
  return { ...campaign, hint: text, hintId: campaign.hintId + 1 }
}

/** Parts with at least one upgrade installed, for the model. */
export function ownedParts(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): Set<UpgradePart> {
  const parts = new Set<UpgradePart>()
  for (const id of owned) {
    const def = upgradeById(id, defs)
    if (def) parts.add(def.part)
  }
  return parts
}

/**
 * How many upgrades of each part are installed, for the model. Stacking parts
 * each add one. An id in `extra` (the one being fitted) counts too.
 */
export function partLevels(
  owned: readonly string[],
  extra?: string,
  defs: readonly UpgradeDef[] = upgrades,
): Map<UpgradePart, number> {
  const levels = new Map<UpgradePart, number>()
  for (const id of new Set(extra ? [...owned, extra] : owned)) {
    const def = upgradeById(id, defs)
    if (def) levels.set(def.part, (levels.get(def.part) ?? 0) + 1)
  }
  return levels
}

/* Derived configs */

type Combined = {
  capacityWh?: number
  panelPeakWatts?: number
  percyChargeWatts?: number
  radioRangeMetres?: number
  linkRateScale: number
  linkFalloffScale: number
  massKg: number
  hoverPowerScale: number
  thrustScale: number
  legStrengthScale: number
  safeTouchdownBonus: number
  legDamageScale: number
  legDamping: number
  dustRateScale: number
  windScale: number
}

function combine(owned: readonly string[], defs: readonly UpgradeDef[]): Combined {
  const total: Combined = {
    linkRateScale: 1,
    linkFalloffScale: 1,
    massKg: 0,
    hoverPowerScale: 1,
    thrustScale: 1,
    legStrengthScale: 1,
    safeTouchdownBonus: 0,
    legDamageScale: 1,
    legDamping: 0,
    dustRateScale: 1,
    windScale: 1,
  }
  const add = (current: number | undefined, value: number | undefined) =>
    value == null ? current : (current ?? 0) + value
  for (const id of new Set(owned)) {
    const effects = upgradeById(id, defs)?.effects
    if (!effects) continue
    total.capacityWh = add(total.capacityWh, effects.capacityWh)
    total.panelPeakWatts = add(total.panelPeakWatts, effects.panelPeakWatts)
    total.percyChargeWatts = add(total.percyChargeWatts, effects.percyChargeWatts)
    total.radioRangeMetres = add(total.radioRangeMetres, effects.radioRangeMetres)
    total.linkRateScale *= effects.linkRateScale ?? 1
    total.linkFalloffScale *= effects.linkFalloffScale ?? 1
    total.massKg += effects.massKg ?? 0
    total.hoverPowerScale *= effects.hoverPowerScale ?? 1
    total.thrustScale *= effects.thrustScale ?? 1
    total.legStrengthScale *= effects.legStrengthScale ?? 1
    total.safeTouchdownBonus += effects.safeTouchdownBonus ?? 0
    total.legDamageScale *= effects.legDamageScale ?? 1
    total.legDamping += effects.legDamping ?? 0
    total.dustRateScale *= effects.dustRateScale ?? 1
    total.windScale *= effects.windScale ?? 1
  }
  return total
}

export function powerConfigFor(
  owned: readonly string[],
  base: BatteryConfig = powerTuning,
  defs: readonly UpgradeDef[] = upgrades,
): BatteryConfig {
  const total = combine(owned, defs)
  return {
    ...base,
    capacityWh: base.capacityWh + (total.capacityWh ?? 0),
    panelPeakWatts: base.panelPeakWatts + (total.panelPeakWatts ?? 0),
  }
}

export function radioConfigFor(
  owned: readonly string[],
  base: RadioConfig = radioTuning,
  defs: readonly UpgradeDef[] = upgrades,
): RadioConfig {
  const total = combine(owned, defs)
  return {
    nearBytesPerSecond: base.nearBytesPerSecond * total.linkRateScale,
    falloffMetres: base.falloffMetres * total.linkFalloffScale,
    maxRangeMetres: base.maxRangeMetres + (total.radioRangeMetres ?? 0),
  }
}

/**
 * Same rotors, heavier craft: full thrust stays T = TWR₀·m₀·g·thrustScale, so
 *   TWR = TWR₀ · thrustScale · m₀ / m.
 * Hover power follows momentum theory, P ∝ T^1.5 at hover (T = m·g):
 *   P_hover = P₀ · (m / m₀)^1.5 · hoverPowerScale.
 * Power at full rotor (P_hover · TWR^1.5) is then unchanged by mass alone.
 * Inertia scales with mass, and the assisted tilt limit never passes
 * acos(1 / TWR), where full thrust stops holding altitude. Stronger legs raise
 * the touchdown speed and skid load a leg survives.
 */
export function flightConfigFor(
  base: FlightConfig,
  owned: readonly string[],
  defs: readonly UpgradeDef[] = upgrades,
): FlightConfig {
  const key = owned.join(',')
  if (cache && cache.base === base && cache.key === key && cache.defs === defs) return cache.config
  const total = combine(owned, defs)
  let config = base
  if (total.legStrengthScale !== 1 || total.legDamping !== 0) {
    config = {
      ...config,
      hardLandingSpeed: base.hardLandingSpeed * total.legStrengthScale,
      legBreakImpulse: base.legBreakImpulse * total.legStrengthScale,
      legDamping: (base.legDamping ?? 0) + total.legDamping,
    }
  }
  if (total.massKg !== 0 || total.hoverPowerScale !== 1 || total.thrustScale !== 1) {
    const mass = base.mass + total.massKg
    const ratio = mass / base.mass
    const thrustToWeight = (base.thrustToWeight * total.thrustScale) / ratio
    const tiltLimit = thrustToWeight > 1 ? Math.acos(1 / thrustToWeight) : 0
    config = {
      ...config,
      mass,
      thrustToWeight,
      // Keep the stock fall-recovery margin when the added mass would make
      // the assisted rotor cap too low to lift the craft. Full power is unchanged.
      hoverRotorMax: Math.min(1, base.hoverRotorMax * Math.sqrt(Math.max(1, ratio / total.thrustScale))),
      hoverPowerWatts: base.hoverPowerWatts * ratio ** 1.5 * total.hoverPowerScale,
      inertia: base.inertia * ratio,
      maxTilt: Math.min(base.maxTilt, tiltLimit),
    }
  }
  cache = { base, key, defs, config }
  return config
}

let cache: { base: FlightConfig; key: string; defs: readonly UpgradeDef[]; config: FlightConfig } | null = null

/** What the fitted legs take: the safe touchdown speed, m/s, and the share of damage a hard landing does. */
export type LegStats = { safeTouchdown: number; damageScale: number }

export function legStatsFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): LegStats {
  const total = combine(owned, defs)
  return { safeTouchdown: legTuning.safeTouchdown + total.safeTouchdownBonus, damageScale: total.legDamageScale }
}

/* Small helpers so callers don't thread owned lists around */

export function powerFor(campaign: Pick<Campaign, 'owned'>): BatteryConfig {
  return powerConfigFor(campaign.owned)
}

/** Watts Percy's umbilical can feed, with the charge lead and converter fitted. */
export function percyChargeFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): number {
  return campaignTuning.percyChargeWatts + (combine(owned, defs).percyChargeWatts ?? 0)
}

export function radioFor(campaign: Pick<Campaign, 'owned'>): RadioConfig {
  return radioConfigFor(campaign.owned)
}

/** Panel dust with the owned coating: it builds slower. */
export function dustConfigFor(
  owned: readonly string[],
  base: DustConfig = dustTuning,
  defs: readonly UpgradeDef[] = upgrades,
): DustConfig {
  const scale = combine(owned, defs).dustRateScale
  return scale === 1 ? base : { ...base, perSecond: base.perSecond * scale }
}

/** How much of the wind the craft feels with what is owned, 1 for stock. */
export function windScaleFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): number {
  return combine(owned, defs).windScale
}

/* Stats, for the workshop */

/** The numbers the workshop shows for Ginny as fitted. */
export type CraftStats = {
  massKg: number
  capacityWh: number
  hoverPowerWatts: number
  /** Seconds a full pack holds a hover out of ground effect. */
  hoverSeconds: number
  thrustToWeight: number
  panelPeakWatts: number
  /** Watts from Percy when parked on its pad. */
  percyChargeWatts: number
  /** Best link rate, right beside Percy, kilobits per second. */
  peakUploadKbps: number
  radioRangeMetres: number
  /** Fastest touchdown the legs take without damage, m/s. */
  safeLandingSpeed: number
  /** Touchdown speed that breaks a sound leg, m/s. */
  legBreakSpeed: number
  /** Share of the stock leg damage a hard landing does, 1 is stock. */
  legDamage: number
  /** Share of the stock dust build-up, 1 is stock. */
  dustRate: number
  /** Share of the wind's push the craft feels, 1 is stock. */
  windFelt: number
  /** Samples Ginny can carry at once. */
  carryCapacity: number
  /** 1 with the drill sampler fitted. */
  drill: number
  /** 1 with the sample scoop fitted. */
  scoop: number
  /** 1 with the spectrometer fitted. */
  spectrometer: number
  /** 1 with the ground radar fitted. */
  radar: number
  /** 1 with the landing light fitted. */
  landingLight: number
  /** The onboard camera's top zoom, ×. */
  maxZoom: number
  /** 1 with the mineral filter fitted. */
  mineralFilter: number
  /** Units Percy's store holds. */
  storeSlots: number
}

export function craftStats(
  owned: readonly string[],
  base: FlightConfig = flightTuning,
  defs: readonly UpgradeDef[] = upgrades,
): CraftStats {
  const flight = flightConfigFor(base, owned, defs)
  const power = powerConfigFor(owned, powerTuning, defs)
  const radio = radioConfigFor(owned, radioTuning, defs)
  const total = combine(owned, defs)
  return {
    massKg: flight.mass,
    capacityWh: power.capacityWh,
    hoverPowerWatts: flight.hoverPowerWatts,
    hoverSeconds: (power.capacityWh * 3600) / flight.hoverPowerWatts,
    thrustToWeight: flight.thrustToWeight,
    panelPeakWatts: power.panelPeakWatts,
    percyChargeWatts: percyChargeFor(owned, defs),
    peakUploadKbps: (radio.nearBytesPerSecond * 8) / 1000,
    radioRangeMetres: radio.maxRangeMetres,
    safeLandingSpeed: legStatsFor(owned, defs).safeTouchdown,
    legBreakSpeed: flight.hardLandingSpeed,
    legDamage: total.legDamageScale,
    dustRate: total.dustRateScale,
    windFelt: total.windScale,
    carryCapacity: carryCapacityFor(owned, defs),
    drill: hasEffect(owned, 'drill', defs) ? 1 : 0,
    scoop: hasEffect(owned, 'scoop', defs) ? 1 : 0,
    spectrometer: hasEffect(owned, 'spectrometer', defs) ? 1 : 0,
    radar: hasEffect(owned, 'radar', defs) ? 1 : 0,
    landingLight: hasLandingLight(owned, defs) ? 1 : 0,
    maxZoom: maxZoomFor(owned, defs),
    mineralFilter: hasMineralFilter(owned, defs) ? 1 : 0,
    storeSlots: storeSlotsFor(owned, defs),
  }
}

export type StatKey = keyof CraftStats

type StatSpec = {
  label: string
  /** Higher is better, or lower is. */
  better: 'higher' | 'lower'
  format: (value: number) => string
  /** Smaller changes than this are not worth a line. */
  epsilon: number
}

function minutesSeconds(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const fitted = (value: number) => (value > 0 ? 'fitted' : 'none')

export const statSpecs: Record<StatKey, StatSpec> = {
  massKg: { label: 'Mass', better: 'lower', format: (v) => `${v.toFixed(2)} kg`, epsilon: 0.001 },
  capacityWh: { label: 'Battery', better: 'higher', format: (v) => `${+v.toFixed(1)} Wh`, epsilon: 0.01 },
  hoverSeconds: { label: 'Hover time', better: 'higher', format: minutesSeconds, epsilon: 0.5 },
  hoverPowerWatts: { label: 'Hover draw', better: 'lower', format: (v) => `${Math.round(v)} W`, epsilon: 0.5 },
  thrustToWeight: { label: 'Thrust / weight', better: 'higher', format: (v) => v.toFixed(2), epsilon: 0.005 },
  panelPeakWatts: { label: 'Solar peak', better: 'higher', format: (v) => `${+v.toFixed(1)} W`, epsilon: 0.05 },
  percyChargeWatts: { label: 'Percy charge', better: 'higher', format: (v) => `${Math.round(v)} W`, epsilon: 0.5 },
  peakUploadKbps: { label: 'Peak upload', better: 'higher', format: (v) => `${Math.round(v)} kbps`, epsilon: 0.5 },
  radioRangeMetres: { label: 'Radio range', better: 'higher', format: (v) => `${Math.round(v)} m`, epsilon: 0.5 },
  safeLandingSpeed: { label: 'Safe touchdown', better: 'higher', format: (v) => `${v.toFixed(1)} m/s`, epsilon: 0.05 },
  legBreakSpeed: { label: 'Leg-breaking touchdown', better: 'higher', format: (v) => `${v.toFixed(1)} m/s`, epsilon: 0.05 },
  legDamage: { label: 'Leg damage taken', better: 'lower', format: percent, epsilon: 0.005 },
  dustRate: { label: 'Panel dust build-up', better: 'lower', format: percent, epsilon: 0.005 },
  windFelt: { label: 'Gust push', better: 'lower', format: percent, epsilon: 0.005 },
  carryCapacity: {
    label: 'Sample box',
    better: 'higher',
    format: (v) => `${v} ${v === 1 ? 'sample' : 'samples'}`,
    epsilon: 0.5,
  },
  drill: { label: 'Rock drill', better: 'higher', format: fitted, epsilon: 0.5 },
  scoop: { label: 'Sample scoop', better: 'higher', format: fitted, epsilon: 0.5 },
  spectrometer: { label: 'Spectrometer', better: 'higher', format: fitted, epsilon: 0.5 },
  radar: { label: 'Ground radar', better: 'higher', format: fitted, epsilon: 0.5 },
  landingLight: { label: 'Landing light', better: 'higher', format: fitted, epsilon: 0.5 },
  maxZoom: { label: 'Camera zoom', better: 'higher', format: (v) => `${+v.toFixed(1)}×`, epsilon: 0.05 },
  mineralFilter: { label: 'Mineral filter', better: 'higher', format: fitted, epsilon: 0.5 },
  storeSlots: { label: "Percy's store", better: 'higher', format: (v) => `${v} units`, epsilon: 0.5 },
}

/** The stats the workshop lists for Ginny, in order. Others appear only as changes. */
export const shownStats: readonly StatKey[] = [
  'massKg',
  'capacityWh',
  'hoverSeconds',
  'thrustToWeight',
  'panelPeakWatts',
  'percyChargeWatts',
  'peakUploadKbps',
  'radioRangeMetres',
  'safeLandingSpeed',
  'carryCapacity',
]

const changeOrder: readonly StatKey[] = [
  'scoop',
  'drill',
  'carryCapacity',
  'spectrometer',
  'radar',
  'landingLight',
  'mineralFilter',
  'maxZoom',
  'storeSlots',
  'capacityWh',
  'peakUploadKbps',
  'radioRangeMetres',
  'panelPeakWatts',
  'percyChargeWatts',
  'safeLandingSpeed',
  'legDamage',
  'legBreakSpeed',
  'dustRate',
  'windFelt',
  'hoverSeconds',
  'hoverPowerWatts',
  'thrustToWeight',
  'massKg',
]

export type StatChange = {
  key: StatKey
  label: string
  from: string
  to: string
  improves: boolean
}

/** What installing `id` on top of `owned` would change, best news first and costs last. */
export function statChanges(
  owned: readonly string[],
  id: string,
  base: FlightConfig = flightTuning,
  defs: readonly UpgradeDef[] = upgrades,
): StatChange[] {
  const before = craftStats(owned, base, defs)
  const after = craftStats([...owned, id], base, defs)
  const changes: StatChange[] = []
  for (const key of changeOrder) {
    const spec = statSpecs[key]
    const delta = after[key] - before[key]
    if (Math.abs(delta) < spec.epsilon) continue
    changes.push({
      key,
      label: spec.label,
      from: spec.format(before[key]),
      to: spec.format(after[key]),
      improves: spec.better === 'higher' ? delta > 0 : delta < 0,
    })
  }
  // Gains first, then the costs (usually weight).
  return [...changes.filter((change) => change.improves), ...changes.filter((change) => !change.improves)]
}

/* Equipment queries (Phase A contract). */

function hasEffect(owned: readonly string[], key: keyof UpgradeEffects, defs: readonly UpgradeDef[]): boolean {
  return owned.some((id) => (upgradeById(id, defs)?.effects[key] ?? 0) > 0)
}

export function hasLandingLight(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): boolean {
  return hasEffect(owned, 'landingLight', defs)
}

/** The scoop with the Sample scoop; the drill (and a scoop beside it) with the Drill sampler. */
export function toolsFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): SampleTool[] {
  const tools: SampleTool[] = []
  const drill = hasEffect(owned, 'drill', defs)
  if (drill || hasEffect(owned, 'scoop', defs)) tools.push('scoop')
  if (drill) tools.push('drill')
  return tools
}

export function instrumentsFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): InstrumentKind[] {
  const list: InstrumentKind[] = []
  if (hasEffect(owned, 'spectrometer', defs)) list.push('spectrometer')
  if (hasEffect(owned, 'radar', defs)) list.push('radar')
  return list
}

/** Units Percy's store holds: storeTuning.baseSlots, or the highest owned target (the Sample rack). */
export function storeSlotsFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): number {
  let slots: number = storeTuning.baseSlots
  for (const id of owned) slots = Math.max(slots, upgradeById(id, defs)?.effects.storeSlots ?? 0)
  return slots
}

/** Samples Ginny can carry at once: 1, or the highest owned target. */
export function carryCapacityFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): number {
  let capacity = 1
  for (const id of owned) capacity = Math.max(capacity, upgradeById(id, defs)?.effects.carryCapacity ?? 0)
  return capacity
}

/** The onboard camera's top zoom: cameraTuning.zoomStockMax, or the highest owned target (Camera II). */
export function maxZoomFor(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): number {
  let zoom: number = cameraTuning.zoomStockMax
  for (const id of owned) zoom = Math.max(zoom, upgradeById(id, defs)?.effects.maxZoom ?? 0)
  return zoom
}

/** The mineral filter is fitted: the onboard camera outlines deposits in range. */
export function hasMineralFilter(owned: readonly string[], defs: readonly UpgradeDef[] = upgrades): boolean {
  return hasEffect(owned, 'mineralFilter', defs)
}
