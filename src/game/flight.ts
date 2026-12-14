import type { TerrainSampler } from './terrain.ts'
import { angleBetween, clamp, type Vec3 } from './vec.ts'

/**
 * Fixed-step helicopter model. Mars air is thin, so drag barely slows you;
 * you brake by tilting the rotor back. Numbers live in config, not here.
 */
export type FlightConfig = {
  mass: number
  gravity: number
  airDensity: number
  /** Cd * area, m². Fuselage only; Mars drag stays small. */
  dragArea: number
  /** Max thrust divided by weight. Hover sits below full rotor speed. */
  thrustToWeight: number
  /** Seconds for rotor speed to catch the collective. */
  rotorTau: number
  /** How fast the collective moves at full stick, per second. */
  collectiveRate: number
  hoverCollectiveRate: number
  /** Largest commanded pitch or roll, radians. */
  maxTilt: number
  attitudeStiffness: number
  attitudeDamping: number
  maxYawRate: number
  yawTau: number
  /** Extra thrust fraction on the ground. Falls off over groundEffectHeight. */
  groundEffect: number
  groundEffectHeight: number
  /** Lift must beat weight by this factor before the skids leave the ground. */
  liftoffFactor: number
  groundSettle: number
  /** Vertical closing speed above this crashes, m/s. */
  hardLandingSpeed: number
  /** Horizontal speed above this crashes, m/s. */
  hardLandingSlide: number
  /** Tilt from the surface above this crashes, radians. */
  hardLandingTilt: number
  /** Wind velocity used by fuselage drag, m/s. */
  windX: number
  windZ: number
  /**
   * Extra horizontal acceleration from the rotor sitting in wind.
   * Fuselage drag alone is too small to feel in 1% air.
   */
  windAccelX: number
  windAccelZ: number
  /** Speed at which auto-hover uses full tilt, m/s. */
  hoverSpeedForFullTilt: number
  /** Climb or descent, m/s, at full collective while auto-hover is on. */
  hoverClimb: number
  hoverVerticalGain: number
  hoverIntegralGain: number
  hoverIntegralLimit: number
  /** Power at out-of-ground-effect hover, watts. Scales with rotor speed cubed. */
  hoverPowerWatts: number
}

export type CrashReason = 'none' | 'drop' | 'slide' | 'tilt'

export type FlightState = {
  position: Vec3
  velocity: Vec3
  pitch: number
  roll: number
  yaw: number
  pitchRate: number
  rollRate: number
  yawRate: number
  /** 0..1 target the rotor is catching. */
  collective: number
  /** 0..1. Thrust grows with the square, power with the cube. */
  rotorSpeed: number
  airborne: boolean
  crashed: boolean
  crashReason: CrashReason
  hoverPitchI: number
  hoverRollI: number
}

export type FlightInput = {
  /** -1 nose down, +1 nose up. */
  pitch: number
  /** -1 left, +1 right wing down. */
  roll: number
  /** -1 left, +1 nose right. */
  yaw: number
  /** -1 lower collective, +1 raise it. */
  collective: number
  autoHover: boolean
}

export type FlightReadout = {
  agl: number
  speed: number
  verticalSpeed: number
  distance: number
  headingDeg: number
  tiltDeg: number
  rotor: number
  collective: number
  powerWatts: number
  airborne: boolean
  crashed: boolean
  crashReason: CrashReason
  sinkWarning: boolean
  slideWarning: boolean
  tiltWarning: boolean
}

export type BodyAxes = {
  right: Vec3
  up: Vec3
  forward: Vec3
}

export const flightFixedDt = 1 / 120

const maxSubsteps = 8

export function createFlightState(overrides: Partial<FlightState> = {}): FlightState {
  const { position, velocity, ...rest } = overrides
  return {
    position: { x: 0, y: 0, z: 0, ...position },
    velocity: { x: 0, y: 0, z: 0, ...velocity },
    pitch: 0,
    roll: 0,
    yaw: 0,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    collective: 0,
    rotorSpeed: 0,
    airborne: false,
    crashed: false,
    crashReason: 'none',
    hoverPitchI: 0,
    hoverRollI: 0,
    ...rest,
  }
}

export function zeroFlightInput(): FlightInput {
  return { pitch: 0, roll: 0, yaw: 0, collective: 0, autoHover: false }
}

/** Three.js Euler order YXZ: rotation.set(pitch, yaw, roll, 'YXZ'). Nose is -Z. */
export function bodyAxes(pitch: number, roll: number, yaw: number): BodyAxes {
  const cosPitch = Math.cos(pitch)
  const sinPitch = Math.sin(pitch)
  const cosYaw = Math.cos(yaw)
  const sinYaw = Math.sin(yaw)
  const cosRoll = Math.cos(roll)
  const sinRoll = Math.sin(roll)

  return {
    right: {
      x: cosYaw * cosRoll + sinYaw * sinRoll * sinPitch,
      y: cosPitch * sinRoll,
      z: cosYaw * sinRoll * sinPitch - sinYaw * cosRoll,
    },
    up: {
      x: sinYaw * cosRoll * sinPitch - cosYaw * sinRoll,
      y: cosPitch * cosRoll,
      z: sinYaw * sinRoll + cosYaw * cosRoll * sinPitch,
    },
    forward: {
      x: -cosPitch * sinYaw,
      y: sinPitch,
      z: -cosPitch * cosYaw,
    },
  }
}

export function groundEffectFactor(agl: number, config: FlightConfig): number {
  const height = Math.max(0, agl)
  const span = Math.max(config.groundEffectHeight, 1e-3)
  return 1 + config.groundEffect / (1 + (height / span) ** 2)
}

export function thrustNewtons(rotorSpeed: number, agl: number, config: FlightConfig): number {
  return (
    config.thrustToWeight *
    config.mass *
    config.gravity *
    rotorSpeed *
    rotorSpeed *
    groundEffectFactor(agl, config)
  )
}

export function rotorPowerWatts(rotorSpeed: number, config: FlightConfig): number {
  const hoverRotor = Math.sqrt(1 / config.thrustToWeight)
  if (hoverRotor <= 0) return 0
  return config.hoverPowerWatts * (rotorSpeed / hoverRotor) ** 3
}

export function aerodynamicDrag(velocity: Vec3, config: FlightConfig): Vec3 {
  const airX = velocity.x - config.windX
  const airY = velocity.y
  const airZ = velocity.z - config.windZ
  const speed = Math.hypot(airX, airY, airZ)
  if (speed < 1e-6) return { x: 0, y: 0, z: 0 }
  const magnitude = 0.5 * config.airDensity * config.dragArea * speed
  return { x: -magnitude * airX, y: -magnitude * airY, z: -magnitude * airZ }
}

export function landingVerdict(
  closingSpeed: number,
  slideSpeed: number,
  tilt: number,
  config: FlightConfig,
): CrashReason {
  const scores: { reason: CrashReason; score: number }[] = [
    { reason: 'drop', score: closingSpeed / config.hardLandingSpeed },
    { reason: 'slide', score: slideSpeed / config.hardLandingSlide },
    { reason: 'tilt', score: tilt / config.hardLandingTilt },
  ]
  let worst = scores[0]
  for (const entry of scores) {
    if (entry.score > worst.score) worst = entry
  }
  return worst.score > 1 ? worst.reason : 'none'
}

export function flightReadout(
  state: FlightState,
  config: FlightConfig,
  terrain: TerrainSampler,
): FlightReadout {
  const ground = terrain.height(state.position.x, state.position.z)
  const agl = Math.max(0, state.position.y - ground)
  const axes = bodyAxes(state.pitch, state.roll, state.yaw)
  const tilt = angleBetween(axes.up, terrain.normal(state.position.x, state.position.z))
  const low = state.airborne && agl < 10
  return {
    agl,
    speed: Math.hypot(state.velocity.x, state.velocity.z),
    verticalSpeed: state.velocity.y,
    distance: Math.hypot(state.position.x, state.position.z),
    headingDeg: headingDegrees(state.yaw),
    tiltDeg: (tilt * 180) / Math.PI,
    rotor: state.rotorSpeed,
    collective: state.collective,
    powerWatts: rotorPowerWatts(state.rotorSpeed, config),
    airborne: state.airborne,
    crashed: state.crashed,
    crashReason: state.crashReason,
    sinkWarning: low && state.velocity.y < -config.hardLandingSpeed * 0.75,
    slideWarning: low && Math.hypot(state.velocity.x, state.velocity.z) > config.hardLandingSlide * 0.75,
    tiltWarning: low && tilt > config.hardLandingTilt * 0.75,
  }
}

export function stepFlight(
  state: FlightState,
  input: FlightInput,
  dt: number,
  config: FlightConfig,
  terrain: TerrainSampler,
): FlightState {
  if (state.crashed || dt <= 0) return state

  const s = cloneFlightState(state)
  const pitchIn = clamp(input.pitch, -1, 1)
  const rollIn = clamp(input.roll, -1, 1)
  const yawIn = clamp(input.yaw, -1, 1)
  const collectiveIn = clamp(input.collective, -1, 1)
  const agl = s.position.y - terrain.height(s.position.x, s.position.z)

  if (input.autoHover && s.airborne) {
    const heading = headingAxes(s.yaw)
    const forwardSpeed = s.velocity.x * heading.forward.x + s.velocity.z * heading.forward.z
    const rightSpeed = s.velocity.x * heading.right.x + s.velocity.z * heading.right.z
    s.hoverPitchI = clamp(
      s.hoverPitchI + forwardSpeed * dt,
      -config.hoverIntegralLimit,
      config.hoverIntegralLimit,
    )
    s.hoverRollI = clamp(
      s.hoverRollI + rightSpeed * dt,
      -config.hoverIntegralLimit,
      config.hoverIntegralLimit,
    )
    const pitchCmd = clamp(
      forwardSpeed / config.hoverSpeedForFullTilt + s.hoverPitchI * config.hoverIntegralGain,
      -1,
      1,
    )
    const rollCmd = clamp(
      -rightSpeed / config.hoverSpeedForFullTilt - s.hoverRollI * config.hoverIntegralGain,
      -1,
      1,
    )
    applyAttitude(s, pitchCmd, rollCmd, yawIn, dt, config)
    const target = hoverCollective(s, agl, collectiveIn * config.hoverClimb, config)
    const step = config.hoverCollectiveRate * dt
    s.collective = clamp(s.collective + clamp(target - s.collective, -step, step), 0, 1)
  } else {
    s.hoverPitchI = 0
    s.hoverRollI = 0
    if (s.airborne) {
      applyAttitude(s, pitchIn, rollIn, yawIn, dt, config)
    } else {
      const settle = 1 - Math.exp(-dt * config.groundSettle)
      s.pitch += (0 - s.pitch) * settle
      s.roll += (0 - s.roll) * settle
      s.pitchRate = 0
      s.rollRate = 0
      applyYaw(s, yawIn, dt, config)
    }
    s.collective = clamp(s.collective + collectiveIn * config.collectiveRate * dt, 0, 1)
  }

  const spool = 1 - Math.exp(-dt / Math.max(config.rotorTau, 1e-4))
  s.rotorSpeed += (s.collective - s.rotorSpeed) * spool

  const axes = bodyAxes(s.pitch, s.roll, s.yaw)
  const thrust = thrustNewtons(s.rotorSpeed, agl, config)

  if (!s.airborne) {
    const lift = thrust * Math.max(0, axes.up.y)
    const upright = axes.up.y > Math.cos(config.maxTilt)
    if (lift > config.mass * config.gravity * config.liftoffFactor && upright) {
      s.airborne = true
    } else {
      s.position.y = terrain.height(s.position.x, s.position.z)
      s.velocity.x = 0
      s.velocity.y = 0
      s.velocity.z = 0
      return s
    }
  }

  const drag = aerodynamicDrag(s.velocity, config)
  const forceX = axes.up.x * thrust + drag.x + config.mass * config.windAccelX
  const forceY = axes.up.y * thrust + drag.y - config.mass * config.gravity
  const forceZ = axes.up.z * thrust + drag.z + config.mass * config.windAccelZ

  s.velocity.x += (forceX / config.mass) * dt
  s.velocity.y += (forceY / config.mass) * dt
  s.velocity.z += (forceZ / config.mass) * dt
  s.position.x += s.velocity.x * dt
  s.position.y += s.velocity.y * dt
  s.position.z += s.velocity.z * dt

  const ground = terrain.height(s.position.x, s.position.z)
  if (s.position.y > ground) return s

  const normal = terrain.normal(s.position.x, s.position.z)
  const closing = -(s.velocity.x * normal.x + s.velocity.y * normal.y + s.velocity.z * normal.z)
  const slide = Math.hypot(s.velocity.x, s.velocity.z)
  const tilt = angleBetween(axes.up, normal)
  const verdict = landingVerdict(closing, slide, tilt, config)

  s.position.y = ground
  s.velocity.x = 0
  s.velocity.y = 0
  s.velocity.z = 0
  s.pitchRate = 0
  s.rollRate = 0
  s.yawRate = 0
  s.airborne = false
  if (verdict !== 'none') {
    s.crashed = true
    s.crashReason = verdict
  }
  return s
}

export function advanceFlight(
  state: FlightState,
  input: FlightInput,
  frameDt: number,
  accumulator: number,
  config: FlightConfig,
  terrain: TerrainSampler,
): { state: FlightState; accumulator: number } {
  let acc = accumulator + Math.min(Math.max(frameDt, 0), flightFixedDt * maxSubsteps)
  let next = state
  let steps = 0
  while (acc >= flightFixedDt && steps < maxSubsteps) {
    next = stepFlight(next, input, flightFixedDt, config, terrain)
    acc -= flightFixedDt
    steps += 1
  }
  return { state: next, accumulator: acc }
}

export function simulateFlight(
  state: FlightState,
  input: FlightInput,
  seconds: number,
  config: FlightConfig,
  terrain: TerrainSampler,
): FlightState {
  const steps = Math.max(0, Math.round(seconds / flightFixedDt))
  let next = state
  for (let step = 0; step < steps; step += 1) {
    next = stepFlight(next, input, flightFixedDt, config, terrain)
    if (next.crashed) return next
  }
  return next
}

function hoverCollective(state: FlightState, agl: number, climb: number, config: FlightConfig): number {
  const axes = bodyAxes(state.pitch, state.roll, state.yaw)
  const upY = Math.max(0.35, axes.up.y)
  const ge = groundEffectFactor(agl, config)
  const neededAccel = config.gravity - (state.velocity.y - climb) * config.hoverVerticalGain
  const rotor2 = neededAccel / (config.thrustToWeight * config.gravity * ge * upY)
  if (rotor2 <= 0) return 0
  return clamp(Math.sqrt(rotor2), 0, 1)
}

function applyAttitude(
  state: FlightState,
  pitchCmd: number,
  rollCmd: number,
  yawCmd: number,
  dt: number,
  config: FlightConfig,
) {
  const limit = config.maxTilt * 1.25
  // Positive euler roll raises the right wing. The stick's positive direction is right wing down.
  const targetPitch = pitchCmd * config.maxTilt
  const targetRoll = -rollCmd * config.maxTilt
  state.pitchRate +=
    ((targetPitch - state.pitch) * config.attitudeStiffness - state.pitchRate * config.attitudeDamping) * dt
  state.rollRate +=
    ((targetRoll - state.roll) * config.attitudeStiffness - state.rollRate * config.attitudeDamping) * dt
  state.pitchRate = clamp(state.pitchRate, -2.5, 2.5)
  state.rollRate = clamp(state.rollRate, -2.5, 2.5)
  state.pitch = clamp(state.pitch + state.pitchRate * dt, -limit, limit)
  state.roll = clamp(state.roll + state.rollRate * dt, -limit, limit)
  applyYaw(state, yawCmd, dt, config)
}

function applyYaw(state: FlightState, yawCmd: number, dt: number, config: FlightConfig) {
  // Positive euler yaw turns the nose left. Positive stick yaw turns it right.
  const target = -yawCmd * config.maxYawRate
  const follow = 1 - Math.exp(-dt / Math.max(config.yawTau, 1e-4))
  state.yawRate += (target - state.yawRate) * follow
  state.yaw += state.yawRate * dt
}

function headingDegrees(yaw: number): number {
  const degrees = -yaw * (180 / Math.PI)
  return ((degrees % 360) + 360) % 360
}

function headingAxes(yaw: number): { forward: Vec3; right: Vec3 } {
  const sinYaw = Math.sin(yaw)
  const cosYaw = Math.cos(yaw)
  return {
    forward: { x: -sinYaw, y: 0, z: -cosYaw },
    right: { x: cosYaw, y: 0, z: -sinYaw },
  }
}

function cloneFlightState(state: FlightState): FlightState {
  return {
    ...state,
    position: { ...state.position },
    velocity: { ...state.velocity },
  }
}
