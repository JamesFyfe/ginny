/**
 * Lighting and image quality. The pause menu's Graphics setting picks one of
 * `qualityPresets`; everything else here is shared by all of them.
 */

export type GraphicsQuality = 'performance' | 'balanced' | 'quality'

export const graphicsQualities: readonly GraphicsQuality[] = ['performance', 'balanced', 'quality']

export type QualityPreset = {
  label: string
  /** What the menu says it adds. */
  summary: string
  /** Highest device pixel ratio drawn. */
  maxDpr: number
  /** Near sun shadow map (Ginny, Percy, rocks), pixels square. */
  shadowMapSize: number
  /** Far terrain shadow map size, pixels square, or 0 for none: ridges and canyon walls cast long shadows. */
  terrainShadowMapSize: number
  /** Rocks cast shadows. */
  rockShadows: boolean
  /** Glow round the sun, the landing light and bright glints. */
  bloom: boolean
  /** Ground-truth ambient occlusion: contact shading under rocks, the rover and in creases. */
  ao: boolean
  /** Edge smoothing samples in the post pass. */
  msaa: number
  /** Environment light: cube face size and how often it follows the sky, in real seconds. */
  environmentSize: number
  environmentEvery: number
}

export const qualityPresets: Record<GraphicsQuality, QualityPreset> = {
  performance: {
    label: 'Performance',
    summary: 'fastest: no glow or long shadows',
    maxDpr: 1,
    shadowMapSize: 1024,
    terrainShadowMapSize: 0,
    rockShadows: false,
    bloom: false,
    ao: false,
    msaa: 4,
    environmentSize: 32,
    environmentEvery: 3,
  },
  balanced: {
    label: 'Balanced',
    summary: 'long terrain shadows, sun glow',
    maxDpr: 1.5,
    shadowMapSize: 2048,
    terrainShadowMapSize: 2048,
    rockShadows: false,
    bloom: true,
    ao: false,
    msaa: 4,
    environmentSize: 64,
    environmentEvery: 1.5,
  },
  quality: {
    label: 'Quality',
    summary: 'adds rock shadows and contact shade',
    maxDpr: 2,
    shadowMapSize: 2048,
    terrainShadowMapSize: 4096,
    rockShadows: true,
    bloom: true,
    ao: true,
    msaa: 4,
    environmentSize: 128,
    environmentEvery: 0.75,
  },
}

export const defaultGraphicsQuality: GraphicsQuality = 'balanced'

/**
 * Tone mapping: the sky and sun are drawn brighter than white and rolled off
 * here. Below `knee` colours pass unchanged, so the ground keeps its painted
 * colours; above it they ease toward white without clipping or hue shifts.
 */
export const exposureTuning = {
  exposure: 1,
  /** Brightest channel where the roll-off starts, 0..1. */
  knee: 0.68,
  /** Brightness at which highlights have faded fully to white (the sun's disc). */
  whiteAt: 8,
  /** Scales the sky's light on the ground for every keyframe (src/config/skyPalette.ts skyLight). */
  environmentIntensity: 1,
} as const

/** Shapes in the sky shader (src/scene/skyNodes.ts). Colours live in the palette. */
export const skyLook = {
  /** How quickly the horizon colour gives way to the zenith going up. Below 1 is quicker. */
  gradientPower: 0.55,
  /** Falloff of the tight halo round the sun; larger is smaller. 22 is about 17°. */
  tightLobe: 22,
  /** Falloff of the broad brightening toward the sun, and how strong it is. */
  broadLobe: 3,
  broadGain: 0.55,
  /** How narrow the halo along the horizon is in bearing, and how thin in height. */
  horizonSpread: 4,
  horizonBand: 10,
  /** Angular radius of the drawn sun, radians: about 0.5°, larger than real (0.17°) so it reads. */
  sunDiscRadius: 0.0085,
  /** HDR brightness of the disc at full sun, and the light intensity where it reaches it. */
  sunDiscBrightness: 24,
  sunDiscFullAt: 1.2,
  /** Relative dither against banding. */
  dither: 0.012,
  /** Stars: grid cells across the dome's radius, the share of cells without one, size in cells, brightness. */
  starGrid: 300,
  starRarity: 0.991,
  starSize: 0.5,
  starBright: 2.4,
  starFaint: 0.35,
  /** Haze takes the sky's colour from at most this height (direction y) above the horizon. */
  hazeLift: 0.08,
  /** Fog factor curve: above 1 keeps the middle distance clearer. */
  fogCurve: 1.15,
  /** The ground's colour as the environment light sees it from above (sRGB). */
  groundAlbedo: '#8a5a3e',
} as const

/** Layers: terrain draws into the far shadow map only (src/scene/sunShadowNode.ts). */
export const shadowLayers = {
  terrain: 4,
  /** Unused by any object; marks the near map's mask as its own. */
  near: 5,
} as const

/** The far terrain shadow map for Balanced and Quality. */
export const terrainShadowTuning = {
  /** Half-width of the ground it covers round the camera, metres. Past the haze is not worth it. */
  halfSize: 1000,
  /** Draw it again after the camera moves this far, metres, or the sun turns this much, radians. */
  moveBy: 45,
  turnBy: (0.3 * Math.PI) / 180,
  lightDistance: 4000,
  /** Relief round the centre the map must hold, metres. */
  below: 450,
  above: 650,
  bias: -0.0004,
  normalBias: 0.6,
  /** PCF blur radius: soft, as the sun's disc and the dust make them. */
  radius: 3,
} as const

/** Post-processing. Bloom on Balanced and Quality, ambient occlusion on Quality. */
export const postTuning = {
  bloomStrength: 0.22,
  bloomRadius: 0.55,
  /** Only light brighter than this (after exposure, before tone mapping) blooms. */
  bloomThreshold: 1.05,
  /** Ground-truth ambient occlusion. */
  aoRadius: 0.6,
  aoThickness: 1,
  aoDistanceExponent: 1,
  /** How much of the occlusion is applied, 0..1. */
  aoStrength: 0.65,
  /** Drawn at this share of the screen's resolution. */
  aoResolution: 0.5,
} as const
