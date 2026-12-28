/**
 * Ginny's guide light: a ring of light under her body, thrown straight down whatever her tilt, so the
 * circle on the pad or the ground marks the spot she would set down on. It closes in as she sinks,
 * until at touchdown it is no wider than her feet.
 */
export const guideLightTuning = {
  /** The circle's radius at touchdown, metres: just outside her feet. */
  footprint: 0.32,
  /** Metres wider in radius for each metre she is up. At 2.5 m it just fits on Percy's pad (0.99 m). */
  spread: 0.26,
  /** The bright rim's inner edge, as a share of the radius, and how soft its edges are. */
  rim: 0.84,
  soft: 0.035,
  /** The light inside the rim, as a share of the rim's. */
  fill: 0.16,
  /** The dot in the middle, right under her: its radius as a share of the circle's. */
  dot: 0.09,
  color: '#8dffb0',
  /** Strength on the ground under a noon sun, and in the dark, in the units of the sun's intensity. */
  day: 9,
  night: 0.9,
  /** It fades in over these heights above the ground, metres, coming down. */
  height: { full: 9, none: 14 },
  /** It fades out over these speeds across the ground, m/s: only for coming in to land, not for travel. */
  speed: { full: 5, none: 8 },
  /** How quickly it comes on and goes off, 1/s. */
  ease: 6,
  /** How far down it reaches, metres. */
  reach: 40,
} as const
