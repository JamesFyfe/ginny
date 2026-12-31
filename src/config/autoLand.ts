/** The automatic landing on Percy's deck pad (src/game/autoLand.ts). */
export const autoLandTuning = {
  /**
   * Once she has turned back to the pad (stepPadHold in src/game/padDeploy.ts), offered within this many
   * metres of it, 3D, and taken down past the second. The pad opens at 10 m.
   */
  offerRadius: 10,
  withdrawRadius: 13,
  /** Not offered while she goes by faster than this, m/s. */
  offerSpeed: 6,
  /** Below the pad's top she must be this far out from its middle, metres, or her blades would meet it on the way up. */
  besideRadius: 2,
  /** She crosses to the pad this high over its top, metres: her feet clear of the mast's head. */
  crossHeight: 1.3,
  /** And this far over anything else on the way, metres, looked for every pathStep and pathSide to either side. */
  pathClearance: 0.8,
  pathStep: 1,
  pathSide: 0.65,
  /** The way is searched for things in the way from this far above her, metres. */
  pathLookUp: 1,
  /** She sets off across once she is within this of the height she needs, metres. */
  crossSlack: 0.35,
  /** Speed toward the pad: per metre still to go, the most, m/s, and the braking it is planned on, m/s². */
  approachGain: 0.8,
  approachSpeed: 3,
  approachBrake: 0.5,
  /** How hard she leans after that speed, 1/s, and the most, radians. */
  speedGain: 1.6,
  maxLean: 0.33,
  /** Comes down while within the first of the middle, metres, and this slow, m/s; goes back up past the second. */
  centred: 0.15,
  settledSpeed: 0.25,
  offCentre: 0.4,
  /** Climb and descent: per metre still to go, and the most, m/s. */
  heightGain: 0.9,
  climbSpeed: 1.5,
  descentSpeed: 2.5,
  /** From above she comes down to that height along this slope, metres down per metre across, to reach it this far out from the middle, metres. */
  glide: 0.6,
  glideFrom: 1.5,
  /** How late the rotor answers on the way to the height she crosses at, s. */
  heightLead: 0.9,
  /** The slowest she comes down onto the pad, m/s: a gentle touch. */
  touchSpeed: 0.45,
  /** A stick or trigger moved this far takes her back from it. */
  takeOver: 0.05,
} as const
