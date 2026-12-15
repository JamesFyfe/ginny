import type { FlightConfig } from '../game/flight.ts'
import type { RockKeepOut } from '../game/rocks.ts'
import type { TerrainConfig } from '../game/terrain.ts'

/** Renderer switch. Sky colours live in sky.ts; the ground colour is on the terrain mesh. */
export const sceneTuning = {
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

/** Full-collective thrust over weight. Comfortably above 1 so hover and liftoff stay easy. */
const thrustToWeight = 1.3

/**
 * Tilt at which full thrust only just holds altitude out of ground effect.
 * The assisted limit sits well inside it, so top speed stays modest.
 */
const zeroClimbTilt = Math.acos(1 / thrustToWeight)
const assistedTiltCap = (40 * Math.PI) / 180

/**
 * First-flight handling. About two minutes and 150 m is the target once you
 * are off the pad; change these, not the components, if a flight feels wrong.
 */
export const flightTuning = {
  mass: 1.8,
  gravity: physics.gravity,
  airDensity: earthSeaLevelDensity * physics.airDensityRatio,
  dragArea: 0.08,
  thrustToWeight,
  rotorTau: 0.34,
  collectiveRate: 0.45,
  hoverCollectiveRate: 0.5,
  /**
   * Assisted pitch/roll limit. Never past acos(1 / thrustToWeight), where full
   * thrust stops climbing; capped lower so forward speed builds gently.
   */
  maxTilt: Math.min(zeroClimbTilt, assistedTiltCap),
  attitudeStiffness: 90,
  attitudeDamping: 16,
  attitudeReturnStiffness: 11,
  attitudeReturnDamping: 1.9,
  attitudeFlickDamping: 15,
  /** 1 is linear. Higher values soften small sticks; full deflection is unchanged. */
  attitudeExpo: 1.45,
  /** Pitch/roll command growth at the first moment of a stick input, per second. */
  attitudeCommandRate: 2,
  /** Pitch/roll command growth once the input is already underway, per second. */
  attitudeCommandFull: 10,
  maxAttitudeRate: 2.5,
  maxYawRate: 1.6,
  manualYawRate: 3.6,
  /** Yaw acceleration at the first moment of a stick input, rad/s². */
  yawAccel: 4.2,
  /** Yaw acceleration once the turn is already moving, rad/s². */
  yawAccelFull: 14,
  /** Yaw rate at which acceleration has firmed up, rad/s. */
  yawAccelRamp: 0.85,
  /** How quickly yaw rate falls away after the stick is released, seconds. */
  yawTau: 0.11,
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
  hoverVerticalGain: 1.3,
  assistedVerticalBand: 1.4,
  assistedDescent: 5,
  assistedDescentSlew: 2.5,
  assistedRecoverSlew: 1.1,
  horizontalBleedTau: 8,
  manualAttitudeRate: 0.95,
  manualAttitudeTau: 0.045,
  hoverPowerWatts: 350,
  contactFriction: 0.95,
  contactRestitution: 0.05,
  inertia: 0.42,
  breakupSpeed: 4.4,
  breakupSlide: 7,
  legBreakImpulse: 1.75,
} satisfies FlightConfig

// The meshed patch is 200 m, and the noise continues past it so flight and later chunks can sample it.
export const terrainTuning = {
  size: 200,
  segments: 256,
  padRadius: 15,
  padFeather: 12,
  seed: 14,
  layers: [
    { wavelength: 90, amplitude: 0.42, octaves: 2 },
    { wavelength: 34, amplitude: 0.08, octaves: 2 },
  ],
  // Jezero's floor near the rover is a plain with 1–3 m hummocks. These stay
  // in that range, with one lower irregular ridge far enough not to loom over the pad.
  hills: [
    { x: 10, z: -76, radius: 18, height: 3.2, yaw: 0.2, stretch: 2.5, seed: 3 },
    { x: 72, z: 28, radius: 16, height: 2.6, yaw: 1.15, stretch: 2.2, seed: 11 },
    { x: -78, z: -34, radius: 26, height: 8.2, yaw: 2.0, stretch: 2.35, seed: 19 },
    { x: -36, z: 74, radius: 15, height: 2.8, yaw: 0.55, stretch: 2.4, seed: 27 },
  ],
  rockWavelength: 26,
  rockOctaves: 3,
  rockThreshold: 0.62,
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
  /** Radians of orbit per pixel of mouse movement. */
  lookSensitivity: 0.0022,
  lookPitchMin: -0.5,
  lookPitchMax: 1.05,
} as const

export const inputTuning = {
  deadzone: 0.16,
} as const

export const presentation = {
  /** Long enough to see a snapped leg and the tip that follows. */
  crashHoldSeconds: 3.6,
  /** The pieces need a moment to hit the ground. */
  breakupHoldSeconds: 5.2,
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

/**
 * Wheel centres in the placed rover's frame. Measured from perseverance.glb
 * after its 180° root rotation. Half-extents cover the tyre, plus a small gap.
 */
export const roverWheels = [
  { x: -1.184, z: 0.09 },
  { x: 1.184, z: 0.09 },
  { x: -1.062, z: 1.165 },
  { x: 1.062, z: 1.165 },
  { x: -1.062, z: -1.095 },
  { x: 1.062, z: -1.095 },
] as const

const wheelFoot = { hx: 0.19, hz: 0.28 }

function wheelKeepOut(localX: number, localZ: number): RockKeepOut {
  const yaw = roverPlacement.yaw
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return {
    kind: 'box',
    x: roverPlacement.x + localX * cos + localZ * sin,
    z: roverPlacement.z - localX * sin + localZ * cos,
    hx: wheelFoot.hx,
    hz: wheelFoot.hz,
    yaw,
  }
}

/** Feet reach about 0.41 m from the origin, so the disc covers the whole stance. */
export const spawnKeepOuts: readonly RockKeepOut[] = [
  { kind: 'circle', x: 0, z: 0, radius: 0.5 },
  ...roverWheels.map((wheel) => wheelKeepOut(wheel.x, wheel.z)),
]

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

/** Browser save. The snapshot is the last visit to the rover. */
export const saveConfig = {
  key: 'ginny-save',
  schemaVersion: 2,
} as const
