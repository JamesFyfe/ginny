/**
 * The load on Ginny's winch: a weight on a line that only pulls. Pure and fixed-step like
 * the flight, so it swings the same at any frame rate. The scene steps it after the flight
 * and hands its pull back to the next flight step (withLoad).
 *
 * The weight is a point, the bottom of the load. `length` is measured to it from the drum.
 */
import { winchTuning, type WinchTuning } from '../config/winch.ts'
import type { FlightConfig, FlightState } from './flight.ts'
import { flightFixedDt, hoverRotorCap, levelTiltLimit } from './flight.ts'
import { clamp, type Vec3 } from './vec.ts'

export type LoadGround = {
  /** Height of the ground under the load, m. */
  floor: number
  /** Which way the ground faces there. Level when left out. */
  normal?: Vec3
  /** Inside a skylight and against its rim: which way is off it, and how far. */
  wall?: { x: number; z: number; depth: number } | null
}

export type LoadWorld = {
  ground: (x: number, y: number, z: number) => LoadGround
  /** Wind at the load, m/s, and its shove (gusts, rising air), m/s². */
  wind?: { x: number; z: number }
  push?: Vec3
}

export type WinchLoad = {
  /** Line out, drum to the bottom of the load, m. */
  length: number
  /** How fast it is paying out (+) or winding in (−), m/s. */
  rate: number
  position: Vec3
  velocity: Vec3
  /** The drum, as of the last step. */
  anchor: Vec3
  /** On the ground and carrying some of its own weight. */
  resting: boolean
  /** Against a skylight's wall. */
  wall: boolean
  /** The line's pull on Ginny, as an acceleration of the load, m/s², eased. */
  pull: Vec3
  /** The hardest it hit something since the scene last asked, m/s. */
  knock: number
  carry: number
}

/** The drum's place in the world. */
export function winchAnchor(state: Pick<FlightState, 'position'>, up: Vec3, tuning: WinchTuning = winchTuning): Vec3 {
  const h = tuning.anchorHeight
  return { x: state.position.x + up.x * h, y: state.position.y + up.y * h, z: state.position.z + up.z * h }
}

/** A load wound in and hanging still. */
export function stowedLoad(anchor: Vec3, tuning: WinchTuning = winchTuning): WinchLoad {
  return {
    length: tuning.stowed,
    rate: 0,
    position: { x: anchor.x, y: anchor.y - tuning.stowed, z: anchor.z },
    velocity: { x: 0, y: 0, z: 0 },
    anchor: { ...anchor },
    resting: false,
    wall: false,
    pull: { x: 0, y: 0, z: 0 },
    knock: 0,
    carry: 0,
  }
}

/** How stiffly the load is brought back under Ginny at this length: the swing rate, rad/s, and damping ratio. */
export function swingAt(length: number, gravity: number, tuning: WinchTuning = winchTuning): { rate: number; damping: number } {
  const snug = clamp((tuning.freeLength - length) / (tuning.freeLength - tuning.stowed), 0, 1) ** 2
  const free = Math.max(tuning.swing, Math.sqrt(gravity / Math.max(length, 0.1)))
  return { rate: free + (tuning.snugSwing - free) * snug, damping: tuning.damping + (tuning.snugDamping - tuning.damping) * snug }
}

/**
 * Moves the load on by `dt` while the drum goes from where it was to `anchor`.
 * The step count matches advanceFlight's, so a slow frame drops the same time in both.
 */
export function advanceLoad(
  load: WinchLoad,
  anchor: Vec3,
  lower: boolean,
  dt: number,
  gravity: number,
  world: LoadWorld,
  tuning: WinchTuning = winchTuning,
): WinchLoad {
  let carry = load.carry + clamp(Number.isFinite(dt) ? dt : 0, 0, flightFixedDt * maxSteps)
  const steps = Math.min(maxSteps, Math.floor(carry / flightFixedDt + 1e-9))
  carry = clamp(carry - steps * flightFixedDt, 0, flightFixedDt * 0.999)
  if (steps === 0) return { ...load, carry }
  const from = load.anchor
  const moved = Math.hypot(anchor.x - from.x, anchor.y - from.y, anchor.z - from.z)
  // Put somewhere else (a rewind, a jump on the map): the load goes with her instead of whipping after.
  if (!(moved < jump)) return { ...stowedLoad(anchor, tuning), carry }
  const next: WinchLoad = { ...load, position: { ...load.position }, velocity: { ...load.velocity }, pull: { ...load.pull }, anchor: { ...from }, carry }
  const span = steps * flightFixedDt
  const drum = { x: (anchor.x - from.x) / span, y: (anchor.y - from.y) / span, z: (anchor.z - from.z) / span }
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    next.anchor = { x: from.x + (anchor.x - from.x) * t, y: from.y + (anchor.y - from.y) * t, z: from.z + (anchor.z - from.z) * t }
    stepLoad(next, drum, lower, gravity, world, tuning)
  }
  return next
}

const maxSteps = 8
/** Further than this in one frame is not flying, m. */
const jump = 6

/** One fixed step, in place. `drum` is how fast the drum itself is moving. */
function stepLoad(load: WinchLoad, drum: Vec3, lower: boolean, gravity: number, world: LoadWorld, tuning: WinchTuning) {
  const dt = flightFixedDt
  const { position: p, velocity: v, anchor: a } = load
  const under = world.ground(p.x, p.y, p.z)
  turnDrum(load, under.floor, lower, tuning)

  // Gravity, the swing damped toward hanging still under her, and the air.
  const { rate, damping } = swingAt(load.length, gravity, tuning)
  const share = load.resting ? 0 : 1
  const spring = Math.max(0, rate * rate - gravity / Math.max(load.length, 0.1)) * share
  const damp = Math.exp(-2 * damping * rate * share * dt)
  v.x = drum.x + (v.x - spring * (p.x - a.x) * dt - drum.x) * damp
  v.z = drum.z + (v.z - spring * (p.z - a.z) * dt - drum.z) * damp
  v.y -= gravity * dt
  if (!load.resting) {
    const air = tuning.airDrag * dt
    v.x += ((world.wind?.x ?? 0) - v.x) * air + (world.push?.x ?? 0) * dt
    v.z += ((world.wind?.z ?? 0) - v.z) * air + (world.push?.z ?? 0) * dt
    v.y += -v.y * air + (world.push?.y ?? 0) * dt
  }
  p.x += v.x * dt
  p.y += v.y * dt
  p.z += v.z * dt

  const pulled = holdLine(load, drum, dt)
  touchGround(load, world, tuning, dt, pulled)
  limitSpeed(v, drum, tuning.maxSpeed)
  if (!Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z)) Object.assign(load, stowedLoad(a, tuning))

  // What the line pulls with, along itself, eased so a snatch does not kick her.
  const strength = Math.min(pulled, gravity * tuning.maxPull)
  const dx = p.x - a.x
  const dy = p.y - a.y
  const dz = p.z - a.z
  const d = Math.hypot(dx, dy, dz) || 1
  const ease = 1 - Math.exp(-dt / tuning.pullEase)
  load.pull.x += ((dx / d) * strength - load.pull.x) * ease
  load.pull.y += ((dy / d) * strength - load.pull.y) * ease
  load.pull.z += ((dz / d) * strength - load.pull.z) * ease
}

/** Pays out while the key is held, and winds in when it is let go. */
function turnDrum(load: WinchLoad, floor: number, lower: boolean, tuning: WinchTuning) {
  const dt = flightFixedDt
  const { position: p, anchor: a } = load
  const height = p.y - floor
  const loose = load.length - Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z)
  const near = clamp(height / tuning.slowBelow, 0, 1)
  const out = tuning.slowPayOut + (tuning.payOut - tuning.slowPayOut) * near
  let want = lower ? out : -tuning.windIn
  if (lower && loose >= tuning.slack) want = 0
  if (load.length >= tuning.maxLength && want > 0) want = 0
  if (load.length <= tuning.stowed && want < 0) want = 0
  load.rate += clamp(want - load.rate, -tuning.spool * dt, tuning.spool * dt)
  const length = clamp(load.length + load.rate * dt, tuning.stowed, tuning.maxLength)
  if (length !== load.length + load.rate * dt) load.rate = 0
  load.length = length
}

/** Keeps the load on its line. Returns how hard the line had to pull, m/s². */
function holdLine(load: WinchLoad, drum: Vec3, dt: number): number {
  const { position: p, velocity: v, anchor: a } = load
  const dx = p.x - a.x
  const dy = p.y - a.y
  const dz = p.z - a.z
  const d = Math.hypot(dx, dy, dz)
  if (d <= load.length || d < 1e-6) return 0
  const n = { x: dx / d, y: dy / d, z: dz / d }
  p.x = a.x + n.x * load.length
  p.y = a.y + n.y * load.length
  p.z = a.z + n.z * load.length
  const away = (v.x - drum.x) * n.x + (v.y - drum.y) * n.y + (v.z - drum.z) * n.z - load.rate
  if (away <= 0) return 0
  v.x -= n.x * away
  v.y -= n.y * away
  v.z -= n.z * away
  return away / dt
}

/** The ground and a skylight's rim: a knock bounces the load, and it never comes off the hook. */
function touchGround(load: WinchLoad, world: LoadWorld, tuning: WinchTuning, dt: number, pulled: number) {
  const { position: p, velocity: v } = load
  let { floor, normal, wall } = world.ground(p.x, p.y, p.z)
  load.wall = false
  if (wall) {
    load.wall = true
    p.x += wall.x * wall.depth
    p.z += wall.z * wall.depth
    bounceOff(load, { x: wall.x, y: 0, z: wall.z }, tuning)
    ;({ floor, normal } = world.ground(p.x, p.y, p.z))
  }
  const depth = floor - p.y
  if (depth < 0) {
    // A hair above it still counts, so a load at rest does not flicker.
    load.resting = load.resting && depth > -0.01
    return
  }
  const n = normal ?? { x: 0, y: 1, z: 0 }
  // Up a gentle slope it is set on top; out of a cliff it is pushed the short way.
  if (n.y < 0.75 && depth < 3) {
    p.x += n.x * depth * n.y
    p.y += n.y * depth * n.y
    p.z += n.z * depth * n.y
  } else p.y = floor
  bounceOff(load, n, tuning)
  const drag = Math.exp(-tuning.groundFriction * dt)
  v.x *= drag
  v.z *= drag
  load.resting = n.y >= 0.75
  if (load.resting && pulled === 0 && Math.hypot(v.x, v.y, v.z) < tuning.stick) v.x = v.y = v.z = 0
}

function bounceOff(load: WinchLoad, n: Vec3, tuning: WinchTuning) {
  const v = load.velocity
  const into = -(v.x * n.x + v.y * n.y + v.z * n.z)
  if (into <= 0) return
  load.knock = Math.max(load.knock, into)
  const back = into * (into > tuning.quietKnock ? 1 + tuning.bounce : 1)
  v.x += n.x * back
  v.y += n.y * back
  v.z += n.z * back
}

function limitSpeed(v: Vec3, drum: Vec3, max: number) {
  const speed = Math.hypot(v.x - drum.x, v.y - drum.y, v.z - drum.z)
  if (speed <= max) return
  const k = max / speed
  v.x = drum.x + (v.x - drum.x) * k
  v.y = drum.y + (v.y - drum.y) * k
  v.z = drum.z + (v.z - drum.z) * k
}

/** How fast the load moves over the ground, m/s. */
export function loadSpeed(load: Pick<WinchLoad, 'velocity'>): number {
  const v = load.velocity
  return Math.hypot(v.x, v.y, v.z)
}

/** The swing's energy per kilogram, seen from a drum standing still, J/kg. For the tests: it may only fall. */
export function loadEnergy(load: WinchLoad, gravity: number, tuning: WinchTuning = winchTuning): number {
  const { position: p, velocity: v, anchor: a } = load
  const spring = Math.max(0, swingAt(load.length, gravity, tuning).rate ** 2 - gravity / load.length)
  const off = (p.x - a.x) ** 2 + (p.z - a.z) ** 2
  return (v.x ** 2 + v.y ** 2 + v.z ** 2) / 2 + gravity * (p.y - a.y + load.length) + (spring * off) / 2
}

/**
 * Ginny with the load on the line. What it carries of the weight counts as her own mass,
 * as an upgrade's does: less thrust to spare and more power to hover. The line's sideways
 * pull is a small shove, like wind. Nothing changes while the load stands on the ground.
 */
export function withLoad(flight: FlightConfig, load: WinchLoad | null, mass: number, tuning: WinchTuning = winchTuning): FlightConfig {
  if (!load || mass <= 0) return flight
  const share = clamp(-load.pull.y / flight.gravity, 0, tuning.maxPull)
  const extra = mass * share
  const ratio = (flight.mass + extra) / flight.mass
  const thrustToWeight = Math.max(flight.thrustToWeight / ratio, Math.min(flight.thrustToWeight, tuning.minThrustToWeight))
  const sideways = (mass / flight.mass) * tuning.tug
  return {
    ...flight,
    mass: flight.mass + extra,
    thrustToWeight,
    hoverRotorMax: hoverRotorCap(flight.hoverRotorMax, thrustToWeight),
    hoverPowerWatts: flight.hoverPowerWatts * ratio ** 1.5,
    maxTilt: Math.min(flight.maxTilt, levelTiltLimit({ thrustToWeight, climbRotorMax: flight.climbRotorMax })),
    windAccelX: flight.windAccelX + load.pull.x * sideways,
    windAccelZ: flight.windAccelZ + load.pull.z * sideways,
  }
}
