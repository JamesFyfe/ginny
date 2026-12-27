/** Meteors burning up in the night sky (src/game/meteors.ts, drawn by src/scene/meteors.ts). */
export const meteorTuning = {
  /**
   * Real seconds between them over the whole sky, and how far either way each may fall. The
   * camera sees about a fifth of the sky, so looking up shows one or two a minute: several
   * times what is real.
   */
  everySeconds: 7,
  jitterSeconds: 3.2,
  /** How high up the sky the middle of the path is, degrees. Above 1, `lowBias` puts more of them low, where the camera mostly looks. */
  elevationDeg: { min: 14, max: 78 },
  lowBias: 1.4,
  /** They burn up this high, km. Low ones are further off, so they look slower and shorter, but never as if past `farthest`. */
  height: 72,
  farthest: 150,
  /** How steeply they come down, degrees. */
  steepDeg: { min: 12, max: 60 },
  /** Higher favours small grains. Burn time (real seconds) and peak light grow with size. */
  sizeBias: 1.5,
  seconds: { min: 0.38, max: 3.2 },
  light: { min: 0.65, max: 8 },
  /** Speeds in km/s. The largest tend to be slower. */
  speed: { min: 14, max: 32 },
  fireballSpeed: { min: 11, max: 17 },
  /** Fireballs flash late unless they break up earlier. Times are fractions of the flight. */
  fireballSize: 0.86,
  flash: { min: 0.76, max: 0.9 },
  breakup: {
    minSize: 0.6,
    chance: 0.55,
    at: { min: 0.42, max: 0.59 },
    dragVariation: 0.22,
    /** Largest piece first. Size relative to the parent, lifetime as a share of its remaining flight, drag per second. */
    pieces: [
      { size: 0.62, lifetime: 0.94, drag: 0.7 },
      { size: 0.46, lifetime: 0.8, drag: 2.35 },
      { size: 0.33, lifetime: 0.68, drag: 6 },
    ],
  },
  seed: 977,
} as const

export const meteorLook = {
  /** Most parent meteors drawn at once. Each has room for all its pieces. */
  most: 3,
  /** Angular half-widths in radians, from the smallest grain to the largest fireball. */
  width: { min: 0.00035, max: 0.001 },
  head: { min: 0.0007, max: 0.0019 },
  /** Soft light around the head, even with bloom off. */
  halo: { scale: 3.2, light: 0.035 },
  /** The bright streak right behind the head, in seconds. */
  wake: { min: 0.1, max: 0.19 },
  /** Faint afterglow left by the brighter streaks. */
  trail: 0.012,
  trailSeconds: 1.25,
  /** Extra light and duration of a flare, in seconds. */
  flash: 2.4,
  flashSeconds: 0.045,
  /** Less material left to sustain a wake after a flash. */
  wakeAfterFlash: 0.56,
  trailAfterFlash: 0.12,
  /** Colour in the wake. The head burns nearly white. */
  tints: ['#a2f0d7', '#bddaff', '#ffba78'],
} as const
