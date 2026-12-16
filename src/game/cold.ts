/**
 * Night and cold (docs/missions.md "Night and cold"). Parked at night, the
 * battery spends a little on heating, like the real Ingenuity; more on the
 * volcano ledges, halved by the Battery heater. Never a failure: an empty pack
 * just means a late, slow morning (the battery clamps at zero and the panel
 * charges it again after sunrise).
 */

import { heatingTuning } from '../config/power.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { terrainHeight } from './terrain.ts'
import { sunAt } from './time.ts'
import { heaterScaleFor, upgrades, type UpgradeDef } from './upgrades.ts'
import { clamp } from './vec.ts'

/** Where Ginny is, for how cold it is. Null when unknown (counts as the lake floor). */
export type ColdPlace = { x: number; z: number } | null

export type HeatingConfig = {
  baseWatts: number
  coldFrom: number
  coldTo: number
  topScale: number
}

/** How much colder than the lake floor it is at ground height `height`, m: 1 low down, up to topScale high. */
export function coldScale(height: number, config: HeatingConfig = heatingTuning): number {
  const t = clamp((height - config.coldFrom) / (config.coldTo - config.coldFrom), 0, 1)
  return 1 + (config.topScale - 1) * t
}

/** Ground height under `at`, m; the lake floor (0) when unknown. */
export function groundHeightAt(at: ColdPlace): number {
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return 0
  return terrainHeight(at.x, at.z, terrainTuning)
}

/**
 * Watts drawn for battery heating at `absSeconds`, for a craft with `owned`
 * upgrades at `at`. Zero by day.
 */
export function heatingWatts(
  owned: readonly string[],
  absSeconds: number,
  at: ColdPlace,
  config: HeatingConfig = heatingTuning,
  defs: readonly UpgradeDef[] = upgrades,
): number {
  if (sunAt(absSeconds, timeTuning).elevation >= 0) return 0
  return config.baseWatts * coldScale(groundHeightAt(at), config) * heaterScaleFor(owned, defs)
}
