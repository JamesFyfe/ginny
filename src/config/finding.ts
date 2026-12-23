/**
 * Finding-loop tuning: the shaded map search area, larger than the true target.
 * Compass and briefing distances use the same coarse steps (docs/missions.md).
 */
export const findingTuning = {
  /** Smallest search radius, m. Larger than a landing or sample circle. */
  minSearchMetres: 35,
  /** Search radius is at least this many times the shot's inner radius. */
  innerScale: 3,
  /** Extra metres past the inner radius, so the shade never hugs the target. */
  padMetres: 25,
  /** Extra metres past the big crater's mean radius when any part of its edge counts: its rim wanders this far out. */
  craterPadMetres: 70,
} as const
