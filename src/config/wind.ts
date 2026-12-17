import { timeTuning } from './time.ts'

/** Wind is a function of the game clock; its periods are given in real seconds and stretched by this. */
const realSecond = timeTuning.clockRate

/**
 * A light Jezero breeze. It comes mostly from the north, wanders slowly through
 * the sol, and gusts every few seconds. It only pushes Ginny in the air.
 */
export const windTuning = {
  /** Typical wind speed, m/s. Mars afternoons run 2–6 m/s. */
  meanSpeed: 3,
  /** How far the steady speed swings either side of the mean over minutes, m/s. */
  swing: 1.2,
  /** Extra speed at the top of a gust, m/s. */
  gustSpeed: 2.4,
  /** Typical length of a gust: 7 real seconds. */
  gustSeconds: 7 * realSecond,
  /** Over which the steady speed changes: 4 real minutes. */
  swingSeconds: 240 * realSecond,
  /** Where the wind prevailingly comes from, degrees clockwise from north. */
  fromDeg: 350,
  /** How far the direction wanders either side of that, degrees. */
  wanderDeg: 45,
  /** Over which the direction wanders: 25 real minutes, about a day. */
  wanderSeconds: 1500 * realSecond,
  /**
   * Horizontal push on the craft per m/s of wind, m/s² per m/s. Mars air is thin,
   * so 4 m/s of wind gives about 0.05 m/s²: a slow drift you correct with a little stick.
   */
  push: 0.014,
  /** Fraction of the wind felt right at the surface. It grows to full strength by boundaryHeight. */
  surfaceFraction: 0.45,
  /** Metres above ground where the wind reaches full strength. */
  boundaryHeight: 14,
  seed: 71,
} as const

export type WindConfig = typeof windTuning
