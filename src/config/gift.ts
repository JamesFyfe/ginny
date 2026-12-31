import type { UpgradeEffects } from '../game/upgrades.ts'

/** What Ginny has come back from the vent with. It is owned like an upgrade, but no workshop lists it. */
export const giftId = 'gift'

/** On top of every part already fitted, so Ginny can cross the whole map and has the map left to enjoy. */
export const giftEffects: UpgradeEffects = {
  capacityWh: 80,
  panelPeakWatts: 60,
  percyChargeWatts: 120,
  radioRangeMetres: 12000,
  linkRateScale: 6,
  linkFalloffScale: 4,
  hoverPowerScale: 0.32,
  thrustScale: 2.3,
  maxTiltDegrees: 54,
  dragScale: 0.38,
  windScale: 0.15,
  landingSpeed: 18,
  legStrengthScale: 6,
  legDamping: 40,
  touchdownBrake: 0.9,
  boostSeconds: 25,
  landingLight: 1,
  maxZoom: 12,
  scanRange: 1200,
}

/** The green light in Ginny's paint (src/scene/giftGlow.ts). */
export const giftGlowTuning = {
  /** Brightness: at rest, and how much it swells and sinks by, once every `beat` seconds. */
  level: 1.5,
  swell: 0.55,
  beat: 3.2,
  /** The haze of light round Ginny: its radius, metres, and strength. */
  halo: { radius: 0.95, strength: 0.04 },
} as const
