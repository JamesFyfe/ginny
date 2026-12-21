/**
 * Mountains on the horizon. Not terrain: a ring of silhouettes that follows the
 * camera like the sky, so it costs one draw call. Angles are degrees. Bearings
 * are clockwise from north (north is -z, east is +x).
 */

export type HorizonRange = {
  name: string
  /** Arcs of bearing the range covers, degrees. `to` may wrap past 360. Omit for the whole ring. */
  arcs?: readonly { from: number; to: number }[]
  /** Elevation of the foothills and of the highest peaks, degrees above the horizon. */
  base: number
  peak: number
  /** Degrees of bearing between ridges. Smaller is more jagged. */
  wavelength: number
  seed: number
  /** 0 is the rock colour, 1 is lost in the horizon haze. */
  haze: number
}

export type HorizonShield = {
  name: string
  bearing: number
  /** Half the width it spans along the horizon, degrees. */
  halfWidth: number
  /** Summit elevation, degrees. */
  top: number
  /** The cliff round its foot, degrees tall. */
  scarp: number
  /** The summit caldera: width as a share of the halfWidth, and depth in degrees. */
  caldera: number
  calderaDepth: number
  haze: number
}

export const horizonTuning = {
  /** Ring radius, metres. Inside the sky dome, past the fog. */
  radius: 1700,
  /**
   * How much of Ginny's travel the ring follows. 1 keeps the mountains at a fixed
   * distance; a little under 1 lets them drift a few metres as she crosses the map.
   */
  follow: 0.97,
  /** How far the ring hangs below the horizon, degrees, so no gap opens under it. */
  below: 4,
  /** Degrees of bearing between columns. */
  step: 0.5,
  /** Degrees over which a partial range rises out of the ring at its ends. */
  taper: 9,
  /** Rock in shade and in sun, as a share of the horizon colour. */
  shade: 0.62,
  lit: 0.9,
  /** Warmth added to the sunlit side from the sun's colour. */
  sunWarmth: 0.12,
  /** Drawn far to near. */
  ranges: [
    { name: 'Far range', base: 0.35, peak: 1.5, wavelength: 7, seed: 3, haze: 0.8 },
    {
      name: 'Eastern highlands',
      arcs: [{ from: 25, to: 118 }, { from: 148, to: 212 }],
      base: 0.6,
      peak: 2.7,
      wavelength: 5,
      seed: 11,
      haze: 0.62,
    },
    {
      name: 'Near ridges',
      arcs: [{ from: 322, to: 382 }, { from: 228, to: 262 }],
      base: 0.3,
      peak: 1.35,
      wavelength: 3.2,
      seed: 23,
      haze: 0.46,
    },
  ] satisfies readonly HorizonRange[],
  /** Olympus Mons, far to the west-north-west: so broad its flanks barely slope. */
  shields: [
    {
      name: 'Olympus Mons',
      bearing: 288,
      halfWidth: 30,
      top: 3.4,
      scarp: 0.45,
      caldera: 0.1,
      calderaDepth: 0.12,
      haze: 0.55,
    },
  ] satisfies readonly HorizonShield[],
} as const
