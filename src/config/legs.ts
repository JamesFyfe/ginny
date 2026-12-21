/**
 * Landing legs: the touchdown speed used for the sink warning. Thicker legs
 * and Sturdy legs add to it. Hard landings crash at flightTuning.hardLandingSpeed;
 * they do not accumulate damage. Rules in src/game/legs.ts.
 *
 * Mars gravity is 3.72 m/s²: 1 m/s is a drop of about 13 cm with the rotors cut,
 * 4 m/s (the assisted descent, flightTuning.assistedDescent) about 2.2 m. The stock
 * legs crash at flightTuning.hardLandingSpeed (3 m/s).
 */
export const legTuning = {
  /**
   * Vertical touchdown speed at or below this is a quiet landing, m/s. Fitted legs add to it.
   * The contact solver measures about 0.72 m/s for any real touchdown, however gently
   * flown, so this must stay above that or every landing warns (legs.test.ts).
   */
  safeTouchdown: 0.8,
} as const
