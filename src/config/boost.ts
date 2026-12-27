/** The Boost motors (src/game/boost.ts): a short burst of extra power, then a wait while they cool. Times are real seconds. */
export const boostTuning = {
  /** How long the motors take to cool after a full burst. How long a burst lasts is the upgrade's `boostSeconds`. */
  coolSeconds: 15,
  /** How quickly the extra power comes in and goes, time constant. */
  ease: 0.18,
  /** Thrust at full boost, times what the rotors give without it. */
  thrust: 1.4,
  /** Extra power drawn on top of what the thrust alone would cost: motors this hot waste a lot. */
  waste: 1.8,
  /** The rotors answer power this many times as fast. */
  response: 3,
  /** The furthest she leans at full boost in assisted flight, degrees. */
  maxTiltDeg: 46,
}
