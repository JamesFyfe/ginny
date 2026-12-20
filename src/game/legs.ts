/**
 * Landing legs (docs/plan.md "Flight and power targets"). A touchdown at or under the
 * safe speed does nothing; above it, leg damage (0..1, saved in the campaign) grows
 * with the excess vertical speed, sideways speed and tilt. Damage lowers the speed that
 * breaks a leg, down to the safe speed at 100%, and makes landings bounce and catch
 * more. Percy's workshop repairs it for Insight and a unit of basalt sand. A crash
 * rewinds the campaign to liftoff, damage included. Tuning in src/config/legs.ts.
 */
import { campaignTuning } from '../config/campaign.ts'
import { legRepairTuning, legTuning } from '../config/legs.ts'
import { timeTuning } from '../config/time.ts'
import type { Campaign, SleepRun } from './campaign.ts'
import type { FlightConfig, Touchdown } from './flight.ts'
import { formatCounts, type MaterialCounts } from './materials.ts'
import { legStatsFor, type LegStats } from './upgrades.ts'

type LegTuning = typeof legTuning
type RepairTuning = typeof legRepairTuning

/** Damage (0..1) a touchdown adds with these legs. 0 at or under every safe limit. */
export function touchdownDamage(touchdown: Touchdown, legs: LegStats, tuning: LegTuning = legTuning): number {
  const vertical = Math.max(0, touchdown.closing - legs.safeTouchdown)
  const slide = Math.max(0, touchdown.slide - tuning.safeSlide)
  const tilt = Math.max(0, touchdown.tilt - tuning.safeTilt)
  const raw = vertical * tuning.damagePerSpeed + slide * tuning.damagePerSlide + tilt * tuning.damagePerTilt
  return raw * legs.damageScale
}

/**
 * The flight config with the legs as they are: the safe touchdown for warnings and
 * bounce, and a crash threshold that falls from hardLandingSpeed toward the safe
 * touchdown as damage builds (all the way at 100%). Skids catch and snap sooner, and
 * the Sturdy legs' damping fades.
 */
export function withLegs(config: FlightConfig, damage: number, legs: LegStats, tuning: LegTuning = legTuning): FlightConfig {
  const d = Math.min(1, Math.max(0, damage))
  const safe = legs.safeTouchdown
  const hard = Math.max(safe, config.hardLandingSpeed)
  const slideSafe = Math.min(tuning.safeSlide, config.hardLandingSlide)
  const drop = d * tuning.crashDropAtFull
  return {
    ...config,
    safeTouchdown: safe,
    hardLandingSpeed: hard - (hard - safe) * drop,
    hardLandingSlide: config.hardLandingSlide - (config.hardLandingSlide - slideSafe) * drop,
    legBreakImpulse: config.legBreakImpulse * (1 - tuning.gripLossAtFull * d),
    legDamping: config.legDamping ? config.legDamping * (1 - tuning.dampingLossAtFull * d) : config.legDamping,
    legBounce: tuning.bounceAtFull * d,
  }
}

/** The legs as fitted to this campaign, on top of the upgraded flight config. */
export function flightWithLegs(config: FlightConfig, campaign: Pick<Campaign, 'owned' | 'legDamage'>): FlightConfig {
  return withLegs(config, campaign.legDamage, legStatsFor(campaign.owned))
}

/**
 * Ginny has just settled after `touchdown`: add its damage, with a short hint when it
 * did any ("Hard landing: legs 35%"). The sandbox never damages anything.
 */
export function landOnLegs(campaign: Campaign, touchdown: Touchdown, invulnerable = false, tuning: LegTuning = legTuning): Campaign {
  if (invulnerable) return campaign
  const added = touchdownDamage(touchdown, legStatsFor(campaign.owned), tuning)
  if (added < tuning.hintAbove) return campaign
  const legDamage = Math.min(1, campaign.legDamage + added)
  return { ...campaign, legDamage, hint: `Hard landing: legs ${legPercent(legDamage)}%`, hintId: campaign.hintId + 1 }
}

/** Leg damage as a whole percentage, never shown as 0 once there is any. */
export function legPercent(damage: number): number {
  if (damage <= 0) return 0
  return Math.max(1, Math.min(100, Math.round(damage * 100)))
}

export type LegSeverity = 'ok' | 'worn' | 'bad'

/** How the HUD colours the legs indicator. */
export function legSeverity(damage: number, tuning: LegTuning = legTuning): LegSeverity {
  if (damage >= tuning.badAt) return 'bad'
  if (damage >= tuning.warnAt) return 'worn'
  return 'ok'
}

/* Repair at Percy */

export type LegRepairCost = { insight: number; materials: MaterialCounts }

/** What repairing `damage` costs, or null when there is nothing worth repairing. */
export function legRepairCost(damage: number, tuning: RepairTuning = legRepairTuning): LegRepairCost | null {
  if (damage < tuning.minDamage) return null
  const insight = Math.max(tuning.minInsight, Math.ceil(Math.min(1, damage) * tuning.insightAtFull))
  return { insight, materials: { [tuning.material]: tuning.units } }
}

export type RepairCheck = 'ok' | 'none' | 'insight' | 'material'

export function legRepairCheck(campaign: Pick<Campaign, 'legDamage' | 'insight' | 'store'>, tuning: RepairTuning = legRepairTuning): RepairCheck {
  const cost = legRepairCost(campaign.legDamage, tuning)
  if (!cost) return 'none'
  if (campaign.insight < cost.insight) return 'insight'
  for (const [id, count] of Object.entries(cost.materials)) {
    if ((campaign.store[id] ?? 0) < count) return 'material'
  }
  return 'ok'
}

/**
 * Pays for a leg repair and hands it to Percy's arm; finishRepair clears the damage
 * when the arm is done. Refused with a plain line when it cannot be paid for.
 */
export function beginRepair(campaign: Campaign, tuning: RepairTuning = legRepairTuning): { campaign: Campaign; ok: boolean } {
  const check = legRepairCheck(campaign, tuning)
  const cost = legRepairCost(campaign.legDamage, tuning)
  if (check !== 'ok' || !cost) {
    const line =
      check === 'none' || !cost
        ? 'The legs are sound: nothing to repair.'
        : check === 'insight'
          ? `Repairing the legs needs ${cost.insight} Insight.`
          : `Repairing the legs needs ${formatCounts(cost.materials)} in Percy's store.`
    return { campaign: { ...campaign, hint: line, hintId: campaign.hintId + 1 }, ok: false }
  }
  const store = { ...campaign.store }
  for (const [id, count] of Object.entries(cost.materials)) {
    const left = (store[id] ?? 0) - count
    if (left > 0) store[id] = left
    else delete store[id]
  }
  return { campaign: { ...campaign, insight: campaign.insight - cost.insight, store }, ok: true }
}

/** The arm is done: the legs are as good as new. */
export function finishRepair(campaign: Campaign): Campaign {
  return campaign.legDamage === 0 ? campaign : { ...campaign, legDamage: 0 }
}

/** Percy's arm repairing the legs, already paid for: an install run (campaignTuning.installSeconds). */
export function planRepair(campaign: Campaign): SleepRun {
  return {
    goal: 'install',
    seconds: campaignTuning.installSeconds * timeTuning.clockRate,
    elapsed: 0,
    insight: campaign.insight,
    noticeId: campaign.noticeId,
    roverStop: campaign.rover.stop,
    repair: true,
  }
}
