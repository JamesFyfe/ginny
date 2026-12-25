/**
 * Warm air out of the lava tube. The tube keeps one temperature all sol, so on a cold night
 * the air in it is lighter than the air above and rises out of the openings, pushing Ginny
 * and anything hung from her about. A pure function of the place and the campaign clock.
 */
import { timeTuning } from '../config/time.ts'
import { updraftTuning } from '../config/winch.ts'
import type { FlightConfig } from './flight.ts'
import { overOpening, rimHeight } from './loadGround.ts'
import { compileMap } from './map.ts'
import type { TerrainConfig } from './terrain.ts'
import { clamp, type Vec3 } from './vec.ts'
import { noise1 } from './wind.ts'

type Tuning = typeof updraftTuning

const smooth = (x: number) => x * x * (3 - 2 * x)

/** How much of the rising air there is at a place, 0..1. */
export function updraftShare(at: Vec3, config: TerrainConfig, tuning: Tuning = updraftTuning): number {
  // Far from any opening this is all that runs. The canyon mouth is no chimney: only the skylights are.
  if (!config.map) return 0
  const near = compileMap(config.map).skylights.some(({ p, radius }) => Math.hypot(at.x - p.x, at.z - p.z) < radius + tuning.fadeOut + 6)
  if (!near) return 0
  const edge = overOpening(at.x, at.z, config)
  if (edge >= tuning.fadeOut) return 0
  const up = at.y - rimHeight(at.x, at.z, config)
  const high = 1 - clamp((up - tuning.fullBelow) / (tuning.goneAbove - tuning.fullBelow), 0, 1)
  return smooth(1 - clamp(edge / tuning.fadeOut, 0, 1)) * smooth(high)
}

/** Its push on Ginny there, m/s²: a steady lift with slow gusts, up and sideways. Full at night, faint by day. */
export function updraftAt(at: Vec3, absSeconds: number, night: boolean, config: TerrainConfig, tuning: Tuning = updraftTuning): Vec3 | null {
  const share = updraftShare(at, config, tuning) * (night ? 1 : tuning.day)
  if (share <= 0) return null
  const t = absSeconds / timeTuning.clockRate / tuning.gustSeconds
  // A slower swell under the gusts, so they do not come on a beat.
  const gust = (what: number) => noise1(t, tuning.seed + what) * 0.7 + noise1(t * 0.41, tuning.seed + what + 10) * 0.3
  return {
    x: gust(0) * tuning.sideGust * share,
    y: (tuning.lift + gust(1) * tuning.liftGust) * share,
    z: gust(2) * tuning.sideGust * share,
  }
}

/** The flight config with a push added, m/s². */
export function withPush(flight: FlightConfig, push: Vec3 | null): FlightConfig {
  if (!push) return flight
  return {
    ...flight,
    windAccelX: flight.windAccelX + push.x,
    windAccelY: (flight.windAccelY ?? 0) + push.y,
    windAccelZ: flight.windAccelZ + push.z,
  }
}
