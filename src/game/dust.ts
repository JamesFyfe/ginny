import { dustTuning } from '../config/campaign.ts'
import { clamp } from './vec.ts'

/**
 * Solar panel dust from rotor wash. 0 is clean, 1 is fully coated.
 * See dustTuning for the rate formula.
 */

export type DustConfig = {
  height: number
  perSecond: number
  panelLoss: number
}

export function stepDust(
  dust: number,
  dtSeconds: number,
  agl: number,
  rotorSpeed: number,
  config: DustConfig = dustTuning,
): number {
  const d = clamp(dust, 0, 1)
  if (!(dtSeconds > 0) || !Number.isFinite(agl) || config.height <= 0) return d
  const near = 1 - clamp(agl, 0, config.height) / config.height
  const rotor = clamp(rotorSpeed, 0, 1)
  if (near <= 0 || rotor <= 0) return d
  const rate = config.perSecond * rotor * rotor * near
  // Exact solution of d' = rate · (1 − d), so big steps never overshoot.
  return 1 - (1 - d) * Math.exp(-rate * dtSeconds)
}

/** Fraction of clean-panel output a dusty panel still gives. */
export function panelFactor(dust: number, config: DustConfig = dustTuning): number {
  return clamp(1 - config.panelLoss * clamp(dust, 0, 1), 0, 1)
}
