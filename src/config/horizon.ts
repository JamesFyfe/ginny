/**
 * Mountains on the horizon. Not terrain: one unbroken belt of ranges all the way
 * round, that follows Ginny like the sky does. src/game/horizon.ts works out its
 * relief once and src/scene/mountains.ts lights it. Angles are degrees. Bearings
 * are clockwise from north (north is -z, east is +x).
 */

/** A stretch of the belt that stands higher or lower than the rest, easing in from both sides. */
export type HorizonMassif = {
  name: string
  bearing: number
  halfWidth: number
  /** Elevation of its highest peaks, degrees above the horizon. */
  peak: number
}

export type HorizonShield = {
  name: string
  bearing: number
  /** Half the width it spans along the horizon, degrees. */
  halfWidth: number
  /** Summit elevation, degrees. */
  top: number
  /** The summit caldera: width as a share of the halfWidth, and depth in degrees. */
  caldera: number
  calderaDepth: number
}

export const horizonTuning = {
  /** Ring radius, metres. Inside the sky dome, past the fog. */
  radius: 1700,
  /**
   * How much of Ginny's travel the ring follows. 1 keeps the mountains at a fixed
   * distance; a little under 1 lets them drift a few metres as she crosses the map.
   */
  follow: 0.97,
  /** How far below the horizon the foot of the mountains takes to fade into plain haze, degrees. */
  below: 11,
  /** The relief's picture: columns round the ring, rows from the horizon to the crest, steps from the front of the belt to the back. */
  columns: 2048,
  rows: 48,
  steps: 96,
  /** How deep the belt is, front to back, as a share of the radius. */
  depth: 0.55,
  /** Degrees of bearing between the main ridges, and the octaves of smaller ones on them. */
  wavelength: 11,
  octaves: 5,
  seed: 11,
  /** Broad rises and saddles along the belt: degrees of bearing between them, and how much of the height they take away, 0..1. */
  swell: 24,
  swellDepth: 0.6,
  /** The highest peaks away from any massif, degrees. */
  peak: 1.6,
  massifs: [
    { name: 'Eastern highlands', bearing: 72, halfWidth: 58, peak: 3.6 },
    { name: 'Southern highlands', bearing: 180, halfWidth: 46, peak: 3.1 },
    { name: 'Northern ridges', bearing: 352, halfWidth: 36, peak: 2.1 },
  ] satisfies readonly HorizonMassif[],
  /** Olympus Mons, far to the west-north-west: so broad its flanks barely slope. */
  shield: {
    name: 'Olympus Mons',
    bearing: 288,
    halfWidth: 34,
    top: 3.4,
    caldera: 0.1,
    calderaDepth: 0.12,
  } satisfies HorizonShield,
  /** The rock, sRGB: dusty, like the ground as the sky sees it. */
  rock: '#7d5c46',
  /** Haze over the front of the belt and over the back. 0 is bare rock, 1 is lost in the sky. */
  hazeNear: 0.55,
  hazeFar: 0.8,
  /** Dust lying in the low ground: the share of the rock left showing that it hides at the horizon, and how high it reaches, degrees. */
  mist: 0.3,
  mistHeight: 0.5,
  /** Hazed ground takes the mountains' own shade: between these shares of haze it comes in, and this is how much air stands in front of it, as hazeNear. */
  veilFrom: 0.1,
  veilFull: 0.85,
  groundHaze: 0.65,
  /**
   * Ground lost in the haze still stands as a silhouette in that shade, at night too, this far
   * off, metres. Over the last of it, from this share on, it gives way to what is behind it.
   */
  reach: 1550,
  reachFrom: 0.8,
} as const
