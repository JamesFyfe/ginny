/**
 * How the workshop lays out what it offers: the few Ginny can have right now on top,
 * then everything else in a handful of groups that open one at a time.
 */
import type { Campaign } from './campaign.ts'
import { availableUpgrades, buyCheck, neededTool, type UpgradeDef, type UpgradePart } from './upgrades.ts'

export const upgradeGroups = [
  { id: 'flight', name: 'Flight' },
  { id: 'power', name: 'Power' },
  { id: 'science', name: 'Tools and science' },
  { id: 'radio', name: 'Radio and Percy' },
] as const

export type UpgradeGroupId = (typeof upgradeGroups)[number]['id']

const partGroups: Record<UpgradePart, UpgradeGroupId> = {
  rotors: 'flight',
  longBlades: 'flight',
  bladePitch: 'flight',
  motorTune: 'flight',
  gyro: 'flight',
  windFin: 'flight',
  fairing: 'flight',
  legs: 'flight',
  battery: 'power',
  solar: 'power',
  chargeLink: 'power',
  coating: 'power',
  wiper: 'power',
  heater: 'power',
  scoop: 'science',
  sampleBox: 'science',
  camera: 'science',
  lens: 'science',
  filter: 'science',
  spectrometer: 'science',
  radar: 'science',
  scanner: 'science',
  flashlight: 'science',
  antenna: 'radio',
  amplifier: 'radio',
  rack: 'radio',
}

export function upgradeGroup(def: UpgradeDef): UpgradeGroupId {
  return partGroups[def.part]
}

/** The upgrades for the top of the list: the tool the next mission needs, bought or not, then all that can be fitted now. */
export function topShelf(campaign: Campaign): string[] {
  const needed = neededTool(campaign)?.tool.id
  return availableUpgrades(campaign)
    .filter((def) => def.id === needed || buyCheck(campaign, def.id) === 'ok')
    .sort((a, b) => Number(b.id === needed) - Number(a.id === needed))
    .map((def) => def.id)
}

export type Shelves = {
  top: UpgradeDef[]
  /** The rest, by group, in the order of upgradeGroups. Groups with nothing on offer are left out. */
  groups: { id: UpgradeGroupId; name: string; defs: UpgradeDef[] }[]
}

/**
 * Lays out what is on offer. `top` is the top shelf as it was when the window opened, so
 * nothing jumps about while the player reads: a part only leaves it once it is fitted.
 */
export function shelves(campaign: Campaign, top: readonly string[]): Shelves {
  const offers = availableUpgrades(campaign)
  return {
    top: top.flatMap((id) => offers.find((def) => def.id === id) ?? []),
    groups: upgradeGroups
      .map((group) => ({ ...group, defs: offers.filter((def) => !top.includes(def.id) && upgradeGroup(def) === group.id) }))
      .filter((group) => group.defs.length > 0),
  }
}
