import { clamp } from './vec.ts'

/** Stick axes in player space. Positive pitch is nose up, positive roll and yaw are to the right. */
export type RawStick = {
  pitch: number
  roll: number
  yaw: number
  collective: number
}

export type GamepadButtons = {
  mode: boolean
  camera: boolean
  reset: boolean
  /** Photo, or the rover workshop when parked beside it. */
  interact: boolean
  /** Start or stop recording, in the onboard view. */
  record: boolean
  /** Held: pay the winch's line out. */
  winch: boolean
  /** Held: run the Boost motors. */
  boost: boolean
}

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

/**
 * Standard gamepad. Left stick is attitude, right stick X is yaw, triggers and
 * right stick Y are collective. Stick up is negative on both Y axes.
 */
export function stickFromGamepad(
  axes: ArrayLike<number>,
  buttons: ArrayLike<number>,
  deadzone: number,
): RawStick {
  const trigger = buttonValue(buttons, 7) - buttonValue(buttons, 6)
  const stickPower = -axis(axes, 3, deadzone)
  return {
    pitch: axis(axes, 1, deadzone),
    roll: axis(axes, 0, deadzone),
    yaw: axis(axes, 2, deadzone),
    collective: clamp(trigger + stickPower, -1, 1),
  }
}

export function gamepadButtons(buttons: ArrayLike<number>): GamepadButtons {
  const down = (index: number) => buttonValue(buttons, index) > 0.5
  return {
    mode: down(0),
    camera: down(3),
    reset: down(1) || down(9),
    interact: down(2),
    record: down(4),
    winch: down(5),
    boost: down(10),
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

