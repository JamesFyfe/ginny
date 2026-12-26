/**
 * Landing legs. A touchdown crashes at flightTuning.hardLandingSpeed (3 m/s on stock
 * legs); Thicker legs and Sturdy legs raise it (upgrades.json `landingSpeed`, the
 * highest owned wins). Touchdowns do not accumulate damage.
 *
 * Mars gravity is 3.72 m/s²: 1 m/s is a drop of about 13 cm with the rotors cut,
 * 4 m/s about 2.2 m. The auto-flare aims for 1 m/s (flightTuning.assistedDescent).
 */
export const legTuning = {
  /** The altitude readout turns orange when sinking faster than this share of the leg-breaking speed, low down. */
  sinkWarningShare: 0.7,
  /**
   * Most that leg damping slows a tip away from flat, per second, however strong the legs.
   * Higher and a landing on a rock or a slope takes seconds to lean onto its feet.
   */
  tipDampingMax: 12,
  /** The same on any legs in assisted flight, per second, with no power up held. Slide and bounce are left to the legs. */
  assistedTipDamping: 4,
  /** A touchdown faster than this, m/s, with no power held is a landing on stock legs too: the rotor eases off as it does on damped ones. */
  firmTouchdown: 0.8,
  /** With a foot down and no power held, damped legs have the assist ask for this sink, m/s, so her weight settles onto them. */
  settleSink: 1.2,
} as const
