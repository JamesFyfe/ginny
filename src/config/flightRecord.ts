/** The flight record (Menu · Flight record) and the marks Ginny leaves on the ground (src/game/flightRecord.ts). */
export const recordTuning = {
  /** A hop shorter than this many seconds is a bounce, not a flight. */
  leastSeconds: 1.5,
  /** Feet at most this high over the ground, m: on a rock or on Percy they leave nothing on the sand. */
  markHeight: 0.06,
  /** A new mark this close to an old one takes its place, m. */
  markApart: 0.5,
  /** The oldest marks go beyond this many. */
  mostMarks: 40,
} as const

/** What the marks look like (src/scene/landingMarkNodes.ts). */
export const markLook = {
  /** How many the ground draws at once: the ones nearest the camera. */
  drawn: 8,
  /** Metres from the middle that the rotors sweep the pale dust off. */
  swept: 1.35,
  /** Share of its light the swept ground loses, and the ground pressed under a foot. */
  sweptDark: 0.2,
  footDark: 0.5,
  /** Radius of a footprint, m. */
  foot: 0.036,
  /** Seconds a new mark takes to show, while the dust is still in the air. */
  showSeconds: 1.2,
} as const
