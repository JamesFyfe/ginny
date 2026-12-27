/**
 * How the workshop lays out what it offers: what can go on now, on top, then what still
 * needs collecting, the nearest to done first.
 */
import type { Campaign } from './campaign.ts'
import { effortLeft } from './goal.ts'
import { availableUpgrades, buyCheck, neededTool, upgrades, type UpgradeDef } from './upgrades.ts'

/** The upgrades for the top of the list: the tool the next mission needs, bought or not, then all that can be fitted now. */
export function topShelf(campaign: Campaign, defs: readonly UpgradeDef[] = upgrades): string[] {
  const needed = neededTool(campaign, defs)?.tool.id
  return availableUpgrades(campaign, defs)
    .filter((def) => def.id === needed || buyCheck(campaign, def.id, defs) === 'ok')
    .map((def) => def.id)
}

export type Shelves = { top: UpgradeDef[]; rest: UpgradeDef[] }

/**
 * Lays out what is on offer. `top` is the top shelf as it was when the window opened, so
 * nothing jumps about while the player reads: a part only leaves it once it is fitted.
 */
export function shelves(campaign: Campaign, top: readonly string[], defs: readonly UpgradeDef[] = upgrades): Shelves {
  const offers = availableUpgrades(campaign, defs)
  return {
    top: top.flatMap((id) => offers.find((def) => def.id === id) ?? []),
    rest: offers
      .filter((def) => !top.includes(def.id))
      .sort((a, b) => effortLeft(campaign, a) - effortLeft(campaign, b)),
  }
}
