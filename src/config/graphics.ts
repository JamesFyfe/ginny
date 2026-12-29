/**
 * Lighting and image quality. The pause menu's Graphics setting picks one of
 * `qualityPresets`; everything else here is shared by all of them.
 */

export type GraphicsQuality = 'performance' | 'quality'

export const graphicsQualities: readonly GraphicsQuality[] = ['performance', 'quality']

export type QualityPreset = {
  label: string
  /** What the menu says it adds. */
  summary: string
  /** Highest device pixel ratio drawn. */
  maxDpr: number
  /** Near sun shadow map (rocks and what stands on the ground), pixels square. */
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
  /** The dust storm's cloud: its picture of the whole sky, pixels. */
  stormWidth: number
  stormHeight: number
  /** The dust devil's picture: its size as a share of the screen's, and the most steps through the dust for each pixel of it. */
  devilScale: number
  devilSteps: number
  /** Looks into the ledges of layered rock for each pixel: along the line of sight, and toward the sun for their shadows. */
  strataSteps: { view: number; sun: number }
}

export const qualityPresets: Record<GraphicsQuality, QualityPreset> = {
  performance: {
    label: 'Performance',
    summary: 'Faster rendering, near shadows',
    maxDpr: 1.25,
    shadowMapSize: 1024,
    terrainShadowMapSize: 0,
    rockShadows: true,
    bloom: false,
    ao: false,
    msaa: 4,
    environmentSize: 32,
    environmentEvery: 3,
    stormWidth: 1280,
    stormHeight: 360,
    devilScale: 0.5,
    devilSteps: 56,
    strataSteps: { view: 7, sun: 3 },
  },
  quality: {
    label: 'Quality',
    summary: 'Glow, contact shading and long shadows',
    maxDpr: 1.5,
    shadowMapSize: 2048,
    terrainShadowMapSize: 4096,
    rockShadows: true,
    bloom: true,
    ao: true,
    msaa: 4,
    environmentSize: 128,
    environmentEvery: 0.75,
    stormWidth: 1792,
    stormHeight: 512,
    devilScale: 0.5,
    devilSteps: 72,
    strataSteps: { view: 12, sun: 5 },
  },
}

export const defaultGraphicsQuality: GraphicsQuality = 'performance'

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
  broadGain: 0.45,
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
  /** Fog factor curve: above 1 keeps the middle distance clearer. */
  fogCurve: 1.3,
  /** The ground's colour as the environment light sees it from above (sRGB). */
  groundAlbedo: '#8a5a3e',
} as const

/** Layers: terrain draws into the far shadow map only, Ginny and Percy each into their own (src/scene/sunShadowNode.ts). */
export const shadowLayers = {
  terrain: 4,
  /** Unused by any object; marks the near map's mask as its own. */
  near: 5,
  ginny: 6,
  percy: 7,
  /** Their shadows in one joined shape each (src/scene/drawTogether.ts). Only their own shadow maps see them. */
  percyShadow: 8,
  ginnyShadow: 9,
} as const

/**
 * Metres past where they start that Percy's arms, mast and pad may swing. All of Percy is drawn while
 * the camera sees anything within it (src/scene/drawTogether.ts).
 */
export const percyPartsReach = 3.5

/**
 * Ginny's own shadow map. A pixel of the near map is as wide as her legs, so there her shadow on
 * the pad is a smudge; this one follows her alone, at a few millimetres a pixel.
 */
export const ginnyShadowTuning = {
  mapSize: 512,
  /** Half-width of the box round her, metres: her rotors and what is fitted. In pieces she needs more. */
  halfSize: 1,
  brokenHalfSize: 6,
  /** Middle of the box above her feet, metres. */
  middle: 0.3,
  /** Metres from her to the stand-in light, along the sun. */
  lightDistance: 15,
  /** Metres. */
  bias: 0.004,
  normalBias: 0.004,
  /** PCF blur radius, pixels: the sun is small and sharp. */
  radius: 2.5,
} as const

/**
 * Percy's own shadow map, the same in both presets: about 6 mm a pixel, where the near map has
 * several centimetres.
 */
export const percyShadowTuning = {
  mapSize: 1024,
  /** Half-width of the box round Percy, metres: the body, the mast and the pad, and the arm at work out in front. */
  halfSize: 3,
  /** Middle of the box above the ground under Percy, metres. */
  middle: 1,
  /** Metres from Percy to the stand-in light, along the sun. */
  lightDistance: 15,
  /** Map pixels, as is the blur: a bias shorter than the blur's reach stipples Percy's sides. */
  bias: 0.8,
  normalBias: 2.8,
  /** PCF blur radius. */
  radius: 2.5,
  /** Not drawn once the box is smaller than this share of the screen's height: about 110 m away, further through a zoom. */
  leastShare: 0.06,
} as const

/** Percy's map with its biases in metres. */
export function percyShadowMap() {
  const { mapSize, lightDistance, bias, normalBias, radius, halfSize } = percyShadowTuning
  const pixel = (2 * halfSize) / mapSize
  return { mapSize, lightDistance, bias: bias * pixel, normalBias: normalBias * pixel, radius }
}

/** The far terrain shadow map for Quality. */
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

/** Post-processing. Quality adds bloom and ambient occlusion. */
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
  /** Looks round from each pixel. Few, since the grain is averaged out after (src/scene/smoothOcclusion.ts). */
  aoSamples: 12,
  /** Fades with distance: full while aoRadius covers this many pixels on screen, gone at the smaller size. */
  aoFullPixels: 24,
  aoGonePixels: 8,
} as const
