/** Look of the in-world marker for the active mission's next shot: one thin dotted circle on the ground. */
export const markerTuning = {
  /** The mission blue, the same as the compass's mission tick (--ui-mission in index.css). The sandbox route uses it too. */
  color: '#5aa9ff',
  opacity: 0.8,
  /** Line width, m: at least `lineWidth`, wider on big circles that are seen from high up. */
  lineWidth: 0.14,
  lineWidthPerRadius: 0.012,
  /** Lift off the terrain to avoid z-fighting, m. */
  lift: 0.12,
  /** Dash plus gap along the circle, m. Dashes fill `dashFill` of each. */
  dashPeriod: 1.1,
  dashFill: 0.45,
  /** Fewest dashes, so a small circle still reads as dotted. */
  minDashes: 18,
  /** Points along each dash, so it bends with the ground and the circle. */
  dashSegments: 3,
  /**
   * Smallest ring radius for a picture of a subject, m: the ring marks the thing to
   * put in frame (half its size, at least this), never where to stand.
   */
  subjectRingMetres: 4,
  /** Rebuild the draped circle when a moving target (the rover) shifts this far. */
  followRebuildMetres: 0.5,
} as const
