/**
 * Night heating used to spend battery while parked. The pack now stays warm
 * overnight with no drain; these helpers remain so callers and tests can ask.
 */

import type { UpgradeDef } from './upgrades.ts'

/** Where Ginny is, for how cold it is. Null when unknown (counts as the lake floor). */
export type ColdPlace = { x: number; z: number } | null

export type HeatingConfig = {
  baseWatts: number
  coldFrom: number
  coldTo: number
  topScale: number
}

/** Overnight heating no longer draws from the pack. */
export function heatingWatts(
  _owned: readonly string[],
  _absSeconds: number,
  _at: ColdPlace,
  _config?: HeatingConfig,
  _defs?: readonly UpgradeDef[],
): number {
  return 0
}
