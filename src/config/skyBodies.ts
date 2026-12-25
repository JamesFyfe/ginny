/**
 * What else is in the sky: Mars' two moons and the planets that can be seen from it.
 *
 * The moons go round at their real heights and speeds. Phobos is so low that it laps the planet: it rises in
 * the west, crosses in about four hours (eight real minutes at the game's clock) and sets in the
 * east, two or three times a sol, and it goes dark in Mars' shadow in the middle of the night.
 * Deimos hangs nearly still and takes over two sols to cross. Where they start is chosen so that
 * both are up on the first evenings.
 *
 * One thing is not real: Phobos's orbit is tilted (`tiltDeg`), where the real one keeps within
 * 2° of the equator. The game stays in one season, late northern summer with the sun 10° north, and there the real
 * Phobos never comes nearer the sun than 17°: its real crossings come in other seasons. Tilted
 * toward the sun, it crosses the disc every few sols, which the mission "Phobos crosses the
 * sun" needs (src/config/phobosSun.ts), and it still goes through Mars' shadow at night.
 *
 * The planets keep their real orbits and speeds; only their starting places are chosen, so that
 * Earth and Venus are evening stars, the pair low in the west after sunset.
 */

/**
 * Mars: radius, km, its turn against the stars, degrees a day, and the tilt of its axis. `pole` is
 * where its north pole points and `equinox` where the sun stands as northern spring begins, both
 * in the star chart's degrees (right ascension, declination).
 */
export const marsBody = {
  radiusKm: 3390,
  spinPerDay: 350.89198,
  tiltDeg: 25.19,
  orbitAu: 1.5237,
  orbitPerDay: 0.52403,
  pole: [317.681, 52.887],
  equinox: [264.555, -24.42],
  /**
   * Where the sun stands among the stars as sol 1 starts: right ascension on Mars, degrees. Not
   * real: with the sun 10° north it would be about 157. The stars are turned so that one night
   * shows it all: the middle of the Milky Way from dusk to about 23:30, the Pleiades from about
   * 23:40 and Orion from about 01:10, each two minutes earlier every sol. The sun, the moons and
   * the planets do not follow, so the planets stand up to 35° from their own constellations.
   */
  sunAmongStars: 265,
} as const

export type MoonDef = {
  id: 'phobos' | 'deimos'
  name: string
  orbitKm: number
  /** Degrees a day round Mars. */
  perDay: number
  /** Hour angle at the start of sol 1, degrees west of south. */
  startDeg: number
  /** Tilt of its orbit to the equator, degrees, highest on the sun's side. Not real for Phobos: see the note above. */
  tiltDeg: number
  /** Half its long axis, km, and its other two axes as shares of that: toward Mars, along the orbit, up. */
  radiusKm: number
  shape: readonly [number, number, number]
  /** Times its real size, so it reads. The sun is drawn about 2.8 times its own (skyLook.sunDiscRadius). */
  drawScale: number
  color: string
  /** Craters: how many, and the biggest one's radius as an angle on the moon, radians. */
  craters: { count: number; largest: number }
}

export const moons: readonly MoonDef[] = [
  { id: 'phobos', name: 'Phobos', orbitKm: 9376, perDay: 1128.8447, startDeg: 219, tiltDeg: 13.2, radiusKm: 13, shape: [1, 0.86, 0.7], drawScale: 3.8, color: '#c4b5a6', craters: { count: 22, largest: 0.42 } },
  { id: 'deimos', name: 'Deimos', orbitKm: 23463, perDay: 285.1618, startDeg: -111.5, tiltDeg: 0, radiusKm: 7.8, shape: [1, 0.8, 0.72], drawScale: 5, color: '#d8c6b0', craters: { count: 14, largest: 0.24 } },
]

export type PlanetDef = {
  id: 'earth' | 'venus' | 'jupiter' | 'saturn'
  name: string
  orbitAu: number
  perDay: number
  /** Degrees ahead of Mars round the sun at the start of sol 1. */
  startDeg: number
  /** Brightness as the star chart counts it: lower is brighter. */
  magnitude: number
  color: string
}

export const planets: readonly PlanetDef[] = [
  { id: 'earth', name: 'Earth', orbitAu: 1, perDay: 0.98561, startDeg: -60, magnitude: -2.3, color: '#a9c8ff' },
  { id: 'venus', name: 'Venus', orbitAu: 0.7233, perDay: 1.60213, startDeg: -80, magnitude: -3, color: '#fff3d8' },
  { id: 'jupiter', name: 'Jupiter', orbitAu: 5.203, perDay: 0.08309, startDeg: -45.3, magnitude: -2.4, color: '#ffe6c4' },
  { id: 'saturn', name: 'Saturn', orbitAu: 9.537, perDay: 0.03346, startDeg: -96.1, magnitude: -0.3, color: '#ffdca0' },
]

export const skyBodyLook = {
  /** Brightness of a moon's sunlit side: over a bright sky by day, and at night. */
  moonDay: 0.28,
  moonNight: 1.15,
  /**
   * A moon in front of the sun: its dark side, as a share of the sky's light there. The disc
   * itself is drawn this bright while it is covered, not sunDiscBrightness, or its glow would
   * wash the dark shape out.
   */
  silhouette: 0.1,
  coveredDisc: 1.4,
  /**
   * A planet's disc is drawn in a square this wide, as a share of the sky dome's radius, for the
   * brightest, Venus. It shrinks by `planetShrink` with each magnitude fainter, as the stars do.
   */
  planetSize: 0.0072,
  planetShrink: 0.15,
  /** How much brighter than a star of the same magnitude, and the faintest one's light: enough to glow. */
  planetGain: 0.8,
  planetLeast: 6,
  /** The glow round a planet, in every Graphics setting: how many of its squares wide, and its brightness by the disc. */
  haloSize: 7,
  haloLight: 0.028,
  /** Earth's Moon beside it: this far off, radians (wider than real, so a zoom can split them), and this share of its light. */
  lunaOffset: 0.0085,
  lunaLight: 0.12,
  /** The onboard camera names what is within this of the middle of the picture, radians at 1×. */
  nameWithin: 0.05,
  /** Lower than this, radians, a moon or a planet is lost in the dust. */
  lowest: 0.04,
} as const
