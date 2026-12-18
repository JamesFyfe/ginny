import { useWorkshop } from './workshop.ts'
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
import { useCampaign } from '../state/campaign.ts'
import { notePad, usePointer } from './pointer.ts'
import { toggleResources } from './resources.ts'
import { useSurvey } from './survey.ts'

export type InputFrame = {
  stick: RawStick
  gamepad: boolean
  modeEdge: boolean
  cameraEdge: boolean
  resetEdge: boolean
  /** P: take a photo with the onboard camera. */
  photoEdge: boolean
  /** F: take a sample, or beside Percy open the sample box for its arm. */
  sampleEdge: boolean
  /** E: parked beside Percy with the rotors stopped, open the workshop. (E also yaws in flight.) */
  workshopEdge: boolean
  /** Gamepad X: a photo in the onboard view, else the workshop. */
  padInteractEdge: boolean
  /** Pixels of mouse movement since the last read. Only while the mouse is captured. */
  lookX: number
  lookY: number
}

/** Keys that fly the craft. They only work while the mouse is captured. */
const flightKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft'])

const blockedKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'KeyP',
  'Space',
  'ShiftLeft',
  'KeyH',
  'KeyC',
  'KeyL',
  'Backspace',
])

const idleFrame: InputFrame = {
  stick: zeroStick,
  gamepad: false,
  modeEdge: false,
  cameraEdge: false,
  resetEdge: false,
  photoEdge: false,
  sampleEdge: false,
  workshopEdge: false,
  padInteractEdge: false,
  lookX: 0,
  lookY: 0,
}

export function useFlightInput(): RefObject<() => InputFrame> {
  const held = useRef(new Set<string>())
  const edges = useRef({ mode: false, camera: false, reset: false, interact: false })
  const pending = useRef({ mode: false, camera: false, reset: false, photo: false, sample: false, workshop: false })
  const look = useRef({ x: 0, y: 0 })
  const read = useRef<() => InputFrame>(() => idleFrame)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event)) return
      if (blockedKeys.has(event.code)) event.preventDefault()
      held.current.add(event.code)
      // Flying from the keyboard again: the gamepad no longer keeps the controls live on its own.
      if (flightKeys.has(event.code)) notePad(false)
      if (event.repeat) return
      if (event.code === 'KeyH') pending.current.mode = true
      // In the workshop, C asks Percy for a charge instead (RoverWorkshop.tsx).
      if (event.code === 'KeyC' && !useWorkshop.getState().open) pending.current.camera = true
      if (event.code === 'KeyP') pending.current.photo = true
      if (event.code === 'KeyF') pending.current.sample = true
      if (event.code === 'KeyE') pending.current.workshop = true
      if (event.code === 'Backspace') pending.current.reset = true
      // L: the landing light, in the air or on the ground. Without one fitted, the store says so.
      if (event.code === 'KeyL') useCampaign.getState().toggleLight()
      // R: the Resources window (or the workshop's Resources tab). It never holds the clock.
      if (event.code === 'KeyR') toggleResources()
    }
    const onKeyUp = (event: KeyboardEvent) => {
      held.current.delete(event.code)
    }
    const onBlur = () => {
      held.current.clear()
    }
    const onMouseMove = (event: MouseEvent) => {
      // A free cursor is for the HUD; only a captured mouse turns the view.
      if (document.pointerLockElement === null) return
      look.current.x += event.movementX
      look.current.y += event.movementY
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const target = event.target
      if (!(target instanceof HTMLCanvasElement)) return
      // The survey camera drags with the mouse, so it needs the pointer free.
      if (useSurvey.getState().on) return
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
      const padStick = pad && buttonValues ? stickFromGamepad(pad.axes, buttonValues, inputTuning.deadzone) : zeroStick
      const padUsed =
        padStick.pitch !== 0 ||
        padStick.roll !== 0 ||
        padStick.yaw !== 0 ||
        padStick.collective !== 0 ||
        (buttonValues?.some((value) => value > 0.5) ?? false)
      if (padUsed) notePad(true)
      // The keyboard only flies with the mouse captured; with a free cursor the keys are for the HUD.
      const stick = mergeSticks(usePointer.getState().locked ? keyboardStick(held.current) : zeroStick, padStick)
      const buttons = buttonValues
        ? gamepadButtons(buttonValues)
        : { mode: false, camera: false, reset: false, interact: false }
      const previous = edges.current
      const frame: InputFrame = {
        stick,
        gamepad: pad !== null,
        modeEdge: pending.current.mode || (buttons.mode && !previous.mode),
        cameraEdge: pending.current.camera || (buttons.camera && !previous.camera),
        resetEdge: pending.current.reset || (buttons.reset && !previous.reset),
        photoEdge: pending.current.photo,
        sampleEdge: pending.current.sample,
        workshopEdge: pending.current.workshop,
        padInteractEdge: buttons.interact && !previous.interact,
        lookX: look.current.x,
        lookY: look.current.y,
      }
      pending.current.mode = false
      pending.current.camera = false
      pending.current.reset = false
      pending.current.photo = false
      pending.current.sample = false
      pending.current.workshop = false
      look.current.x = 0
      look.current.y = 0
      previous.mode = buttons.mode
      previous.camera = buttons.camera
      previous.reset = buttons.reset
      previous.interact = buttons.interact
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
