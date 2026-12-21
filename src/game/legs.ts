/**
 * Landing legs. A hard landing still crashes at the flight config's thresholds
 * (raised a little by Thicker legs, more by Sturdy legs). Touchdowns do not
 * accumulate damage. Tuning in src/config/legs.ts.
 */
import { legTuning } from '../config/legs.ts'
import type { Campaign } from './campaign.ts'
import type { FlightConfig } from './flight.ts'
import { legStatsFor, type LegStats } from './upgrades.ts'

type LegTuning = typeof legTuning

/**
 * The flight config with the legs as fitted: the safe touchdown for the sink
 * warning. Crash thresholds stay at the upgraded hard-landing speeds.
 */
export function withLegs(config: FlightConfig, _damage: number, legs: LegStats, _tuning: LegTuning = legTuning): FlightConfig {
  return {
    ...config,
    safeTouchdown: legs.safeTouchdown,
    legBounce: 0,
  }
}

/** The legs as fitted to this campaign, on top of the upgraded flight config. */
export function flightWithLegs(config: FlightConfig, campaign: Pick<Campaign, 'owned' | 'legDamage'>): FlightConfig {
  return withLegs(config, campaign.legDamage, legStatsFor(campaign.owned))
}
