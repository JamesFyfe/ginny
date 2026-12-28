import { clamp } from './vec.ts'

/** Stick axes in player space. Positive pitch is nose up, positive roll and yaw are to the right. */
export type RawStick = {
  pitch: number
  roll: number
  yaw: number
  collective: number
}

/** The buttons that fly, by what they do. Everything else on the pad is a press (src/scene/pad.ts). */
export type GamepadButtons = {
  camera: boolean
  /** A photo or an instrument reading. */
  photo: boolean
  /** The rover workshop when parked on its pad, else a sample. */
  interact: boolean
  /** Start or stop recording, in the onboard view. */
  record: boolean
  /** Set or remove a waypoint, in the onboard view. */
  tag: boolean
  /** Held: pay the winch's line out. */
  winch: boolean
  /** Held: run the Boost motors. */
  boost: boolean
  /** Held: zoom the onboard camera in (+1) or out (-1). */
  zoom: number
}

/** Button numbers of the standard gamepad, by their PlayStation names. */
export const padButton = {
  cross: 0,
  circle: 1,
  square: 2,
  triangle: 3,
  l1: 4,
  r1: 5,
  l2: 6,
  r2: 7,
  create: 8,
  options: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  /** Only PlayStation controllers have one. */
  touchpad: 17,
} as const

export const zeroStick: RawStick = {
  pitch: 0,
  roll: 0,
  yaw: 0,
  collective: 0,
}

export function applyDeadzone(value: number, deadzone: number): number {
  const magnitude = Math.abs(value)
  if (magnitude < deadzone || deadzone >= 1) return 0
  return Math.sign(value) * ((magnitude - deadzone) / (1 - deadzone))
}

export function keyboardStick(held: ReadonlySet<string>): RawStick {
  const down = (code: string) => held.has(code)
  const pitch = (down('KeyS') ? 1 : 0) - (down('KeyW') ? 1 : 0)
  const roll = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0)
  const yaw = (down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0)
  const raise = down('Space')
  const lower = down('ShiftLeft')
  return {
    pitch,
    roll,
    yaw,
    collective: (raise ? 1 : 0) - (lower ? 1 : 0),
  }
}

function axis(values: ArrayLike<number>, index: number, deadzone: number): number {
  if (values.length <= index) return 0
  const value = values[index]
  if (value === undefined || Number.isNaN(value)) return 0
  return applyDeadzone(value, deadzone)
}

function buttonValue(values: ArrayLike<number>, index: number): number {
  if (values.length <= index) return 0
  const value = values[index]
  if (value === undefined || Number.isNaN(value)) return 0
  return value
}

/** Triggers rest at zero but can sit a hair above it. */
const triggerDeadzone = 0.04

/**
 * Standard gamepad. Left stick is attitude, the bumpers are yaw and the triggers are
 * collective, which leaves the right stick for the camera. Stick up is negative on Y axes.
 */
export function stickFromGamepad(
  axes: ArrayLike<number>,
  buttons: ArrayLike<number>,
  deadzone: number,
): RawStick {
  const trigger = (index: number) => applyDeadzone(buttonValue(buttons, index), triggerDeadzone)
  return {
    pitch: axis(axes, 1, deadzone),
    roll: axis(axes, 0, deadzone),
    yaw: clamp(buttonValue(buttons, padButton.r1) - buttonValue(buttons, padButton.l1), -1, 1),
    collective: clamp(trigger(padButton.r2) - trigger(padButton.l2), -1, 1),
  }
}

/** The right stick, for turning the view: -1..1 each way, finer near the middle. Positive is right and down. */
export function lookFromGamepad(axes: ArrayLike<number>, deadzone: number): { x: number; y: number } {
  const curve = (value: number) => value * Math.abs(value)
  return { x: curve(axis(axes, 2, deadzone)), y: curve(axis(axes, 3, deadzone)) }
}

/** On the map: the left stick pans, and the triggers zoom in (right) and out (left). */
export function mapFromGamepad(axes: ArrayLike<number>, buttons: ArrayLike<number>, deadzone: number): { x: number; y: number; zoom: number } {
  const { roll, pitch, collective } = stickFromGamepad(axes, buttons, deadzone)
  return { x: roll, y: pitch, zoom: collective }
}

export function gamepadButtons(buttons: ArrayLike<number>): GamepadButtons {
  const down = (index: number) => buttonValue(buttons, index) > 0.5
  return {
    camera: down(padButton.triangle),
    photo: down(padButton.cross),
    interact: down(padButton.square),
    record: down(padButton.create),
    tag: down(padButton.r3),
    winch: down(padButton.circle),
    boost: down(padButton.l3),
    zoom: (down(padButton.up) ? 1 : 0) - (down(padButton.down) ? 1 : 0),
  }
}

export function mergeSticks(keyboard: RawStick, gamepad: RawStick): RawStick {
  return {
    pitch: clamp(keyboard.pitch + gamepad.pitch, -1, 1),
    roll: clamp(keyboard.roll + gamepad.roll, -1, 1),
    yaw: clamp(keyboard.yaw + gamepad.yaw, -1, 1),
    collective: clamp(keyboard.collective + gamepad.collective, -1, 1),
  }
}

