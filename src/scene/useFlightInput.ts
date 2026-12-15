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
  modeEdge: boolean
  cameraEdge: boolean
  resetEdge: boolean
  photoEdge: boolean
  /** Pixels of mouse movement since the last read. */
  lookX: number
  lookY: number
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
  'ControlLeft',
  'ControlRight',
  'KeyH',
  'KeyC',
  'KeyP',
  'Backspace',
])

const idleFrame: InputFrame = {
  stick: zeroStick,
  gamepad: false,
  modeEdge: false,
  cameraEdge: false,
  resetEdge: false,
  photoEdge: false,
  lookX: 0,
  lookY: 0,
}

export function useFlightInput(): RefObject<() => InputFrame> {
  const held = useRef(new Set<string>())
  const edges = useRef({ mode: false, camera: false, reset: false, photo: false })
  const pending = useRef({ mode: false, camera: false, reset: false, photo: false })
  const look = useRef({ x: 0, y: 0 })
  const read = useRef<() => InputFrame>(() => idleFrame)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event)) return
      if (blockedKeys.has(event.code)) event.preventDefault()
      held.current.add(event.code)
      if (event.repeat) return
      if (event.code === 'KeyH') pending.current.mode = true
      if (event.code === 'KeyC') pending.current.camera = true
      if (event.code === 'KeyP') pending.current.photo = true
      if (event.code === 'Backspace') pending.current.reset = true
    }
    const onKeyUp = (event: KeyboardEvent) => {
      held.current.delete(event.code)
    }
    const onBlur = () => {
      held.current.clear()
    }
    const onMouseMove = (event: MouseEvent) => {
      const locked = document.pointerLockElement !== null
      if (!locked && !(event.target instanceof HTMLCanvasElement)) return
      look.current.x += event.movementX
      look.current.y += event.movementY
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const target = event.target
      if (!(target instanceof HTMLCanvasElement)) return
      if (document.pointerLockElement !== target) target.requestPointerLock()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('pointerdown', onPointerDown)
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
        : { mode: false, camera: false, reset: false, photo: false }
      const previous = edges.current
      const frame: InputFrame = {
        stick,
        gamepad: pad !== null,
        modeEdge: pending.current.mode || (buttons.mode && !previous.mode),
        cameraEdge: pending.current.camera || (buttons.camera && !previous.camera),
        resetEdge: pending.current.reset || (buttons.reset && !previous.reset),
        photoEdge: pending.current.photo || (buttons.photo && !previous.photo),
        lookX: look.current.x,
        lookY: look.current.y,
      }
      pending.current.mode = false
      pending.current.camera = false
      pending.current.reset = false
      pending.current.photo = false
      look.current.x = 0
      look.current.y = 0
      previous.mode = buttons.mode
      previous.camera = buttons.camera
      previous.reset = buttons.reset
      previous.photo = buttons.photo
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
