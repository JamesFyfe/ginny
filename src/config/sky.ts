import { Color } from 'three'

export const skyTuning = {
  /** Leva default and the daytime horizon colour. */
  horizon: '#d3ae8b',
  /** How far the overhead colour moves toward white from the horizon colour (first frame only). */
  zenithLift: 0.38,
  /** Haze starts here and hides everything past fogFar (first frame; the palette takes over). About 1.3 km stays readable by day. */
  fogNear: 420,
  fogFar: 1550,
} as const

/**
 * Sun shadow map. The frustum follows the camera so Ginny and Percy keep a
 * shadow wherever the player is looking, including high flight. The Quality
 * setting swaps this for cascades (src/config/graphics.ts).
 */
export const shadowTuning = {
  mapSize: 2048,
  /** Half-width of the frustum on the ground, metres. */
  extent: 36,
  /** Extra half-width per metre of camera height, so a high craft's shadow still lands in the map. */
  extentPerMetre: 0.9,
  maxExtent: 150,
  /** Metres from the frustum centre to the sun light, along the sun direction. */
  lightDistance: 180,
  near: 1,
  far: 480,
  bias: -0.00008,
  normalBias: 0.025,
  /** PCF blur radius. Wider loses the shadow of any rock under a metre, and they look afloat. */
  radius: 0.6,
  /** A sun lower than this (sine of its elevation) no longer stretches the shadow's reach. */
  lowSun: 0.14,
  /** Ground this far below Ginny's own still takes her shadow, metres: off the pad, or down a slope. */
  ginnyDrop: 6,
} as const

const white = new Color('#ffffff')

export function skyZenith(horizon: string): string {
  return `#${new Color(horizon).lerp(white, skyTuning.zenithLift).getHexString()}`
}

/** The stars, and the planets' points (src/scene/stars.ts). */
export const starLook = {
  /** Brightness of the faintest star drawn (magnitude 6), and how many doublings each magnitude adds. Full white is 1. */
  faintest: 0.3,
  step: 0.62,
  /** A star's square, as a share of the sky dome's radius: the faintest, and what the brightest add. */
  size: 0.0022,
  sizeByLight: 0.0026,
  /** The disc's radius in that square, and how much of a zoom's growth it gives back, 0..1. */
  disc: 0.36,
  zoomShrink: 0.65,
} as const

/** The Milky Way (src/scene/milkyWay.ts) and the faint stars in it and round it (src/scene/starDust.ts). */
export const milkyWayLook = {
  /** Brightness of its brightest clouds. */
  glow: 0.2,
  /** Degrees either side of its middle line the picture covers (scripts/generate-milky-way.py). */
  halfWidth: 30,
  /** Faint stars all over the sky, and those in the band. */
  skyStars: 26000,
  bandStars: 70000,
  /** Higher packs the band's stars more tightly into its bright clouds. */
  crowding: 1.7,
  /** Their brightness: most are near the faintest, and `spread` is how many are brighter. The listed stars start at starLook.faintest. */
  faintest: 0.07,
  brightest: 0.4,
  spread: 0.45,
  /** A point's radius, CSS pixels. */
  pointSize: 0.45,
} as const

/** What a zoom adds to the Milky Way: finer dust lanes (src/scene/milkyWay.ts) and fainter stars (src/scene/deepStars.ts). */
export const deepStarLook = {
  /** Zooms between which the fine picture of the dust lanes fades in, and the degrees either side it covers (scripts/generate-milky-way-detail.py). */
  detailFrom: 1.15,
  detailFull: 2.2,
  detailHalfWidth: 20,
  /** Above 1 deepens it. */
  detailContrast: 1.25,
  /** Layers of stars: how far apart, and the zoom each starts to show at. It is all there at twice that. */
  layers: [
    { cellDeg: 0.1, from: 1.2 },
    { cellDeg: 0.055, from: 2.4 },
    { cellDeg: 0.03, from: 4.4 },
  ],
  /** Share of the cells with a star: in open sky, and what the band's light adds, to a power. */
  open: 0.05,
  crowd: 2.2,
  crowding: 1.1,
  faintest: 0.07,
  /** A star's radius at 1×, the screen's own pixels. */
  radius: 0.8,
} as const

/**
 * The star names and constellation lines in the onboard camera at night
 * (src/scene/starChart.ts). Sizes are CSS pixels, brightness is before exposure.
 */
export const starChartTuning = {
  starSize: 12,
  constellationSize: 11,
  /** Gap from a star to its name. */
  gap: 9,
  starColor: '#cfe0ff',
  planetColor: '#ffc37a',
  constellationColor: '#7fa6d9',
  lineColor: '#5f86ba',
  starBrightness: 0.5,
  planetBrightness: 0.75,
  constellationBrightness: 0.45,
  lineBrightness: 0.22,
  /** Lines stop this far short of their stars, degrees. */
  lineGap: 0.7,
} as const
