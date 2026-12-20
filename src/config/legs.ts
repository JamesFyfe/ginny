/**
 * Landing legs: how hard a touchdown can be before it hurts them, how leg damage
 * builds up, what it does, and Percy's repair. Rules in src/game/legs.ts.
 *
 * Mars gravity is 3.72 m/s²: 1 m/s is a drop of about 13 cm with the rotors cut,
 * 4 m/s (the assisted descent, flightTuning.assistedDescent) about 2.2 m. The stock
 * legs crash at flightTuning.hardLandingSpeed (3 m/s), and tip over on the bounce from
 * about 2.1 m/s.
 */
export const legTuning = {
  /**
   * Vertical touchdown speed at or below this does no damage, m/s. Sturdy legs add to it.
   * The contact solver measures about 0.72 m/s for any real touchdown, however gently
   * flown, so this must stay above that or every landing hurts (legs.test.ts).
   */
  safeTouchdown: 0.8,
  /** Sideways speed at touchdown at or below this does no damage, m/s. */
  safeSlide: 1.2,
  /** Tilt from the surface at touchdown at or below this does no damage, radians (10°). */
  safeTilt: (10 * Math.PI) / 180,
  /**
   * Damage (0..1) per m/s of vertical speed over the safe touchdown. Power down held into
   * the ground without easing off is a crash on stock legs.
   */
  damagePerSpeed: 0.18,
  /** Damage per m/s of sideways speed over safeSlide. */
  damagePerSlide: 0.12,
  /** Damage per radian of tilt over safeTilt (about 0.9% a degree). */
  damagePerTilt: 0.5,
  /**
   * At 100% damage the crash threshold has dropped all the way to the safe touchdown,
   * so the next damaging landing breaks a leg. In between it falls in a straight line.
   */
  crashDropAtFull: 1,
  /** Share of the vertical speed over the safe touchdown a damaged leg throws back up, at 100%. */
  bounceAtFull: 0.5,
  /** Share of a skid's friction limit lost at 100%: a damaged leg catches and snaps sooner on a slide. */
  gripLossAtFull: 0.5,
  /** Share of the Sturdy legs' shock damping lost at 100%. */
  dampingLossAtFull: 0.6,
  /** A landing that adds less than this damage says nothing. */
  hintAbove: 0.005,
  /** HUD legs indicator colours: worn from here, bad from badAt. */
  warnAt: 0.34,
  badAt: 0.67,
} as const

/**
 * Repairing the legs in Percy's workshop: Insight scaled with the damage plus one
 * unit of a common material, fitted by the arm like an upgrade
 * (campaignTuning.installSeconds). Never needed to progress: careful flying lands
 * safely at any damage.
 */
export const legRepairTuning = {
  /** Insight for a repair from 100%; less damage costs its share, rounded up. */
  insightAtFull: 30,
  /** The cheapest repair, Insight. */
  minInsight: 5,
  /** Percy's store material the repair uses up (materials.json id): basalt sand is found almost everywhere. */
  material: 'basalt-sand',
  units: 1,
  /** Below this damage there is nothing to repair. */
  minDamage: 0.01,
} as const
