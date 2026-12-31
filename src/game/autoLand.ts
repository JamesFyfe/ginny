/**
 * The automatic landing on Percy's deck pad (autoLandTuning): when it is offered, when it
 * ends, and the controls it holds. It flies the ordinary assisted flight, as a gamepad
 * would: up over anything in the way, across to the middle of the pad, a wait for the
 * pad to open, straight down, rotors off. Plain data in and out.
 */

import { autoLandTuning as tuning } from '../config/autoLand.ts'
import { directDescentStick, directLeanStick, type FlightConfig, type FlightInput, type FlightState } from './flight.ts'
import type { RawStick } from './input.ts'
import { clamp, type Vec3 } from './vec.ts'

export type AutoLand = {
  /** The button is up. */
  offered: boolean
  /** It is flying her. */
  active: boolean
  /** The controls have been let go since it took over: moving them now takes her back. */
  released: boolean
  /** Over the middle and on the way down. */
  descending: boolean
}

export const noAutoLand: AutoLand = { offered: false, active: false, released: false, descending: false }

export type AutoLandContext = {
  state: FlightState
  /** The middle of the pad's top. */
  pad: Vec3
  /** She may use it now: the pad is in use, she has charge, no storm blows, the player has the controls. */
  allowed: boolean
  /** She has been away from the pad and turned back to it (padReturning in padDeploy.ts), so a takeoff does not bring it up. */
  returning: boolean
  /** Too close to the ground to offer: F may be taking a sample. */
  low: boolean
  /** The button or its key was pressed. */
  pressed: boolean
  /** What the player holds, Boost included. */
  stick: RawStick
  boost: boolean
}

export function stepAutoLand(auto: AutoLand, { state, pad, allowed, returning, low, pressed, stick, boost }: AutoLandContext): AutoLand {
  const across = Math.hypot(state.position.x - pad.x, state.position.z - pad.z)
  const distance = Math.hypot(across, state.position.y - pad.y)
  if (!allowed || state.crashed) return noAutoLand
  if (auto.active) {
    // Down: it holds on until the rotors have stopped.
    const parked = !state.airborne && state.rotorSpeed <= 0
    const held = boost || [stick.pitch, stick.roll, stick.yaw, stick.collective].some((value) => Math.abs(value) > tuning.takeOver)
    if (parked || pressed || (auto.released && held)) return noAutoLand
    const speed = Math.hypot(state.velocity.x, state.velocity.z)
    const descending = auto.descending ? across < tuning.offCentre : across < tuning.centred && speed < tuning.settledSpeed
    return { ...auto, released: auto.released || !held, descending }
  }
  const offered =
    state.airborne && returning && !low &&
    distance <= (auto.offered ? tuning.withdrawRadius : tuning.offerRadius) &&
    Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z) <= tuning.offerSpeed &&
    (state.position.y > pad.y || across > tuning.besideRadius)
  // Pressed only counts for a button that was up.
  return { ...noAutoLand, offered, active: offered && auto.offered && pressed }
}

/** The height of whatever is below a point, or null with nothing there (the point is inside a hill). */
export type SurfaceBelow = (from: Vec3) => number | null

/** How high her feet must be to cross to the pad, `slung` metres of line and load below them. */
export function crossingHeight(at: Vec3, pad: Vec3, below: SurfaceBelow, slung = 0): number {
  let height = pad.y + tuning.crossHeight + slung
  const dx = pad.x - at.x
  const dz = pad.z - at.z
  const across = Math.hypot(dx, dz)
  const y = Math.max(at.y, height) + tuning.pathLookUp
  for (let along = 0; along < across; along += tuning.pathStep) {
    for (const side of [-tuning.pathSide, 0, tuning.pathSide]) {
      const from = { x: at.x + (dx * along - dz * side) / across, y, z: at.z + (dz * along + dx * side) / across }
      height = Math.max(height, (below(from) ?? y) + tuning.pathClearance + slung)
    }
  }
  return height
}

/** The controls for this step. `crossing` is crossingHeight; `open`: the pad is out and she can land on it. */
export function autoLandInput(
  auto: AutoLand,
  { state, pad, crossing, open, config }: { state: FlightState; pad: Vec3; crossing: number; open: boolean; config: FlightConfig },
): FlightInput {
  const input: FlightInput = { pitch: 0, roll: 0, yaw: 0, collective: 0, controlMode: 'assisted', direct: true }
  if (!state.airborne) return { ...input, collective: -1 }
  const { position, velocity } = state

  const landing = auto.descending && open
  // Coming in from above she sinks as she nears the pad, rather than going down first and across low.
  const glide = Math.max(0, Math.hypot(pad.x - position.x, pad.z - position.z) - tuning.glideFrom) * tuning.glide
  const target = landing ? pad.y : Math.max(crossing, Math.min(position.y, crossing + glide))
  const gap = target - position.y
  // The rotor answers late: she is judged by where she will be by then, so she never sinks past the height
  // she is after and climbs back, or the other way about. A little low is near enough to cross at.
  const ahead = gap - velocity.y * tuning.heightLead
  const climb = landing
    ? -clamp(-gap * tuning.heightGain, tuning.touchSpeed, tuning.descentSpeed)
    : gap > 0
      ? (gap > tuning.crossSlack ? clamp(ahead * tuning.heightGain, 0, tuning.climbSpeed) : 0)
      : clamp(ahead * tuning.heightGain, -tuning.descentSpeed, 0)
  input.collective = climb < -0.02 ? directDescentStick(-climb, position.y - pad.y, velocity.y, config) : clamp(climb - velocity.y, 0, 1)
  // On a foot: let her settle, and power down cuts the rotor.
  if (state.touching) return input

  const dx = pad.x - position.x
  const dz = pad.z - position.z
  const across = Math.hypot(dx, dz)
  // Too low to cross yet: she stops where she is and climbs.
  const clear = landing || gap < tuning.crossSlack
  const speed = clear ? Math.min(across * tuning.approachGain, Math.sqrt(2 * tuning.approachBrake * across), tuning.approachSpeed) : 0
  const share = across > 1e-6 ? speed / across : 0
  // The wind's push is leaned against.
  const ax = (dx * share - velocity.x) * tuning.speedGain - config.windAccelX
  const az = (dz * share - velocity.z) * tuning.speedGain - config.windAccelZ
  const push = Math.hypot(ax, az)
  const lean = push > 1e-6 ? Math.min(Math.atan(push / config.gravity), tuning.maxLean) / push : 0
  const sin = Math.sin(state.yaw)
  const cos = Math.cos(state.yaw)
  // Her nose is -z at no yaw, and pitch is nose up.
  const sticks = directLeanStick(state, (ax * sin + az * cos) * lean, (ax * cos - az * sin) * lean, config)
  return { ...input, ...sticks }
}
