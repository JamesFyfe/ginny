import { Color } from 'three'

export const skyTuning = {
  /** Leva default and the fog colour. */
  horizon: '#d3a078',
  /** How far the overhead colour moves toward white from the horizon colour. */
  zenithLift: 0.38,
  /** Darken below the horizon so the lower dome is not a bright disc. */
  belowDarken: 0.18,
  sun: '#ffe4c8',
  ambient: '#f4c4a0',
  fill: '#e8b48c',
  /** Haze starts here and hides everything past fogFar. About 1 km stays readable by day. */
  fogNear: 300,
  fogFar: 1250,
  ambientIntensity: 0.55,
  sunIntensity: 2.05,
  fillIntensity: 0.4,
  /** High hazy sun, same idea as the photo. Y is up. */
  sunPosition: [60, 72, 24] as const,
  /** 0..1 mix of a soft warm lift around the sun direction. Keep it subtle. */
  sunGlow: 0.16,
} as const

/**
 * Sun shadow map. The frustum follows the camera so Ginny and Percy keep a
 * shadow wherever the player is looking, including high flight.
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
