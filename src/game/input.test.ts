import { describe, expect, it } from 'vitest'
import {
  applyDeadzone,
  gamepadButtons,
  keyboardStick,
  lookFromGamepad,
  mapFromGamepad,
  mergeSticks,
  padButton,
  stickFromGamepad,
  zeroStick,
} from './input.ts'

describe('keyboard stick', () => {
  it('pitches the nose down on W and up on S', () => {
    expect(keyboardStick(new Set(['KeyW'])).pitch).toBe(-1)
    expect(keyboardStick(new Set(['KeyS'])).pitch).toBe(1)
  })

  it('rolls and yaws to the right on D and E', () => {
    expect(keyboardStick(new Set(['KeyD'])).roll).toBe(1)
    expect(keyboardStick(new Set(['KeyA'])).roll).toBe(-1)
    expect(keyboardStick(new Set(['KeyE'])).yaw).toBe(1)
    expect(keyboardStick(new Set(['KeyQ'])).yaw).toBe(-1)
  })

  it('raises collective on Space and lowers it on Left Shift; R is the Resources window', () => {
    expect(keyboardStick(new Set(['Space'])).collective).toBe(1)
    expect(keyboardStick(new Set(['KeyR'])).collective).toBe(0)
    expect(keyboardStick(new Set(['ShiftLeft'])).collective).toBe(-1)
    expect(keyboardStick(new Set(['KeyF'])).collective).toBe(0)
    expect(keyboardStick(new Set(['Space', 'ShiftLeft'])).collective).toBe(0)
  })
})

describe('gamepad stick', () => {
  const axes = (values: number[]) => values
  const buttons = (...pressed: number[]) => {
    const values = Array<number>(18).fill(0)
    for (const index of pressed) values[index] = 1
    return values
  }

  it('tilts on the left stick, yaws on the bumpers and turns the view on the right stick', () => {
    const stick = stickFromGamepad(axes([1, -1, 0.5, -1]), buttons(padButton.r1), 0)
    expect(stick).toEqual({ roll: 1, pitch: -1, yaw: 1, collective: 0 })
    expect(stickFromGamepad(axes([0, 0, 0, 0]), buttons(padButton.l1), 0).yaw).toBe(-1)
    expect(lookFromGamepad(axes([1, -1, 0.5, -1]), 0)).toEqual({ x: 0.25, y: -1 })
  })

  it('uses the right trigger to add power and the left trigger to cut it', () => {
    expect(stickFromGamepad(axes([0, 0, 0, 0]), buttons(padButton.r2), 0.2).collective).toBe(1)
    expect(stickFromGamepad(axes([0, 0, 0, 0]), buttons(padButton.l2), 0.2).collective).toBe(-1)
  })

  it('pans the map with the left stick and zooms it with the triggers', () => {
    expect(mapFromGamepad(axes([1, 0, 0, 0]), buttons(padButton.r2), 0)).toEqual({ x: 1, y: 0, zoom: 1 })
  })

  it('drops a resting stick inside the deadzone', () => {
    expect(applyDeadzone(0.1, 0.16)).toBe(0)
    expect(applyDeadzone(1, 0.16)).toBeCloseTo(1, 5)
    expect(stickFromGamepad(axes([0.1, -0.1, 0, 0]), buttons(), 0.16)).toEqual(zeroStick)
  })

  it('reads what each button does', () => {
    const idle = gamepadButtons([])
    expect(idle).toEqual({ camera: false, photo: false, interact: false, record: false, tag: false, winch: false, boost: false, zoom: 0 })
    const does = (button: keyof typeof padButton) => gamepadButtons(buttons(padButton[button]))
    expect(does('cross')).toEqual({ ...idle, photo: true })
    expect(does('square')).toEqual({ ...idle, interact: true })
    expect(does('triangle')).toEqual({ ...idle, camera: true })
    expect(does('circle')).toEqual({ ...idle, winch: true })
    expect(does('create')).toEqual({ ...idle, record: true })
    expect(does('l3')).toEqual({ ...idle, boost: true })
    expect(does('r3')).toEqual({ ...idle, tag: true })
    expect(does('up').zoom).toBe(1)
    expect(does('down').zoom).toBe(-1)
    // Options is the menu's (src/scene/pad.ts): it must not touch the flight.
    expect(does('options')).toEqual(idle)
  })
})

describe('mergeSticks', () => {
  it('clamps the sum of keyboard and gamepad', () => {
    const merged = mergeSticks(
      { pitch: 1, roll: 0, yaw: 0, collective: 1 },
      { pitch: 1, roll: -0.25, yaw: 0.5, collective: -0.25 },
    )
    expect(merged).toEqual({ pitch: 1, roll: -0.25, yaw: 0.5, collective: 0.75 })
  })
})
