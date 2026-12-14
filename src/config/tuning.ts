import type { FlightConfig } from '../game/flight.ts'
import type { TerrainConfig } from '../game/terrain.ts'

/** Scene defaults. Components read this file; Leva starts from these values. */
export const sceneTuning = {
  background: '#c4a484',
  groundColor: '#8a8a8a',
  fogNear: 280,
  fogFar: 1100,
  ambientIntensity: 0.62,
  sunIntensity: 1.75,
  fillIntensity: 0.35,
  forceWebGL: false,
} as const

/** Mars flight constants from docs/plan.md. */
export const physics = {
  /** Surface gravity, m/s². */
  gravity: 3.72,
  /** Air density relative to Earth. Drag stays small, so braking is mostly tilt. */
  airDensityRatio: 0.01,
} as const

const earthSeaLevelDensity = 1.225

/**
 * First-flight handling. About two minutes and 150 m is the target once you
 * are off the pad; change these, not the components, if a flight feels wrong.
 */
export const flightTuning = {
  mass: 1.8,
  gravity: physics.gravity,
  airDensity: earthSeaLevelDensity * physics.airDensityRatio,
  dragArea: 0.08,
  thrustToWeight: 1.55,
  rotorTau: 0.45,
  collectiveRate: 0.5,
  hoverCollectiveRate: 0.85,
  maxTilt: (15 * Math.PI) / 180,
  attitudeStiffness: 64,
  attitudeDamping: 13,
  maxYawRate: 1.15,
  yawTau: 0.2,
  groundEffect: 0.18,
  groundEffectHeight: 2.2,
  liftoffFactor: 1.06,
  groundSettle: 10,
  hardLandingSpeed: 1.6,
  hardLandingSlide: 3,
  hardLandingTilt: (9 * Math.PI) / 180,
  windX: 1.5,
  windZ: 0,
  windAccelX: 0.02,
  windAccelZ: 0,
  hoverSpeedForFullTilt: 5,
  hoverClimb: 1.4,
  hoverVerticalGain: 1.35,
  hoverIntegralGain: 0.1,
  hoverIntegralLimit: 4,
  hoverPowerWatts: 350,
} satisfies FlightConfig

/** Placeholder dunes on a 4 km square so a few minutes of flying stays on the mesh. */
export const terrainTuning = {
  size: 4000,
  segments: 200,
  amplitude: 2.5,
  wavelength: 360,
  padRadius: 14,
  padFeather: 80,
} satisfies TerrainConfig

export const cameraTuning = {
  fov: 50,
  near: 0.06,
  far: 6000,
  chaseDistance: 4.8,
  chaseHeight: 1.65,
  lookHeight: 0.38,
  follow: 4.5,
  droneHeight: 0.24,
  droneForward: 0.3,
} as const

export const inputTuning = {
  deadzone: 0.16,
  overrideThreshold: 0.35,
} as const

export const presentation = {
  crashHoldSeconds: 1.7,
} as const

/** Visual rotor motion. The mesh itself is the NASA model, in metres. */
export const droneVisual = {
  rotorRadius: 0.6,
  /** Radians per second at full rotor speed. Fast enough to read as spinning. */
  spin: 46,
} as const

/**
 * Perseverance on the pad, ahead and to the left, facing the helicopter.
 * The chase camera looks down the nose, and the tuning panel covers the right.
 */
export const roverPlacement = {
  x: -2.15,
  z: -3.4,
  yaw: Math.atan2(-2.15, -3.4),
} as const

export const rangeMarkers = [
  { z: -50, height: 4 },
  { z: -100, height: 8 },
  { z: -150, height: 12 },
] as const

export type FlightLevaValues = {
  maxTiltDeg: number
  rotorTau: number
  thrustToWeight: number
  groundEffect: number
  wind: number
  hardVertical: number
  hardSlide: number
  hardTiltDeg: number
  chaseDistance: number
  chaseHeight: number
}

export const defaultFlightLeva: FlightLevaValues = {
  maxTiltDeg: (flightTuning.maxTilt * 180) / Math.PI,
  rotorTau: flightTuning.rotorTau,
  thrustToWeight: flightTuning.thrustToWeight,
  groundEffect: flightTuning.groundEffect,
  wind: flightTuning.windAccelX,
  hardVertical: flightTuning.hardLandingSpeed,
  hardSlide: flightTuning.hardLandingSlide,
  hardTiltDeg: (flightTuning.hardLandingTilt * 180) / Math.PI,
  chaseDistance: cameraTuning.chaseDistance,
  chaseHeight: cameraTuning.chaseHeight,
}

export type FlightViewConfig = {
  flight: FlightConfig
  chaseDistance: number
  chaseHeight: number
}

export function viewConfigFromLeva(values: FlightLevaValues): FlightViewConfig {
  const windScale = flightTuning.windAccelX === 0 ? 0 : values.wind / flightTuning.windAccelX
  return {
    chaseDistance: values.chaseDistance,
    chaseHeight: values.chaseHeight,
    flight: {
      ...flightTuning,
      maxTilt: (values.maxTiltDeg * Math.PI) / 180,
      rotorTau: values.rotorTau,
      thrustToWeight: values.thrustToWeight,
      groundEffect: values.groundEffect,
      windX: flightTuning.windX * windScale,
      windAccelX: values.wind,
      hardLandingSpeed: values.hardVertical,
      hardLandingSlide: values.hardSlide,
      hardLandingTilt: (values.hardTiltDeg * Math.PI) / 180,
    },
  }
}

/** Browser save. Gameplay fields arrive in later phases. */
export const saveConfig = {
  key: 'ginny-save',
  schemaVersion: 1,
} as const
