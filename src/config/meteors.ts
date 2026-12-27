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
    /** Largest piece first. Size relative to the parent, lifetime as a share of its remaining flight, drag per second. */
    pieces: [
      { size: 0.62, lifetime: 0.94, drag: 0.36 },
      { size: 0.46, lifetime: 0.8, drag: 0.96 },
      { size: 0.33, lifetime: 0.68, drag: 2.2 },
    ],
  },
  seed: 977,
} as const

export const meteorLook = {
  /** Most drawn at once. */
  most: 3,
  /** Half-widths as angles, radians: of the streak, and of the glow round the head. */
  width: 0.0011,
  head: 0.0014,
  /** The square drawn reaches this far past the streak, radians: room for the head's glow. */
  margin: 0.012,
  /** Seconds the streak takes to fade behind the head. */
  wake: 0.16,
  /** The faint trail left hanging: its share of the light for a bright one, and the seconds it takes to fade. */
  trail: 0.09,
  trailSeconds: 0.9,
  /** Brightness from which one leaves its full trail. */
  trailFrom: 5,
  /** How much brighter the flash near a fireball's end is. */
  flash: 1.6,
  /** What burns colours the streak: magnesium, iron, sodium. */
  tints: ['#a9f0d2', '#cfe0ff', '#ffc98a'],
} as const
