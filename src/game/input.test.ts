import { describe, expect, it } from 'vitest'
import {
  applyDeadzone,
  gamepadButtons,
  keyboardStick,
  mergeSticks,
  releasesAutoHover,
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

  it('raises collective on R or Space and lowers it on F', () => {
    expect(keyboardStick(new Set(['KeyR'])).collective).toBe(1)
    expect(keyboardStick(new Set(['Space'])).collective).toBe(1)
    expect(keyboardStick(new Set(['KeyF'])).collective).toBe(-1)
    expect(keyboardStick(new Set(['KeyR', 'KeyF'])).collective).toBe(0)
  })
})

describe('gamepad stick', () => {
  const axes = (values: number[]) => values
  const buttons = (...pressed: number[]) => {
    const values = Array<number>(10).fill(0)
    for (const index of pressed) values[index] = 1
    return values
  }

  it('maps the left stick, right stick, and triggers', () => {
    const stick = stickFromGamepad(axes([1, -1, 0.5, -1]), buttons(), 0)
    expect(stick.roll).toBe(1)
    expect(stick.pitch).toBe(-1)
    expect(stick.yaw).toBe(0.5)
    expect(stick.collective).toBe(1)
  })

  it('uses the right trigger to add power and the left trigger to cut it', () => {
    expect(stickFromGamepad(axes([0, 0, 0, 0]), buttons(7), 0.2).collective).toBe(1)
    expect(stickFromGamepad(axes([0, 0, 0, 0]), buttons(6), 0.2).collective).toBe(-1)
  })

  it('drops a resting stick inside the deadzone', () => {
    expect(applyDeadzone(0.1, 0.16)).toBe(0)
    expect(applyDeadzone(1, 0.16)).toBeCloseTo(1, 5)
    expect(stickFromGamepad(axes([0.1, -0.1, 0, 0]), buttons(), 0.16)).toEqual(zeroStick)
  })

  it('reads hover, camera, and reset buttons', () => {
    expect(gamepadButtons(buttons(0))).toEqual({ hover: true, camera: false, reset: false })
    expect(gamepadButtons(buttons(3))).toMatchObject({ camera: true })
    expect(gamepadButtons(buttons(1)).reset).toBe(true)
    expect(gamepadButtons(buttons(9)).reset).toBe(true)
  })
})

describe('auto-hover release', () => {
  it('releases when pitch or roll passes the threshold', () => {
    expect(releasesAutoHover({ ...zeroStick, pitch: -0.4 }, 0.35)).toBe(true)
    expect(releasesAutoHover({ ...zeroStick, roll: 0.35 }, 0.35)).toBe(true)
  })

  it('keeps hover while yawing or changing power', () => {
    expect(releasesAutoHover({ ...zeroStick, yaw: 1, collective: 1 }, 0.35)).toBe(false)
    expect(releasesAutoHover({ ...zeroStick, pitch: 0.2 }, 0.35)).toBe(false)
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
