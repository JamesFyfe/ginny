/**
 * Ginny's landing laser: a small red laser under her belly that points straight down whatever her tilt,
 * so its dot on the pad or the ground marks the spot she is over.
 */
export const laserTuning = {
  /**
   * The middle of the ball that holds the lens, metres in her frame: as near the middle of the belly (y 0.131)
   * as it goes, between the charge socket and the places of the camera and the landing light (generate-upgrades.py).
   */
  at: { x: -0.028, y: 0.1245, z: -0.024 },
  /** The collar's outside and the ball in it, metres. */
  collar: 0.0075,
  ball: 0.0052,
  color: '#ff1a0c',
  /** The lens with the laser off. */
  glass: '#3a0604',
  /** The lens lit, times its colour. */
  lens: 1.8,
  /**
   * The dot, the same from any height: how far its red spot, the hot middle of it and the soft light round it
   * reach, metres, and how strong the last two are, times the spot.
   * `stain` is the halo's share of the stain below.
   */
  spot: 0.04,
  hot: { radius: 0.012, strength: 0.35 },
  halo: { radius: 0.12, strength: 0.1, stain: 0.35 },
  /** On Percy's white pad: how much of its green and blue is left in the dot, which red light alone would turn pink. */
  stain: 0.04,
  /** Strength under a noon sun, and in the dark, in the units of the sun's intensity on a white surface. */
  day: 3.2,
  night: 1.6,
  /** Darker surfaces than white are lit more, to look as red, down to this much red in their colour. */
  darkest: 0.12,
  /** The light lands only this near the first surface below, metres up or down, so none gets through it. */
  depth: 0.3,
  /** The beam, as the dust in the air shows it: its radius, metres, and its strength at noon and in the dark. */
  beam: { radius: 0.0025, day: 0.05, night: 0.2 },
  /** It comes on over these heights above the ground, metres, coming down. */
  height: { full: 9, none: 14 },
  /** It goes off over these speeds across the ground, m/s: only for coming in to land, not for travel. */
  speed: { full: 5, none: 8 },
  /** How quickly it comes on and goes off, 1/s. */
  ease: 14,
  /** How far down it reaches, metres. */
  reach: 40,
} as const
