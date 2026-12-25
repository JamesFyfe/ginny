/**
 * The upgrade Ginny is working toward (docs/upgrades.md, "The next upgrade"): the one the
 * player tracks, else the tool a coming mission needs, else the one nearest to done. It
 * says what is still missing and where the nearest patch of it is.
 */
import { deposits as allDeposits, type Deposit } from '../config/deposits.ts'
import { workshopTuning } from '../config/workshop.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining, type DepositState } from './deposits.ts'
import { sampleMaterial } from './lab.ts'
import { materialName } from './materials.ts'
import { availableUpgrades, buyCheck, comingTools, missingMaterials, toolsFor, type ShopState, type UpgradeDef } from './upgrades.ts'

export type GoalNeed = {
  material: string
  name: string
  need: number
  /** Units in Percy's store. */
  have: number
  /** Units in the sample box or the lab. */
  coming: number
}

export type UpgradeGoal = {
  def: UpgradeDef
  /** The player chose it. */
  tracked: boolean
  needs: GoalNeed[]
  /** The workshop would fit it now. */
  ready: boolean
}

/** The goal once the first patch is home: before that the missions are lesson enough. */
export function liveGoal(campaign: Campaign): UpgradeGoal | null {
  if (!campaign.missions.some((state) => state.id === workshopTuning.goalFrom && state.status === 'complete')) return null
  return upgradeGoal(campaign)
}

/** How much is left to earn and collect for `def`, for putting the nearest first. */
export function effortLeft(campaign: Pick<Campaign, 'insight' | 'store'>, def: UpgradeDef): number {
  const units = Object.values(missingMaterials(campaign, def)).reduce((sum, count) => sum + count, 0)
  return Math.max(0, def.cost - campaign.insight) + units * workshopTuning.goalUnitEffort
}

/** The upgrade to work toward now, or null when there is none on offer. */
export function upgradeGoal(campaign: ShopState & Pick<Campaign, 'goal' | 'carried' | 'analyses'>): UpgradeGoal | null {
  const offers = availableUpgrades(campaign)
  const tracked = offers.find((def) => def.id === campaign.goal)
  const nearest = [...offers].sort((a, b) => effortLeft(campaign, a) - effortLeft(campaign, b))[0]
  const def = tracked ?? comingTools(campaign)[0] ?? nearest
  if (!def) return null
  return {
    def,
    tracked: tracked !== undefined,
    needs: Object.entries(def.materials ?? {}).map(([material, need]) => ({
      material,
      name: materialName(material),
      need,
      have: campaign.store[material] ?? 0,
      coming: [...campaign.carried, ...campaign.analyses].filter((item) => sampleMaterial(item) === material).length,
    })),
    ready: buyCheck(campaign, def.id) === 'ok',
  }
}

export type Patch = { deposit: Deposit; metres: number }

/** The nearest patch of `material` to (x, z) that still gives a sample, or null when they are all used up. */
export function nearestPatch(
  campaign: DepositState,
  material: string,
  x: number,
  z: number,
  list: readonly Deposit[] = allDeposits,
): Patch | null {
  let best: Patch | null = null
  for (const deposit of list) {
    if (deposit.material !== material) continue
    const metres = Math.hypot(deposit.x - x, deposit.z - z)
    if ((best && metres >= best.metres) || !depositRemaining(campaign, deposit)) continue
    best = { deposit, metres }
  }
  return best
}

/**
 * The patch to fly to for the goal: the nearest one of a material it is still short of,
 * counting what is in the box and the lab. Null when nothing is missing, or Ginny has no
 * tool for it yet.
 */
export function goalPatch(campaign: DepositState & Pick<Campaign, 'owned'>, goal: UpgradeGoal | null, x: number, z: number): Patch | null {
  const tools = toolsFor(campaign.owned)
  let best: Patch | null = null
  for (const need of goal?.needs ?? []) {
    if (need.have + need.coming >= need.need) continue
    const patch = nearestPatch(campaign, need.material, x, z)
    if (patch && tools.includes(patch.deposit.tool) && (!best || patch.metres < best.metres)) best = patch
  }
  return best
}

/** "140 m", "1.2 km": to the ten metres, as patches are a few metres across. */
export function formatPatchMetres(metres: number): string {
  if (metres >= 995) return `${(metres / 1000).toFixed(1)} km`
  return `${Math.max(10, Math.round(metres / 10) * 10)} m`
}

/** Track `id`, or stop tracking it when it already is. */
export function trackUpgrade(campaign: Campaign, id: string): Campaign {
  return { ...campaign, goal: campaign.goal === id ? undefined : id }
}
