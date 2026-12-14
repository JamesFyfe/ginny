import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { inputTuning } from '../config/tuning.ts'
import {
  gamepadButtons,
  keyboardStick,
  mergeSticks,
  stickFromGamepad,
  zeroStick,
  type RawStick,
} from '../game/input.ts'

export type InputFrame = {
  stick: RawStick
  gamepad: boolean
  hoverEdge: boolean
  cameraEdge: boolean
  resetEdge: boolean
}

const blockedKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'Space',
  'KeyH',
  'KeyC',
  'Backspace',
])

const idleFrame: InputFrame = {
  stick: zeroStick,
  gamepad: false,
  hoverEdge: false,
  cameraEdge: false,
  resetEdge: false,
}

export function useFlightInput(): RefObject<() => InputFrame> {
  const held = useRef(new Set<string>())
  const edges = useRef({ hover: false, camera: false, reset: false })
  const pending = useRef({ hover: false, camera: false, reset: false })
  const read = useRef<() => InputFrame>(() => idleFrame)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event)) return
      if (blockedKeys.has(event.code)) event.preventDefault()
      held.current.add(event.code)
      if (event.repeat) return
      if (event.code === 'KeyH') pending.current.hover = true
      if (event.code === 'KeyC') pending.current.camera = true
      if (event.code === 'Backspace') pending.current.reset = true
    }
    const onKeyUp = (event: KeyboardEvent) => {
      held.current.delete(event.code)
    }
    const onBlur = () => {
      held.current.clear()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useLayoutEffect(() => {
    read.current = () => {
      const pad = firstGamepad()
      const buttonValues = pad ? pad.buttons.map((button) => button.value) : null
      const stick = mergeSticks(
        keyboardStick(held.current),
        pad && buttonValues
          ? stickFromGamepad(pad.axes, buttonValues, inputTuning.deadzone)
          : zeroStick,
      )
      const buttons = buttonValues
        ? gamepadButtons(buttonValues)
        : { hover: false, camera: false, reset: false }
      const previous = edges.current
      const frame: InputFrame = {
        stick,
        gamepad: pad !== null,
        hoverEdge: pending.current.hover || (buttons.hover && !previous.hover),
        cameraEdge: pending.current.camera || (buttons.camera && !previous.camera),
        resetEdge: pending.current.reset || (buttons.reset && !previous.reset),
      }
      pending.current.hover = false
      pending.current.camera = false
      pending.current.reset = false
      previous.hover = buttons.hover
      previous.camera = buttons.camera
      previous.reset = buttons.reset
      return frame
    }
  }, [])

  return read
}

function firstGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null
  for (const pad of navigator.getGamepads()) {
    if (pad) return pad
  }
  return null
}

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    target.isContentEditable
  )
}
