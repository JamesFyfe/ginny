/** Pack size and panel ratings; weather and dust are runtime inputs, not here. */

import type { BatteryConfig } from '../game/power.ts'

export const powerTuning = {
  capacityWh: 10,
  panelPeakWatts: 14,
  taper: 0.85,
} satisfies BatteryConfig

/**
 * Battery heating while parked at night (docs/missions.md "Night and cold").
 * A night at Jezero is about 11.9 h, so the lake floor costs about 0.8 Wh
 * (a full 10 Wh pack wakes near 92%); the summit about three times that.
 */
export const heatingTuning = {
  /** Watts on the lake floor, sun below the horizon. */
  baseWatts: 0.07,
  /** Ground height, m, where the cold starts to bite (the foothills' top). */
  coldFrom: 350,
  /** Ground height, m, where it is coldest and windiest (the summit rim). */
  coldTo: 1000,
  /** Multiplier on baseWatts at and above coldTo; 1 at and below coldFrom. */
  topScale: 3,
} as const
