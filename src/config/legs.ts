/**
 * Landing legs. A touchdown crashes at flightTuning.hardLandingSpeed (3 m/s on stock
 * legs); Thicker legs and Sturdy legs raise it (upgrades.json `landingSpeed`, the
 * highest owned wins). Touchdowns do not accumulate damage.
 *
 * Mars gravity is 3.72 m/s²: 1 m/s is a drop of about 13 cm with the rotors cut,
 * 4 m/s (the assisted descent, flightTuning.assistedDescent) about 2.2 m.
 */
export const legTuning = {
  /** The altitude readout turns orange when sinking faster than this share of the leg-breaking speed, low down. */
  sinkWarningShare: 0.7,
  /**
   * Most that leg damping slows a tip away from flat, per second, however strong the legs.
   * Higher and a landing on a rock or a slope takes seconds to lean onto its feet.
   */
  tipDampingMax: 12,
  /** With a foot down and no power held, damped legs have the assist ask for this sink, m/s, so her weight settles onto them. */
  settleSink: 1.2,
} as const
