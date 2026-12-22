import { Color } from 'three'

export const skyTuning = {
  /** Leva default and the daytime horizon colour. */
  horizon: '#d6a47a',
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
  bias: -0.00018,
  normalBias: 0.04,
  /** PCF blur radius. */
  radius: 2.2,
} as const

const white = new Color('#ffffff')

export function skyZenith(horizon: string): string {
  return `#${new Color(horizon).lerp(white, skyTuning.zenithLift).getHexString()}`
}
