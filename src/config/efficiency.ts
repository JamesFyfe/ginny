/**
 * The HUD's energy per distance readout under the speed, Wh/km (src/game/efficiency.ts).
 * Its colour compares it with the best cruise Wh/km the power model gives for the
 * fitted upgrades.
 */
export const efficiencyTuning = {
  /** Below this ground speed, m/s, the readout shows a dash: that is a hover. */
  minSpeed: 2,
  /** Smoothing time for power and ground speed, real seconds. */
  smoothSeconds: 1.2,
  /** Green within this share of the best cruise Wh/km. */
  goodWithin: 0.15,
  /** Orange beyond this share worse than the best. Gray between. */
  badBeyond: 0.4,
  /** Speed scan for the best cruise, m/s: from minSpeed up to this, in steps of scanStep. */
  scanMaxSpeed: 40,
  scanStep: 0.1,
} as const
