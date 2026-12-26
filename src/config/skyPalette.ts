/**
 * One look of the sky and its light, at a solar elevation. The sky shader
 * (src/scene/skyNodes.ts) draws it; the sun's own light comes from `sunlightTuning`.
 *
 * Mars, not Earth: by day the dust makes a butterscotch sky, paler at the horizon
 * and deeper overhead, with a cream glow round the sun. Near sunset the same dust
 * scatters blue light forward, so a cold blue glow sits round the sun and spreads
 * along the horizon while the rest of the sky goes brown-grey. Dust high up keeps
 * the twilight going long after the sun is down.
 */
export type SkyKeyframe = {
  /** Sky just above the horizon, away from the sun. */
  horizon: string
  /** Sky overhead. */
  zenith: string
  /** Glow round the sun (forward scattering by dust). */
  aureole: string
  /** Brightness of the glow at the sun, added to the sky. Above 1 is brighter than white. */
  aureoleStrength: number
  /** Share of the glow in the tight lobe close to the sun; the rest is a broad lobe. */
  aureoleTight: number
  /** How far the glow spreads along the horizon under the sun, as a share of its strength. */
  horizonGlow: number
  /** How much the sky darkens on the side away from the sun, 0..1. */
  antiSun: number
  /** Light the whole sky casts on the ground (environment intensity). */
  skyLight: number
  /** A flat floor of light, so nights stay playable without the sky. */
  ambient: string
  ambientIntensity: number
  fogNear: number
  fogFar: number
  /** Darkening below the horizon, 0..1. */
  belowDarken: number
  /** 0..1 stars. */
  stars: number
}

/** Keyframes by solar elevation in radians, low to high. Blended with a smoothstep between neighbours. */
export const skyPalette: readonly { elevation: number; sky: SkyKeyframe }[] = [
  {
    // Night: about 12° below the horizon and lower.
    elevation: -0.21,
    sky: {
      horizon: '#241a17',
      zenith: '#0e0c11',
      aureole: '#2c3550',
      aureoleStrength: 0.06,
      aureoleTight: 0.2,
      horizonGlow: 0.6,
      antiSun: 0,
      skyLight: 0.9,
      ambient: '#7a6662',
      ambientIntensity: 0.3,
      fogNear: 110,
      fogFar: 480,
      belowDarken: 0.45,
      stars: 1,
    },
  },
  {
    // Late twilight, the sun about 4° down: a blue band still hangs where it set.
    elevation: -0.07,
    sky: {
      horizon: '#5a4039',
      zenith: '#262129',
      aureole: '#7393c8',
      aureoleStrength: 0.7,
      aureoleTight: 0.25,
      horizonGlow: 0.85,
      antiSun: 0.55,
      skyLight: 1,
      ambient: '#7a6662',
      ambientIntensity: 0.24,
      fogNear: 200,
      fogFar: 800,
      belowDarken: 0.35,
      stars: 0.35,
    },
  },
  {
    // The sun on the horizon.
    elevation: 0,
    sky: {
      horizon: '#946249',
      zenith: '#463634',
      aureole: '#86a8e0',
      aureoleStrength: 1.3,
      aureoleTight: 0.55,
      horizonGlow: 0.7,
      antiSun: 0.55,
      skyLight: 1,
      ambient: '#7a6662',
      ambientIntensity: 0.14,
      fogNear: 300,
      fogFar: 1150,
      belowDarken: 0.28,
      stars: 0,
    },
  },
  {
    // Low sun, about 6°: long warm light, a pale blue-white glow round the disc.
    elevation: 0.1,
    sky: {
      horizon: '#b8815e',
      zenith: '#6c4c3e',
      aureole: '#9cb8e2',
      aureoleStrength: 1.1,
      aureoleTight: 0.6,
      horizonGlow: 0.4,
      antiSun: 0.35,
      skyLight: 0.74,
      ambient: '#7a6662',
      ambientIntensity: 0.07,
      fogNear: 360,
      fogFar: 1350,
      belowDarken: 0.22,
      stars: 0,
    },
  },
  {
    // Day, from about 24° up.
    elevation: 0.42,
    sky: {
      horizon: '#d3ae8b',
      zenith: '#a98a6e',
      aureole: '#f6e8d6',
      aureoleStrength: 0.42,
      aureoleTight: 0.6,
      horizonGlow: 0.12,
      antiSun: 0.08,
      skyLight: 0.66,
      ambient: '#7a6662',
      ambientIntensity: 0.04,
      fogNear: 420,
      fogFar: 1550,
      belowDarken: 0.18,
      stars: 0,
    },
  },
]

/**
 * Direct sunlight. The beam crosses more dust the lower the sun is (Beer–Lambert
 * with the Kasten–Young air mass), and the dust takes blue first, so the low sun
 * is dim and warm while the sky round it glows blue.
 */
export const sunlightTuning = {
  /** Light intensity with the sun at `referenceElevation`. */
  intensity: 3.7,
  /** Colour of the light above the dust. */
  color: '#fff3e8',
  /** Optical depth per air mass, red, green, blue. Game values: real dust would hide the sun sooner. */
  depth: [0.07, 0.11, 0.19] as const,
  /** Radians: the light has `intensity` here, a little more higher up. */
  referenceElevation: Math.PI / 4,
  /** Radians below the horizon where the last of the disc has gone. */
  setBy: (1.2 * Math.PI) / 180,
} as const
