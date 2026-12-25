/**
 * Finding Ginny free ground (src/game/unstick.ts): what counts as room to stand and
 * take off, how far to look for it, and when she counts as stuck. Metres, radians, real seconds.
 */

/** What a place has to give her. `kept` judges the spot she was parked on herself, `found` a new one. */
export type StandRules = {
  /** Steepest she may stand. Stock thrust lifts her off level ground or a slope up to about 32°. */
  slope: number
  /** Most any foot may be off the plane through the others. */
  rough: number
  /** Clear width for her rotors (0.6 m blades) and, lower down, for her body and legs. */
  rotorRadius: number
  legRadius: number
  /** Least distance from Percy's outline on the ground (roverTuning.footprint). */
  roverGap: number
}

export const unstickTuning = {
  kept: { slope: (28 * Math.PI) / 180, rough: 0.16, rotorRadius: 0.66, legRadius: 0.3, roverGap: 0.7 } satisfies StandRules,
  found: { slope: (15 * Math.PI) / 180, rough: 0.06, rotorRadius: 0.85, legRadius: 0.55, roverGap: 0.95 } satisfies StandRules,
  /** Nothing level nearby: anywhere she can still take off from will do. */
  steep: { slope: (28 * Math.PI) / 180, rough: 0.16, rotorRadius: 0.68, legRadius: 0.3, roverGap: 0.95 } satisfies StandRules,
  /** Open sky wanted over her feet. */
  headroom: 2.6,
  /**
   * A place that looks right is flown: she settles there for restSeconds, without sliding off
   * more than restSlip, then full power has to have her trialHeight up within trialSeconds.
   */
  restSeconds: 0.15,
  restSlip: 0.35,
  trialHeight: 0.9,
  trialSeconds: 5,
  /** How far above the ground it looks down from, for the top of a rock she could be standing on. */
  lookFrom: 3.5,
  /** Bare ground this much steeper than a rule allows, over a metre, is passed by without a closer look. */
  steepSlack: (6 * Math.PI) / 180,
  /** Rings of places tried round the spot, and how far apart on each ring. */
  ringStep: 0.5,
  ringSpacing: 0.7,
  /**
   * Normally she goes no farther than this. On a cliff that can find nothing: then rings up to
   * farRadius, each this share farther out than the last.
   */
  nearRadius: 12,
  farRadius: 120,
  farRingShare: 0.12,
  /** Beside Percy, when there is nothing in reach: the rings start this far from its centre. */
  besideFrom: 2.6,
  besideTo: 16,
  /**
   * Asked again without having flown since, the last place did not work: skip everything
   * this much farther out each time, up to skipMax, measured from where it began.
   * So she always gets a new place, and never travels by it.
   */
  skipStep: 1.4,
  skipMax: 8,
  /** She has flown, and the next time counts as a new place, once she is this far above where she was put, or to the side. */
  flownHeight: 1.2,
  flownMetres: 3,

  /** Seconds the move to free ground takes, and how high she is lifted over what is between. */
  moveSeconds: 1,
  moveLift: 0.7,
  /** Seconds between looks at whether she is stuck. */
  checkEvery: 0.25,
  /** Sunk in the ground or in something solid for this long. The physics pushes shallow contacts out sooner. */
  sunkSeconds: 0.6,
  /** A foot this far under the surface is sunk: all of the pad is below it, and it hooks there. */
  sunkDepth: 0.045,
  /**
   * Power up held with the rotors this fast (they lift her at about 0.92) and she has not
   * moved for pinnedSeconds. With a foot down and nothing seen to hold her it takes
   * hookedSeconds: a storm's downdraught can do that for a moment.
   */
  pinnedRotor: 0.97,
  pinnedSeconds: 1.5,
  hookedSeconds: 3,
  /** Touching down but never settling, tipped against something with the rotors stopped (below tippedRotor), for tippedSeconds. */
  tippedRotor: 0.25,
  tippedSeconds: 2.5,
  /** Moving less than this counts as not moving. */
  stillMetres: 0.12,
} as const

/** What she is told when it happens. */
export const unstickText = {
  freed: 'Ginny was stuck, so she has been moved to clear ground.',
  toPad: "Percy's pad opened under Ginny and lifted her on.",
  spawn: 'Her last spot was blocked, so Ginny is on clear ground close by.',
  asked: 'Ginny has been moved to clear ground.',
  besidePercy: 'No clear ground close by, so Ginny is beside Percy.',
  flying: 'Land first: Ginny can only be moved while she is on the ground.',
} as const
