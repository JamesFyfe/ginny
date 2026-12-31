import {
  cloneDamage,
  intactDamage,
  zeroLegLoad,
  type CraftDamage,
  type CrashCause,
  type CrashReason,
  type LegLoad,
} from './craft.ts'
import {
  footClearance,
  integrateOrientation,
  ratesFromSpin,
  resolveContacts,
  restOnSurface,
  spinFromRates,
  syncOrientation,
  type SurfaceTuning,
} from './contact.ts'
import { legTuning } from '../config/legs.ts'
import { noObstacles, type ObstacleIndex } from './obstacles.ts'
import { eulerToQuat, type Quat } from './quat.ts'
import type { TerrainSampler } from './terrain.ts'
import { angleBetween, clamp, cross, dot, length, type Vec3 } from './vec.ts'
import { applyImpact, stepWreck, type DamageTuning } from './wreck.ts'

/**
 * Fixed-step helicopter model. Mars air is thin, so drag barely slows you;
 * you brake by tilting the rotor back. Numbers live in config, not here.
 */
export type FlightConfig = SurfaceTuning &
  DamageTuning & {
  mass: number
  gravity: number
  airDensity: number
  /** Cd * area, m². Fuselage only; Mars drag stays small. */
  dragArea: number
  /**
   * Game drag on horizontal ground speed, N per (m/s)². Not physical: it sets
   * top speed at full tilt. Ground speed, not airspeed, so hover drift in wind is unchanged.
   */
  speedDrag: number
  /** Thrust over weight with the rotor at 100%. Assisted only gets there catching a fall (climbRotorMax). */
  thrustToWeight: number
  /** Seconds for rotor speed to catch the collective. */
  rotorTau: number
  /** How fast the collective moves at full stick, per second. */
  collectiveRate: number
  /** On the ground, lowering the collective is this fast, so a short hold stops the rotors. */
  groundCollectiveDrop: number
  /**
   * Assisted, holding power down with the lowest foot this close to the ground, m,
   * or touching it, drops the collective at groundCollectiveDrop to cut the rotor.
   */
  rotorCutClearance: number
  /** Parked with the rotors turning and no power held for this long, seconds, they shut down. */
  autoShutdownSeconds: number
  /** How fast collective tracks a vertical-speed target in assisted mode, per second. */
  hoverCollectiveRate: number
  /**
   * Assisted, holding power up: collective and rotor stay at or under this, opening to 1
   * as the sink goes from catchSinkFrom to catchSinkFull, m/s.
   */
  climbRotorMax: number
  catchSinkFrom: number
  catchSinkFull: number
  /** How fast the collective rises to catch a fall, per second. */
  catchRate: number
  /**
   * Assisted hover (no power input): collective and rotor never go above this, so a
   * fall is caught more slowly than power up would.
   */
  hoverRotorMax: number
  /** Assisted, holding power down: collective and rotor never go above this. */
  descentRotorMax: number
  /**
   * Assisted, while pitching or rolling: share of the lift lost to tilt that
   * power makes up, 0..1. Below 1 the craft still sinks a little in a turn.
   */
  tiltLiftAssist: number
  /** Sinking while leaning with no power held: extra lift per m/s of sink, m/s², and the most, as a share of her weight. */
  tiltSinkGain: number
  tiltSinkMost: number
  /**
   * Largest assisted pitch or roll, radians, reached at fullTiltSpeed.
   * Manual is not clamped. The rotor at climbRotorMax must still hold altitude at this tilt.
   */
  maxTilt: number
  /** With power up: the furthest she leans to turn spare lift into speed, radians, and how hard that lean answers a climb, 1/s (dashLimit). */
  dashTilt: number
  dashClimbGain: number
  /** Assisted flight: share of maxTilt the stick reaches in a hover, 0..1, and the speed at which it reaches all of it, m/s. */
  hoverTiltShare: number
  fullTiltSpeed: number
  /** On a gamepad: stick shaping, as attitudeExpo. */
  directExpo: number
  /** On a gamepad: hoverTiltShare. */
  directHoverTiltShare: number
  /** On a gamepad: flareShare, flareLift, flareHeight, flareFullHeight and the descent and recovery rates. */
  directFlare: number
  directFlareLift: number
  directFlareHeight: number
  directFlareFullHeight: number
  directDescentSlew: number
  directRecoverSlew: number
  /** On a gamepad: how far down the power-down trigger cuts the rotor, 0..1, and the slowest the rotor turns on less. */
  directCutAt: number
  directRotorLeast: number
  attitudeStiffness: number
  attitudeDamping: number
  /** Softer spring used while a pitch or roll stick is released: she levels without swinging past. */
  attitudeReturnStiffness: number
  attitudeReturnDamping: number
  /** Extra rate bleed near level, so a quick pitch or roll tap does not swing through. */
  attitudeFlickDamping: number
  /** The flick damping fades out by this lean, radians. */
  attitudeFlickTilt: number
  /** Stick curve. 1 is linear; higher softens small inputs. Full stick is unchanged. */
  attitudeExpo: number
  /** How fast a pitch or roll command grows at the start of a stick input, per second. */
  attitudeCommandRate: number
  /** How fast that command grows once the input is already underway, per second. */
  attitudeCommandFull: number
  /** Pitch and roll rate cap, rad/s. */
  maxAttitudeRate: number
  /** Assisted yaw speed at full stick, rad/s. Manual yaw is not capped by this. */
  maxYawRate: number
  /** Manual yaw speed at full stick, rad/s. Heading itself is not limited. */
  manualYawRate: number
  /** Yaw acceleration at the start of a stick input, rad/s². */
  yawAccel: number
  /** Yaw acceleration once the turn is already moving, rad/s². */
  yawAccelFull: number
  /** Yaw rate at which acceleration has firmed up, rad/s. */
  yawAccelRamp: number
  /** How quickly yaw rate falls away after the stick is released, seconds. */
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
  /** Tilt from the surface above this warns, radians. Matching a slope is not a crash. */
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
  /** Up (+) and down draughts, m/s²: a dust storm's gusts. None when left out. */
  windAccelY?: number
  /** Proportional gain from vertical-speed error to the thrust the rotor is asked for. */
  hoverVerticalGain: number
  /** The same while sinking faster than a descent target. */
  flareGain: number
  /** Largest vertical-speed error, m/s, that the power loop is allowed to chase at once. */
  assistedVerticalBand: number
  /** Letting go of power up in a climb: weight dropped per m/s of climb, 1/s, the most of it, 0..1, and how fast the rotor moves, per second. */
  climbCutGain: number
  climbCut: number
  climbCutRate: number
  /** How fast the rotor comes back when power down is let go above flareHeight, per second. The flare is quicker. */
  descentReleaseRate: number
  /** The same three for power down pressed in a climb, or held past descentCutSeconds. */
  descentCutGain: number
  descentCut: number
  descentCutRate: number
  /** The speed the auto-flare brings a descent down to by the ground, m/s. */
  assistedDescent: number
  /** The fastest descent asked for above flareHeight, m/s (descentLimit). */
  assistedDescentMax: number
  /** Assisted: full power down held this long, seconds, cuts the rotor until it is let go. */
  descentCutSeconds: number
  /** Rotor speed under which a fresh press of power down finds it still cut. */
  descentCutRotor: number
  /** Height, m, by which the limit is back to assistedDescent, and how hard it brakes on the way down to it, m/s². */
  descentSlowHeight: number
  descentBrake: number
  /** Metres above descentSlowHeight over which the quicker response to power down comes in. */
  descentQuickSpan: number
  /** Up high, holding power down: climb-target slew, m/s²; collective rate, per second; speed error it acts on, m/s. */
  descentQuickSlew: number
  descentQuickRate: number
  descentQuickBand: number
  /** Lift gained from the air rushing up through the rotor, share per m/s of sink past descentLiftFrom. */
  descentLift: number
  descentLiftFrom: number
  /**
   * The auto-flare's cushion near the ground: extra lift, share per m/s of sink past
   * assistedDescent, for up to flareLiftSpan m/s. The flare starts below flareHeight, m; the cushion is full by flareFullHeight.
   */
  flareLift: number
  flareLiftSpan: number
  /** Share of the auto-flare's speed limit and quick catch that works, 0..1. */
  flareShare: number
  flareHeight: number
  flareFullHeight: number
  /** How fast assisted mode speeds up a descent, m/s². */
  assistedDescentSlew: number
  /** How fast it eases back toward a hover after you release power, m/s². */
  assistedRecoverSlew: number
  /**
   * Hands-off horizontal speed decay time in assisted mode, seconds.
   * Leveling can overshoot and shed a little speed; this fades whatever remains.
   */
  horizontalBleedTau: number
  /** Pitch and roll rate at full stick in manual mode, rad/s. */
  manualAttitudeRate: number
  /** How quickly those rates follow the stick, seconds. */
  manualAttitudeTau: number
  /** Power at out-of-ground-effect hover, watts. Scales with rotor speed cubed. */
  hoverPowerWatts: number
  /** Extra draw at speedPowerRef, as a share of the rotor-speed draw. */
  speedPowerGain: number
  /** Horizontal ground speed, m/s, at which the extra draw is speedPowerGain. */
  speedPowerRef: number
  /** How steeply the extra draw grows with speed. 3 rises like parasite power. */
  speedPowerExponent: number
  /** Body and rotor friction. High enough that a shell strike catches and rotates the craft. */
  contactFriction: number
  /** Leg and foot friction, combined with the ground by taking the lower. Low, so the skids slide instead of tripping. */
  legFriction: number
  /** Feet stay dead. The shell is a little livelier. */
  contactRestitution: number
  /** Yaw inertia, kg·m². Large enough that a catch tumbles instead of twitching. */
  inertia: number
  /** Vertical closing speed that breaks the airframe apart, m/s. */
  breakupSpeed: number
  /** Horizontal speed that breaks the airframe apart, m/s. */
  breakupSlide: number
  /** Friction one skid can take before it snaps, N·s. */
  legBreakImpulse: number
  /** How hard a blade can clip the ground or a rock and keep turning. 1, or left out, is stock. */
  bladeToughness?: number
  /**
   * Shock absorbers in the legs (Sturdy legs): while a foot is down, upward rebound
   * and sliding of the feet die away at this rate, 1/s, and tipping further over is held
   * back (up to legTuning.tipDampingMax). Rocking down flat is left free, so a tilted
   * landing settles at once.
   * Absent or 0 for the stock legs.
   */
  legDamping?: number
  /**
   * Wide foot pads (Sturdy legs): share of the horizontal speed bled off when the
   * feet first touch, 0–1, so a landing with some drift stops instead of sliding.
   */
  touchdownBrake?: number
  /** Sandbox: impacts never break anything. */
  invulnerable?: boolean
}

export type { CrashCause, CrashReason }

/**
 * The hardest a touchdown has been since Ginny was last clear of the ground: the worst
 * vertical (closing) and sideways speed, m/s, and tilt from the surface, radians. The
 * crash rules read it as she lands (landingDamage, src/game/wreck.ts).
 */
export type Touchdown = { closing: number; slide: number; tilt: number }

export function zeroTouchdown(): Touchdown {
  return { closing: 0, slide: 0, tilt: 0 }
}

export type FlightState = {
  position: Vec3
  velocity: Vec3
  pitch: number
  roll: number
  yaw: number
  pitchRate: number
  rollRate: number
  yawRate: number
  /** Smoothed assisted pitch stick. Starts slow so a tap does not kick the disc. */
  pitchCommand: number
  /** Smoothed assisted roll stick. */
  rollCommand: number
  /** 0..1 target the rotor is catching. */
  collective: number
  /** 0..1. Thrust grows with the square, power with the cube. */
  rotorSpeed: number
  /** Vertical speed, m/s, that assisted power is currently chasing. */
  assistedClimb: number
  /** Seconds full power down has been held in assisted flight. Cuts the rotor at descentCutSeconds. */
  descentHeld: number
  /** Seconds parked with the rotors turning and no power held. Shuts them down at the limit. */
  groundIdle: number
  airborne: boolean
  crashed: boolean
  crashReason: CrashReason
  crashCause: CrashCause
  /** Feet or fuselage are against the ground or an obstacle. Attitude becomes physical. */
  touching: boolean
  /** Consecutive quiet contact frames before the skids are treated as planted. */
  settleSteps: number
  /** World angular velocity, rad/s. Contact torques write this; free flight keeps euler rates. */
  spin: Vec3
  /** YXZ quaternion. The rendered craft and the contact frame both read it. */
  orientation: Quat
  legLoad: LegLoad
  damage: CraftDamage
  touchdown: Touchdown
}

export type ControlMode = 'assisted' | 'manual'

export type FlightInput = {
  /** -1 nose down, +1 nose up. */
  pitch: number
  /** -1 left, +1 right wing down. */
  roll: number
  /** -1 left, +1 nose right. */
  yaw: number
  /** -1 lower collective, +1 raise it. */
  collective: number
  /**
   * Assisted springs pitch and roll back to level and holds a climb while you are level.
   * Tilting does not add power, so a pitch or roll loses altitude until you add it.
   * Manual keeps the pitch and roll you set, and power stays where you leave it.
   */
  controlMode: ControlMode
  /**
   * Assisted flight on a gamepad, whose stick and triggers ask for a share themselves: a
   * part-held stick is finer
   * (directExpo), power up holds the rotor by how far it is pressed, and the auto-flare is weaker
   * (directFlare).
   */
  direct?: boolean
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
  crashCause: CrashCause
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

/** Below this, with the collective at zero, the rotors are treated as stopped. */
export const rotorStopSpeed = 0.01

/** Any rotor motion at all. Charging and the radio link wait until this is false. */
export function rotorsTurning(rotorSpeed: number): boolean {
  return rotorSpeed > 0
}

const maxSubsteps = 8

export function createFlightState(overrides: Partial<FlightState> = {}): FlightState {
  const { position, velocity, spin, orientation, damage, legLoad, touchdown, ...rest } = overrides
  const state: FlightState = {
    position: { x: 0, y: 0, z: 0, ...position },
    velocity: { x: 0, y: 0, z: 0, ...velocity },
    pitch: 0,
    roll: 0,
    yaw: 0,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    pitchCommand: 0,
    rollCommand: 0,
    collective: 0,
    rotorSpeed: 0,
    assistedClimb: 0,
    descentHeld: 0,
    groundIdle: 0,
    airborne: false,
    crashed: false,
    crashReason: 'none',
    crashCause: 'none',
    touching: false,
    settleSteps: 0,
    spin: { x: 0, y: 0, z: 0, ...spin },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    legLoad: { ...zeroLegLoad(), ...legLoad },
    damage: damage ? cloneDamage(damage) : intactDamage(),
    touchdown: { ...zeroTouchdown(), ...touchdown },
    ...rest,
  }
  state.orientation = orientation ?? eulerToQuat(state.pitch, state.yaw, state.roll)
  return state
}

/** Hands-off manual flight. The scene starts in assisted mode and opts in. */
export function zeroFlightInput(): FlightInput {
  return { pitch: 0, roll: 0, yaw: 0, collective: 0, controlMode: 'manual' }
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

/** Thrust over weight that power up holds in ordinary flight, without the reserve for catching a fall. */
export function climbThrustToWeight(config: Pick<FlightConfig, 'thrustToWeight' | 'climbRotorMax'>): number {
  return config.thrustToWeight * config.climbRotorMax ** 2
}

/** Largest tilt at which that thrust still holds altitude, radians. */
export function levelTiltLimit(config: Pick<FlightConfig, 'thrustToWeight' | 'climbRotorMax'>): number {
  const thrust = climbThrustToWeight(config)
  return thrust > 1 ? Math.acos(1 / thrust) : 0
}

/** Lift to spare over weight that the hands-off rotor cap always leaves. */
const hoverMargin = 1.05

/** The hands-off rotor cap for a heavier craft: `cap`, unless she needs more than that to hover with a little to spare. */
export function hoverRotorCap(cap: number, thrustToWeight: number): number {
  return Math.min(1, Math.max(cap, Math.sqrt(hoverMargin / thrustToWeight)))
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

/**
 * Battery draw in flight: the rotor-speed draw, raised steeply with horizontal
 * speed so fast flight costs range. A stopped rotor draws nothing at any speed.
 */
export function flightPowerWatts(
  rotorSpeed: number,
  velocity: Vec3,
  config: FlightConfig,
): number {
  const rotor = rotorPowerWatts(rotorSpeed, config)
  if (rotor <= 0 || config.speedPowerRef <= 0) return rotor
  const speed = Math.hypot(velocity.x, velocity.z) / config.speedPowerRef
  return rotor * (1 + config.speedPowerGain * speed ** config.speedPowerExponent)
}

/** Game drag that caps cruising speed smoothly. Horizontal only, so climbs and landings are untouched. */
export function speedDrag(velocity: Vec3, config: FlightConfig): Vec3 {
  const speed = Math.hypot(velocity.x, velocity.z)
  if (speed < 1e-6) return { x: 0, y: 0, z: 0 }
  const magnitude = config.speedDrag * speed
  return { x: -magnitude * velocity.x, y: 0, z: -magnitude * velocity.z }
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

/** What a touchdown at this speed does. Tilt is left to the contact solver. */
export function landingDamage(closingSpeed: number, slideSpeed: number, config: FlightConfig): CrashReason {
  if (closingSpeed >= config.breakupSpeed || slideSpeed >= config.breakupSlide) return 'breakup'
  if (closingSpeed >= config.hardLandingSpeed || slideSpeed >= config.hardLandingSlide) return 'leg'
  return 'none'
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
  // Warn only when coming down too fast close to the ground, where it matters.
  const low = state.airborne && agl < 4 && !config.invulnerable
  // Coming down close to the speed that breaks a leg (legTuning.sinkWarningShare of it).
  const descending = state.velocity.y < -config.hardLandingSpeed * legTuning.sinkWarningShare
  return {
    agl,
    speed: Math.hypot(state.velocity.x, state.velocity.z),
    verticalSpeed: state.velocity.y,
    distance: Math.hypot(state.position.x, state.position.z),
    headingDeg: headingDegrees(state.yaw),
    tiltDeg: (tilt * 180) / Math.PI,
    rotor: state.rotorSpeed,
    collective: state.collective,
    powerWatts: flightPowerWatts(state.rotorSpeed, state.velocity, config),
    airborne: state.airborne,
    crashed: state.crashed,
    crashReason: state.crashReason,
    crashCause: state.crashCause,
    sinkWarning: low && descending,
    slideWarning: low && descending && Math.hypot(state.velocity.x, state.velocity.z) > config.hardLandingSlide * 0.75,
    tiltWarning: low && descending && tilt > config.hardLandingTilt * 0.75,
  }
}

/**
 * One physics step. A number that is not one (NaN, infinity) never gets out of here, or
 * into the physics world, which would not recover from it: she stops where she was instead.
 */
export function stepFlight(
  state: FlightState,
  input: FlightInput,
  dt: number,
  config: FlightConfig,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex = noObstacles,
): FlightState {
  if (!(dt > 0)) return state
  const next = stepOnce(state, input, dt, config, terrain, obstacles)
  return sound(next) ? next : halted(state)
}

function sound(s: FlightState): boolean {
  // Any one of them bad makes the sum bad.
  const sum =
    s.position.x + s.position.y + s.position.z + s.velocity.x + s.velocity.y + s.velocity.z +
    s.spin.x + s.spin.y + s.spin.z + s.orientation.x + s.orientation.y + s.orientation.z + s.orientation.w +
    s.pitch + s.yaw + s.roll + s.pitchRate + s.yawRate + s.rollRate + s.collective + s.rotorSpeed + s.assistedClimb
  return Number.isFinite(sum)
}

/** The same place and attitude, with all motion gone. */
function halted(state: FlightState): FlightState {
  return {
    ...cloneFlightState(state),
    velocity: { x: 0, y: 0, z: 0 },
    spin: { x: 0, y: 0, z: 0 },
    pitchRate: 0,
    yawRate: 0,
    rollRate: 0,
    assistedClimb: 0,
  }
}

const padConfigs = new WeakMap<FlightConfig, FlightConfig>()

/** The tuning a gamepad flies with: the direct* numbers in place of the keyboard's. */
function padConfig(config: FlightConfig): FlightConfig {
  let pad = padConfigs.get(config)
  if (!pad) {
    pad = {
      ...config,
      attitudeExpo: config.directExpo,
      hoverTiltShare: config.directHoverTiltShare,
      flareShare: config.directFlare,
      flareLift: config.directFlareLift,
      flareHeight: config.directFlareHeight,
      flareFullHeight: config.directFlareFullHeight,
      assistedDescentSlew: config.directDescentSlew,
      assistedRecoverSlew: config.directRecoverSlew,
    }
    padConfigs.set(config, pad)
  }
  return pad
}

function stepOnce(
  state: FlightState,
  input: FlightInput,
  dt: number,
  tuning: FlightConfig,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex,
): FlightState {
  const config = input.direct ? padConfig(tuning) : tuning
  if (state.crashed) {
    const wreck = cloneFlightState(state)
    stepWreck(wreck, dt, config, terrain, obstacles)
    return wreck
  }

  const s = cloneFlightState(state)
  // On Percy's deck pad, or just over it, she moves with it as it drives and turns. The step
  // works from the pad, so parked is at rest and a slide is over the pad. In the air her
  // velocity is over the ground: lifting off adds Percy's to it.
  const pad = obstacles.solids?.carry(s, dt) ?? null
  if (pad && s.airborne) {
    s.velocity.x -= pad.x
    s.velocity.z -= pad.z
  }
  const next = stepBody(s, input, dt, config, terrain, obstacles)
  if (pad && next.airborne) {
    next.velocity.x += pad.x
    next.velocity.z += pad.z
  }
  return next
}

/** The rest of the step, once Percy has moved her. Changes and returns `s`. */
function stepBody(
  s: FlightState,
  input: FlightInput,
  dt: number,
  config: FlightConfig,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex,
): FlightState {
  const pitchIn = clamp(input.pitch, -1, 1)
  const rollIn = clamp(input.roll, -1, 1)
  const yawIn = clamp(input.yaw, -1, 1)
  const collectiveIn = clamp(input.collective, -1, 1)
  const agl = s.position.y - terrain.height(s.position.x, s.position.z)
  const wasTouching = s.touching
  // The flare's height is under her feet, so it lands her on Percy's pad or a rock as gently as on the ground.
  const drop = !s.airborne ? 0 : flareDrop(s, agl, config, terrain, obstacles)
  if (!s.airborne || s.touching || input.controlMode !== 'assisted' || !isFullPowerDown(collectiveIn, config, input.direct)) s.descentHeld = 0
  else if (s.descentHeld === 0 && s.rotorSpeed < config.descentCutRotor) s.descentHeld = config.descentCutSeconds
  else s.descentHeld += dt

  if (!s.airborne) {
    s.pitchRate = 0
    s.rollRate = 0
    // Her feet hold her: she turns only once she is off the ground.
    s.yawRate = 0
    const rate = collectiveIn < 0 ? config.groundCollectiveDrop : config.collectiveRate
    const most = input.controlMode === 'manual' ? 1 : config.climbRotorMax
    s.collective = clamp(s.collective + collectiveIn * rate * dt, 0, most)
    if (collectiveIn > 0 || s.collective <= 0) {
      s.groundIdle = 0
    } else {
      s.groundIdle += dt
      if (s.groundIdle >= config.autoShutdownSeconds) {
        s.collective = 0
        s.groundIdle = 0
      }
    }
    s.assistedClimb = 0
    s.pitchCommand = 0
    s.rollCommand = 0
  } else if (s.touching) {
    s.groundIdle = 0
    applyCollective(s, pitchIn, rollIn, collectiveIn, dt, config, agl, drop, input.controlMode, input.direct)
    // Not while powering up to leave: that rise is wanted.
    // In assisted flight stock legs are steadied against tipping over too.
    const steady = input.controlMode === 'assisted' ? legTuning.assistedTipDamping : 0
    if (collectiveIn <= 0) dampTouchdown(s, dt, config.legDamping ?? 0, steady, terrain)
    // Rapier integrates spin itself. Doing it here as well would turn the craft twice.
    if (!obstacles.solids) integrateOrientation(s, dt)
  } else if (input.controlMode === 'assisted') {
    s.groundIdle = 0
    applyAttitude(s, pitchIn, rollIn, yawIn, dt, config, collectiveIn > 0 ? dashLimit(s, agl, drop, config) : config.maxTilt)
    const tilting = Math.abs(pitchIn) >= 0.05 || Math.abs(rollIn) >= 0.05
    if (collectiveIn > 0) {
      raiseCollective(s, collectiveIn, tilting, agl, dt, config, input.direct)
    } else if (collectiveIn < 0 && footClearance(s, terrain, obstacles) < config.rotorCutClearance) {
      // Feet all but down: power down cuts the rotor, as it does when parked.
      s.collective = clamp(s.collective + collectiveIn * config.groundCollectiveDrop * dt, 0, 1)
      s.assistedClimb = s.velocity.y
    } else {
      s.collective = assistedCollective(s, collectiveIn, tilting, agl, drop, dt, config, input.direct)
    }
  } else {
    s.groundIdle = 0
    applyManualAttitude(s, pitchIn, rollIn, yawIn, dt, config)
    s.collective = clamp(s.collective + collectiveIn * config.collectiveRate * dt, 0, 1)
    s.assistedClimb = s.velocity.y
  }

  if (input.controlMode === 'manual') {
    s.rotorSpeed = s.collective
  } else {
    const spool = 1 - Math.exp(-dt / Math.max(config.rotorTau, 1e-4))
    s.rotorSpeed += (s.collective - s.rotorSpeed) * spool
  }
  // The spool-down tail would never quite reach zero. Stopped means stopped, so charging can resume.
  if (s.collective <= 0 && s.rotorSpeed < rotorStopSpeed) s.rotorSpeed = 0

  if (!s.touching) syncOrientation(s)
  const axes = bodyAxes(s.pitch, s.roll, s.yaw)
  const thrust = thrustNewtons(s.rotorSpeed, agl, config) * descentLiftFactor(s.velocity.y, drop, config)

  if (!s.airborne) {
    // Ground effect would hop a hover-power landing straight back up. Lift off on surplus thrust.
    const parkedThrust = thrustNewtons(s.rotorSpeed, config.groundEffectHeight * 8, config)
    const parkedLift = parkedThrust * Math.max(0, axes.up.y)
    if (parkedLift > config.mass * config.gravity * config.liftoffFactor && axes.up.y > 0.5) {
      s.airborne = true
      s.touchdown = zeroTouchdown()
    } else {
      if (obstacles.solids) obstacles.solids.settle(s, terrain, config)
      else restOnSurface(s, terrain, obstacles)
      s.velocity.x = 0
      s.velocity.y = 0
      s.velocity.z = 0
      s.spin.x = 0
      s.spin.y = 0
      s.spin.z = 0
      s.pitchRate = 0
      s.rollRate = 0
      s.touching = false
      s.settleSteps = 0
      s.legLoad = zeroLegLoad()
      return s
    }
  }

  const drag = aerodynamicDrag(s.velocity, config)
  const governor = speedDrag(s.velocity, config)
  const forceX = axes.up.x * thrust + drag.x + governor.x + config.mass * config.windAccelX
  const forceY = axes.up.y * thrust + drag.y + config.mass * ((config.windAccelY ?? 0) - config.gravity)
  const forceZ = axes.up.z * thrust + drag.z + governor.z + config.mass * config.windAccelZ

  s.velocity.x += (forceX / config.mass) * dt
  s.velocity.y += (forceY / config.mass) * dt
  s.velocity.z += (forceZ / config.mass) * dt
  if (!s.touching && input.controlMode === 'assisted' && Math.abs(pitchIn) < 0.02 && Math.abs(rollIn) < 0.02) {
    bleedHorizontal(s, dt, config)
  }
  const ogeThrust = thrustNewtons(s.rotorSpeed, config.groundEffectHeight * 8, config)
  const lift = ogeThrust * Math.max(0, axes.up.y)
  const climbing =
    s.velocity.y >= -0.05 && lift > config.mass * config.gravity * config.liftoffFactor && axes.up.y > 0.5
  if (obstacles.solids) {
    if (!sound(s)) return s
    const impact = obstacles.solids.step(s, dt, config, terrain, s.touching ? 'dynamic' : 'locked')
    return finishContact(s, impact, dt, config, terrain, obstacles, climbing)
  }

  s.position.x += s.velocity.x * dt
  s.position.y += s.velocity.y * dt
  s.position.z += s.velocity.z * dt

  if (climbing) {
    const clearance = footClearance(s, terrain, obstacles)
    if (clearance < 0) s.position.y -= clearance
    if (s.touching) {
      const rates = ratesFromSpin(s)
      s.pitchRate = rates.pitch
      s.rollRate = rates.roll
      s.yawRate = rates.yaw
    }
    s.touching = false
    s.settleSteps = 0
  } else if (!wasTouching && footClearance(s, terrain, obstacles) < 0.05) {
    s.spin = spinFromRates(s)
  }

  const impact = resolveContacts(s, dt, config, terrain, obstacles, !climbing)
  return finishContact(s, impact, dt, config, terrain, obstacles, climbing)
}

function finishContact(
  s: FlightState,
  impact: ReturnType<typeof resolveContacts>,
  dt: number,
  config: FlightConfig,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex,
  climbing: boolean,
): FlightState {
  const firstContact = !s.touching
  if (impact.contacts > 0) applyImpact(s, impact, config)
  if (impact.contacts > 0 && !s.damage.apart) {
    // Vertical speed is worst over the whole contact; sideways speed and tilt are taken as
    // the feet meet the ground, before the landing itself sways the craft.
    const closing = Math.max(0, ...Object.values(impact.closing).map((value) => value ?? 0))
    s.touchdown = { ...s.touchdown, closing: Math.max(s.touchdown.closing, closing) }
    if (firstContact) {
      const up = bodyAxes(s.pitch, s.roll, s.yaw).up
      const tilt = angleBetween(up, terrain.normal(s.position.x, s.position.z))
      s.touchdown.slide = Math.max(s.touchdown.slide, impact.slide)
      s.touchdown.tilt = Math.max(s.touchdown.tilt, tilt)
    }
    // Wide foot pads bite on the first touch and bleed off the drift.
    if (firstContact && !s.crashed && config.touchdownBrake) {
      const keep = 1 - clamp(config.touchdownBrake, 0, 1)
      s.velocity.x *= keep
      s.velocity.z *= keep
    }
    // Sprung legs swallow the rebound as the contact makes it, before she can leave the ground on it.
    if (config.legDamping && !s.crashed && !climbing && s.velocity.y > 0) s.velocity.y *= Math.exp(-config.legDamping * dt)
    s.touching = true
    if (!climbing) {
      const speed = length(s.velocity)
      const turning = length(s.spin)
      const quiet = impact.supportingFeet >= 3 && speed < 0.4 && turning < 0.55 && s.velocity.y > -0.3
      s.settleSteps = !s.crashed && quiet ? s.settleSteps + 1 : 0
      if (s.settleSteps >= 4) {
        s.airborne = false
        s.touching = false
        s.settleSteps = 0
        s.legLoad = zeroLegLoad()
        if (obstacles.solids) obstacles.solids.settle(s, terrain, config)
        else restOnSurface(s, terrain, obstacles)
        s.velocity.x = 0
        s.velocity.y = 0
        s.velocity.z = 0
        s.spin.x = 0
        s.spin.y = 0
        s.spin.z = 0
        s.pitchRate = 0
        s.rollRate = 0
        s.yawRate = 0
      }
    } else {
      s.settleSteps = 0
    }
  } else if (climbing || footClearance(s, terrain, obstacles) > 0.08) {
    if (s.touching) {
      const rates = ratesFromSpin(s)
      s.pitchRate = rates.pitch
      s.rollRate = rates.roll
      s.yawRate = rates.yaw
    }
    s.touching = false
    s.settleSteps = 0
    if (!s.crashed) s.legLoad = zeroLegLoad()
  }
  // Well clear of the ground: the next touchdown is a new one.
  const touched = s.touchdown.closing > 0 || s.touchdown.slide > 0 || s.touchdown.tilt > 0
  if (touched && !s.touching && s.airborne && !s.crashed && footClearance(s, terrain, obstacles) > touchdownResetClearance) {
    s.touchdown = zeroTouchdown()
  }
  return s
}

/** Feet this far up, m, end a touchdown: a hop or a bounce lower than this is still the same landing. */
const touchdownResetClearance = 0.5

function applyCollective(
  state: FlightState,
  pitchIn: number,
  rollIn: number,
  collectiveIn: number,
  dt: number,
  config: FlightConfig,
  agl: number,
  drop: number,
  mode: ControlMode,
  direct = false,
) {
  if (mode === 'manual') {
    state.collective = clamp(state.collective + collectiveIn * config.collectiveRate * dt, 0, 1)
    state.assistedClimb = state.velocity.y
    return
  }
  const tilting = Math.abs(pitchIn) >= 0.05 || Math.abs(rollIn) >= 0.05
  if (collectiveIn > 0) {
    raiseCollective(state, collectiveIn, tilting, agl, dt, config, direct)
    return
  }
  if (collectiveIn < 0) {
    // On a foot, power down cuts the rotor, so a slope landing can be finished.
    state.collective = clamp(state.collective + collectiveIn * config.groundCollectiveDrop * dt, 0, 1)
    state.assistedClimb = state.velocity.y
    return
  }
  // Sprung legs take her weight as soon as a foot is down: the rotor eases off, so she
  // drops onto the other feet rather than hanging tilted on hover power. So do stock legs
  // after a firm touchdown: held near a hover, the bounce would tip her over on one foot.
  const settling = Boolean(config.legDamping) || state.touchdown.closing > legTuning.firmTouchdown
  state.assistedClimb = slewClimb(state.assistedClimb, settling ? -legTuning.settleSink : 0, dt, config)
  if (!tilting) {
    // With a foot down the assist only lowers power. A cut rotor stays cut until power up.
    const target = hoverCollective(state, agl, drop, state.assistedClimb, config)
    const cap = config.hoverRotorMax
    const step = (settling ? config.groundCollectiveDrop : config.hoverCollectiveRate) * dt
    const delta = clamp(Math.min(target, cap) - state.collective, -step, 0)
    state.collective = clamp(state.collective + delta, 0, cap)
  }
}

export function advanceFlight(
  state: FlightState,
  input: FlightInput,
  frameDt: number,
  accumulator: number,
  config: FlightConfig,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex = noObstacles,
): { state: FlightState; accumulator: number; previous: FlightState | null } {
  let acc = accumulator + Math.min(Math.max(frameDt, 0), flightFixedDt * maxSubsteps)
  let next = state
  let previous: FlightState | null = null
  let steps = 0
  while (acc >= flightFixedDt && steps < maxSubsteps) {
    previous = next
    next = stepFlight(next, input, flightFixedDt, config, terrain, obstacles)
    acc -= flightFixedDt
    steps += 1
  }
  // Steps capped: drop the backlog rather than carry it, so the render blend stays within one step.
  if (steps >= maxSubsteps) acc = Math.min(acc, flightFixedDt * 0.999)
  return { state: next, accumulator: acc, previous }
}

export function simulateFlight(
  state: FlightState,
  input: FlightInput,
  seconds: number,
  config: FlightConfig,
  terrain: TerrainSampler,
  obstacles: ObstacleIndex = noObstacles,
): FlightState {
  const steps = Math.max(0, Math.round(seconds / flightFixedDt))
  let next = state
  for (let step = 0; step < steps; step += 1) {
    next = stepFlight(next, input, flightFixedDt, config, terrain, obstacles)
    if (next.crashed) return next
  }
  return next
}

/**
 * Fastest assisted descent at this height over what is below, m/s: assistedDescentMax down to
 * flareHeight. Below that the auto-flare eases it to assistedDescent by descentSlowHeight, at a
 * braking the rotor can hold, taken `ahead` metres further down.
 */
export function descentLimit(height: number, config: FlightConfig, ahead = 0): number {
  const low = config.assistedDescent
  const most = Math.max(low, config.assistedDescentMax)
  if (height >= config.flareHeight) return most
  const room = Math.max(0, height - ahead - config.descentSlowHeight)
  return Math.min(most, Math.sqrt(low * low + 2 * config.descentBrake * room))
}

/** The trigger, -1..0, that asks direct assisted flight (assistedCollective) for a steady descent at `speed`, `drop` metres up. Never far enough to cut the rotor. */
export function directDescentStick(speed: number, drop: number, climb: number, config: FlightConfig): number {
  const direct = padConfig(config)
  const near = descentLimit(Math.max(0, drop), direct, Math.max(0, -climb) * 0.3)
  const limit = lerp(descentLimit(Number.POSITIVE_INFINITY, direct), near, direct.flareShare)
  return -Math.min(Math.sqrt(speed / limit), config.directCutAt - 0.05)
}

/** The stick that leans her by `pitch` (nose up) and `roll` (right side down), radians, in direct assisted flight. */
export function directLeanStick(state: FlightState, pitch: number, roll: number, config: FlightConfig): { pitch: number; roll: number } {
  const direct = padConfig(config)
  const most = tiltLimits(state, direct)
  const stick = (lean: number, limit: number) => shapedStick(clamp(lean / limit, -1, 1), 1 / direct.attitudeExpo)
  return { pitch: stick(pitch, most.pitch), roll: stick(roll, most.roll) }
}

/** Power down pressed at least this far is all the way: held, it cuts the rotor. */
const fullPowerDown = -0.95

/** Power down held all the way. A gamepad's trigger has to be right at the end of its travel. */
function isFullPowerDown(collectiveIn: number, config: FlightConfig, direct = false): boolean {
  return collectiveIn <= (direct ? -config.directCutAt : fullPowerDown)
}

/** Percy's deck pad stands this far over the ground at most, m: closer than this over flareHeight, look for it. */
const raisedGround = 4

/** Height for the flare, m: feet to whatever is below while low, plain height above the ground higher up. */
function flareDrop(s: FlightState, agl: number, config: FlightConfig, terrain: TerrainSampler, obstacles: ObstacleIndex): number {
  if (agl > config.flareHeight + raisedGround) return agl
  return clamp(footClearance(s, terrain, obstacles), 0, Math.max(0, agl))
}

/** 0 near the ground, where power down answers gently for landing, to 1 higher up. */
function descentQuickness(height: number, config: FlightConfig): number {
  const t = clamp((height - config.descentSlowHeight) / Math.max(config.descentQuickSpan, 1e-3), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Both the lift and the quicker rotor recovery build up below the flare height. */
function flareStrength(drop: number, config: FlightConfig): number {
  return clamp((config.flareHeight - drop) / Math.max(config.flareHeight - config.flareFullHeight, 1e-3), 0, 1)
}

/** Air rushing up through the rotor in a fast descent adds lift, and near the ground the flare's cushion adds more. */
function descentLiftFactor(verticalSpeed: number, drop: number, config: FlightConfig): number {
  const cushion = config.flareLift * flareStrength(drop, config) * clamp(-verticalSpeed - config.assistedDescent, 0, config.flareLiftSpan)
  return 1 + cushion + config.descentLift * clamp(-verticalSpeed - config.descentLiftFrom, 0, 8)
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/**
 * Assisted flight with no power held, or power down: the collective after this step. It
 * chases a climb target, never past 80% holding power down or 90% hands off. Flown direct, a
 * trigger pressed part of the way holds a steady descent, finer near the top of its travel.
 */
function assistedCollective(
  s: FlightState,
  collectiveIn: number,
  tilting: boolean,
  agl: number,
  drop: number,
  dt: number,
  config: FlightConfig,
  direct = false,
): number {
  const down = collectiveIn < 0
  const climb = s.velocity.y
  const cut = s.descentHeld >= config.descentCutSeconds
  // The flare brings the limit in below flareHeight. Taken a moment ahead, since the rotor lags.
  const flare = config.flareShare
  const limit = lerp(descentLimit(Number.POSITIVE_INFINITY, config), descentLimit(drop, config, Math.max(0, -climb) * 0.3), flare)
  // A lower descent slew near the ground makes short taps finer.
  const quick = lerp(1, descentQuickness(drop, config), flare)
  const slew = lerp(config.assistedDescentSlew, config.descentQuickSlew, quick)
  // A climb is over the moment power up is let go, and a descent target never runs on past her real one.
  const from = Math.min(0, down ? s.assistedClimb : Math.max(s.assistedClimb, climb))
  s.assistedClimb = Math.max(-limit, slewClimb(from, (direct ? collectiveIn * Math.abs(collectiveIn) : collectiveIn) * limit, dt, config, slew))

  let band = down ? lerp(config.assistedVerticalBand, config.descentQuickBand, quick) : config.assistedVerticalBand
  // Still rising with power up let go: the rotor drops as far as the speed asks.
  // Past the flare's limit it may ask for all the lift its cap allows.
  if (climb > 0 || climb < -limit) band = Number.POSITIVE_INFINITY
  let target = hoverCollective(s, agl, drop, s.assistedClimb, config, band, down ? config.descentCut : config.climbCut, down)
  if (tilting && !down) {
    // A pitch or roll spends lift sideways. Power makes up for it, and for any sink so far, so she holds height.
    const hold = tiltHoverCollective(s, agl, config.tiltLiftAssist, config)
    const sinking = Math.min(config.tiltSinkMost, (Math.max(0, -climb) * config.tiltSinkGain) / config.gravity)
    const rising = Math.min(config.climbCut, (Math.max(0, climb) * config.climbCutGain) / config.gravity)
    target = Math.max(
      hold * Math.sqrt(1 - rising + sinking),
      climb < -limit ? hoverCollective(s, agl, drop, -limit, config) : 0,
    )
  }

  const downCap = direct ? lerp(config.hoverRotorMax, config.descentRotorMax, -collectiveIn) : config.descentRotorMax
  // Leaning, the rotor may work as hard as with power up: that is what holds her level at full tilt.
  const cap = down ? downCap : tilting ? Math.max(config.hoverRotorMax, climbCap(s, config)) : config.hoverRotorMax
  // Held long enough, power down stops the rotor, and not even the flare brings it back.
  const least = direct && down && !isFullPowerDown(collectiveIn, config, true) ? config.directRotorLeast : 0
  const aim = cut ? 0 : Math.max(least, Math.min(target, cap))
  let rate = lerp(config.hoverCollectiveRate, config.descentQuickRate, quick)
  if (cut || (down && climb > 0)) rate = Math.max(rate, config.descentCutRate)
  else if (climb > 0) rate = config.climbCutRate
  // Releasing power down brings the rotor back gently until the flare builds.
  if (aim > s.collective && climb < -config.assistedDescent) {
    const near = flare * flareStrength(drop, config)
    rate = down ? Math.max(rate, config.catchRate) : lerp(config.descentReleaseRate, config.catchRate, near)
  }
  return clamp(s.collective + clamp(aim - s.collective, -rate * dt, rate * dt), 0, cap)
}

/**
 * Power up, assisted. The rotor stops at climbRotorMax; the last of the thrust, and a quicker
 * rise, come in only as she falls against it. Flown direct, a trigger part of the way stops it
 * part of the way up from hoverRotorMax. Leaning, it never gets less than leaning alone would.
 */
function raiseCollective(s: FlightState, collectiveIn: number, tilting: boolean, agl: number, dt: number, config: FlightConfig, direct = false) {
  const rate = lerp(config.collectiveRate, config.catchRate, catching(s, config))
  const full = climbCap(s, config)
  const most = direct ? lerp(Math.min(config.hoverRotorMax, full), full, collectiveIn) : full
  // Leaned as far as she goes with lift still to spare (the Boost motors): the rotor gives what holds her level.
  const lean = Math.acos(clamp(Math.cos(s.pitch) * Math.cos(s.roll), -1, 1))
  const over = tilting ? clamp((lean - config.dashTilt) / dashTrimBand + 1, 0, 1) : 0
  // A trigger pressed a little never gives her less than leaning with no power would.
  const hold = tilting ? Math.min(full, tiltHoverCollective(s, agl, config.tiltLiftAssist, config), s.collective + config.hoverCollectiveRate * dt) : 0
  s.collective = Math.max(hold, clamp(s.collective + collectiveIn * rate * dt, 0, most))
  if (over > 0) {
    const rising = Math.min(config.climbCut, (Math.max(0, s.velocity.y) * config.climbCutGain) / config.gravity)
    s.collective = lerp(s.collective, Math.min(s.collective, tiltHoverCollective(s, agl, 1, config) * Math.sqrt(1 - rising)), over)
  }
  s.assistedClimb = s.velocity.y
}

/** The rotor eases off over the last of the lean before dashTilt, radians. */
const dashTrimBand = 0.06

/** 0 to 1 as she falls faster, from catchSinkFrom to catchSinkFull. */
function catching(s: FlightState, config: FlightConfig): number {
  const span = Math.max(config.catchSinkFull - config.catchSinkFrom, 1e-3)
  return clamp((-s.velocity.y - config.catchSinkFrom) / span, 0, 1)
}

/** The most the rotor turns with power up: climbRotorMax, opening to all of it as she falls. */
function climbCap(s: FlightState, config: FlightConfig): number {
  return lerp(config.climbRotorMax, 1, catching(s, config))
}

function hoverCollective(
  state: FlightState,
  agl: number,
  drop: number,
  climb: number,
  config: FlightConfig,
  band = config.assistedVerticalBand,
  mostCut = 1,
  down = false,
): number {
  // Level-flight thrust for the climb target. Tilt is left out on purpose:
  // pitching spends lift sideways, and power stays put until the player adds it.
  // A descent is not trimmed for ground effect: it slows her, as it should.
  const cushion = down ? 1 : groundEffectFactor(agl, config)
  const ge = cushion * descentLiftFactor(state.velocity.y, drop, config)
  const error = clamp(state.velocity.y - climb, -band, band)
  // Sinking past the target is answered harder: that is the flare keeping its landing speed.
  // So is a climb left over from power up.
  const gain = error < 0 && climb < 0 ? config.flareGain : state.velocity.y > 0 ? (down ? config.descentCutGain : config.climbCutGain) : config.hoverVerticalGain
  const neededAccel = Math.max(config.gravity * (1 - mostCut), config.gravity - error * gain)
  const rotor2 = neededAccel / (config.thrustToWeight * config.gravity * ge)
  if (rotor2 <= 0) return 0
  return clamp(Math.sqrt(rotor2), 0, 1)
}

/**
 * Collective while tilted in assisted flight: level-hover thrust raised to make
 * up `assist` of the lift the tilt spends sideways. The callers answer any climb or sink.
 */
function tiltHoverCollective(state: FlightState, agl: number, assist: number, config: FlightConfig): number {
  const up = Math.max(0.5, bodyAxes(state.pitch, state.roll, state.yaw).up.y)
  const ge = groundEffectFactor(agl, config)
  const rotor2 = 1 / (config.thrustToWeight * ge * (1 - assist * (1 - up)))
  return clamp(Math.sqrt(rotor2), 0, 1)
}

/** Height of her centre of mass over the feet, m (physics.ts uses the same). The solver's velocity is measured there. */
const massHeight = 0.2

/**
 * Leg shock absorbers and wide feet while a foot is down. They hold the rebound and the
 * feet's slide over the ground, and hold back a tip that carries her further from flat.
 * Rolling down onto the other feet is left free: damping that too made a tilted landing
 * hang on one foot. The slide is measured at the feet, so the sideways swing of her body
 * as she pivots flat does not count as one.
 */
function dampTouchdown(s: FlightState, dt: number, rate: number, steady: number, terrain: TerrainSampler) {
  if (rate <= 0 && steady <= 0) return
  const keep = Math.exp(-rate * dt)
  if (s.velocity.y > 0) s.velocity.y *= keep
  const up = bodyAxes(s.pitch, s.roll, s.yaw).up
  const swing = cross(s.spin, { x: -up.x * massHeight, y: -up.y * massHeight, z: -up.z * massHeight })
  s.velocity.x -= (s.velocity.x + swing.x) * (1 - keep)
  s.velocity.z -= (s.velocity.z + swing.z) * (1 - keep)

  const normal = terrain.normal(s.position.x, s.position.z)
  const level = cross(up, normal)
  const size = length(level)
  // Turning about `level` brings her flat; what is left of the spin is tipping or twisting.
  const settling = size > 1e-4 ? Math.max(0, dot(s.spin, level) / size) : 0
  const free = size > 1e-4 ? settling / size : 0
  const hold = Math.exp(-Math.min(Math.max(rate, steady), legTuning.tipDampingMax) * dt)
  s.spin.x = level.x * free + (s.spin.x - level.x * free) * hold
  s.spin.y = level.y * free + (s.spin.y - level.y * free) * hold
  s.spin.z = level.z * free + (s.spin.z - level.z * free) * hold
}

function slewClimb(current: number, target: number, dt: number, config: FlightConfig, descentSlew = config.assistedDescentSlew): number {
  const easingOff = Math.abs(target) < Math.abs(current)
  const rate = easingOff ? config.assistedRecoverSlew : descentSlew
  const step = rate * dt
  return current + clamp(target - current, -step, step)
}

function applyAttitude(
  state: FlightState,
  pitchCmd: number,
  rollCmd: number,
  yawCmd: number,
  dt: number,
  config: FlightConfig,
  /** Furthest she leans at speed, radians. */
  furthest: number,
) {
  const pitching = Math.abs(pitchCmd) >= 0.05
  const rolling = Math.abs(rollCmd) >= 0.05
  state.pitchCommand = pitching
    ? rampCommand(state.pitchCommand, shapedStick(pitchCmd, config.attitudeExpo), dt, config)
    : 0
  state.rollCommand = rolling
    ? rampCommand(state.rollCommand, shapedStick(rollCmd, config.attitudeExpo), dt, config)
    : 0
  // Positive euler roll raises the right wing. The stick's positive direction is right wing down.
  // How far the stick leans her goes by her speed that way; the hard clamp stays at the furthest.
  const most = tiltLimits(state, config, furthest)
  const aimed = limitTilt(state.pitchCommand * most.pitch, -state.rollCommand * most.roll, Math.max(most.pitch, most.roll))
  const pitchGains = attitudeGains(pitchCmd, config)
  const rollGains = attitudeGains(rollCmd, config)
  state.pitchRate +=
    ((aimed.pitch - state.pitch) * pitchGains.stiffness - state.pitchRate * pitchGains.damping) * dt
  state.rollRate +=
    ((aimed.roll - state.roll) * rollGains.stiffness - state.rollRate * rollGains.damping) * dt
  if (!pitching) state.pitchRate = bleedFlick(state.pitch, state.pitchRate, dt, config)
  if (!rolling) state.rollRate = bleedFlick(state.roll, state.rollRate, dt, config)
  const cap = config.maxAttitudeRate
  state.pitchRate = clamp(state.pitchRate, -cap, cap)
  state.rollRate = clamp(state.rollRate, -cap, cap)
  const nextPitch = state.pitch + state.pitchRate * dt
  const nextRoll = state.roll + state.rollRate * dt
  // Power let go in a dash: the spring brings her back to the usual lean, not the clamp in one step.
  const limited = limitTilt(nextPitch, nextRoll, Math.max(furthest, Math.acos(clamp(Math.cos(state.pitch) * Math.cos(state.roll), -1, 1))))
  if (limited.limited) {
    if (state.pitchRate * nextPitch > 0) state.pitchRate = 0
    if (state.rollRate * nextRoll > 0) state.rollRate = 0
  }
  state.pitch = limited.pitch
  state.roll = limited.roll
  applyYaw(state, yawCmd, dt, config, true)
}

/**
 * Power up, assisted: the furthest she leans at speed. Leaning spends lift, so with more than maxTilt uses
 * up she leans on until the rest carries her weight and no more, and a climb she is still in dies away.
 */
function dashLimit(state: FlightState, agl: number, drop: number, config: FlightConfig): number {
  const weight = config.mass * config.gravity
  const lift = thrustNewtons(state.rotorSpeed, agl, config) * descentLiftFactor(state.velocity.y, drop, config)
  const wanted = Math.max(0.3, 1 - (Math.max(0, state.velocity.y) * config.dashClimbGain) / config.gravity) * weight
  return clamp(lift > wanted ? Math.acos(wanted / lift) : 0, config.maxTilt, Math.max(config.maxTilt, config.dashTilt))
}

/**
 * Assisted flight: how far full stick leans her. Pitch goes by her speed
 * along her nose and roll by her speed sideways, so flying fast forward does not open up roll.
 */
function tiltLimits(state: FlightState, config: FlightConfig, furthest = config.maxTilt): { pitch: number; roll: number } {
  const { x, z } = state.velocity
  const sin = Math.sin(state.yaw)
  const cos = Math.cos(state.yaw)
  const limit = (speed: number) => lerp(config.maxTilt * config.hoverTiltShare, furthest, clamp(Math.abs(speed) / config.fullTiltSpeed, 0, 1))
  return { pitch: limit(x * sin + z * cos), roll: limit(x * cos - z * sin) }
}

function shapedStick(cmd: number, expo: number): number {
  const magnitude = Math.abs(cmd)
  if (magnitude <= 0.00001) return 0
  return Math.sign(cmd) * magnitude ** expo
}

function rampCommand(current: number, cmd: number, dt: number, config: FlightConfig): number {
  const gap = cmd - current
  if (Math.abs(gap) < 1e-5) return cmd
  const span = Math.max(Math.abs(cmd), 0.35)
  const progress = clamp(Math.abs(current) / span, 0, 1)
  const ease = progress * progress
  const rate = config.attitudeCommandRate + (config.attitudeCommandFull - config.attitudeCommandRate) * ease
  return current + clamp(gap, -rate * dt, rate * dt)
}

/** Keep the rotor disc inside the tilt where full thrust is vertically neutral. */
function limitTilt(
  pitch: number,
  roll: number,
  maxTilt: number,
): { pitch: number; roll: number; limited: boolean } {
  const minUp = Math.cos(maxTilt)
  if (Math.cos(pitch) * Math.cos(roll) >= minUp) return { pitch, roll, limited: false }
  let lo = 0
  let hi = 1
  for (let step = 0; step < 14; step += 1) {
    const mid = (lo + hi) / 2
    if (Math.cos(pitch * mid) * Math.cos(roll * mid) >= minUp) lo = mid
    else hi = mid
  }
  return { pitch: pitch * lo, roll: roll * lo, limited: true }
}

function bleedFlick(angle: number, rate: number, dt: number, config: FlightConfig): number {
  // Only while the nose is still moving away from level. A return from a held
  // attitude is left alone until it swings past flat.
  if (rate === 0 || Math.sign(angle) !== Math.sign(rate)) return rate
  const nearLevel = 1 - clamp(Math.abs(angle) / Math.max(config.attitudeFlickTilt, 1e-3), 0, 1)
  const bleed = config.attitudeFlickDamping * nearLevel * nearLevel
  if (bleed <= 0) return rate
  return rate * Math.exp(-dt * bleed)
}

function attitudeGains(cmd: number, config: FlightConfig): { stiffness: number; damping: number } {
  if (Math.abs(cmd) < 0.05) {
    return { stiffness: config.attitudeReturnStiffness, damping: config.attitudeReturnDamping }
  }
  return { stiffness: config.attitudeStiffness, damping: config.attitudeDamping }
}

function applyManualAttitude(
  state: FlightState,
  pitchCmd: number,
  rollCmd: number,
  yawCmd: number,
  dt: number,
  config: FlightConfig,
) {
  const follow = 1 - Math.exp(-dt / Math.max(config.manualAttitudeTau, 1e-4))
  state.pitchRate += (pitchCmd * config.manualAttitudeRate - state.pitchRate) * follow
  state.rollRate += (-rollCmd * config.manualAttitudeRate - state.rollRate) * follow
  const cap = config.maxAttitudeRate
  state.pitchRate = clamp(state.pitchRate, -cap, cap)
  state.rollRate = clamp(state.rollRate, -cap, cap)
  state.pitch += state.pitchRate * dt
  state.roll += state.rollRate * dt
  applyYaw(state, yawCmd, dt, config, false)
}

function applyYaw(state: FlightState, yawCmd: number, dt: number, config: FlightConfig, limited: boolean) {
  // Positive euler yaw turns the nose left. Positive stick yaw turns it right.
  // Assisted yaw speed is capped. Manual yaw is not.
  const yawRateMax = limited ? config.maxYawRate : config.manualYawRate
  const target = -shapedStick(yawCmd, config.attitudeExpo) * yawRateMax
  const gap = target - state.yawRate
  const braking = Math.abs(target) < Math.abs(state.yawRate) - 1e-3
  if (braking) {
    const follow = 1 - Math.exp(-dt / Math.max(config.yawTau, 1e-4))
    state.yawRate += gap * follow
  } else {
    const progress = clamp(Math.abs(state.yawRate) / Math.max(config.yawAccelRamp, 1e-3), 0, 1)
    const accel = config.yawAccel + (config.yawAccelFull - config.yawAccel) * progress * progress
    state.yawRate += clamp(gap, -accel * dt, accel * dt)
  }
  state.yaw += state.yawRate * dt
}

function headingDegrees(yaw: number): number {
  const degrees = -yaw * (180 / Math.PI)
  return ((degrees % 360) + 360) % 360
}

function bleedHorizontal(state: FlightState, dt: number, config: FlightConfig) {
  const keep = Math.exp(-dt / Math.max(config.horizontalBleedTau, 1e-3))
  state.velocity.x *= keep
  state.velocity.z *= keep
}

function cloneFlightState(state: FlightState): FlightState {
  return {
    ...state,
    position: { ...state.position },
    velocity: { ...state.velocity },
    spin: { ...state.spin },
    orientation: { ...state.orientation },
    legLoad: { ...state.legLoad },
    damage: cloneDamage(state.damage),
    touchdown: { ...state.touchdown },
  }
}
