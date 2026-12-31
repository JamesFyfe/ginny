import { useWorkshop } from './workshop.ts'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { inputTuning } from '../config/tuning.ts'
import {
  gamepadButtons,
  keyboardStick,
  lookFromGamepad,
  mergeSticks,
  stickFromGamepad,
  zeroStick,
  type RawStick,
} from '../game/input.ts'
import { useCampaign } from '../state/campaign.ts'
import { usePreferences } from '../state/preferences.ts'
import { cameraDetached } from './freeFly.ts'
import { flightPad } from './pad.ts'
import { notePad, usePointer } from './pointer.ts'
import { toggleMap, useMapView } from './mapView.ts'
import { toggleMissionLog } from './missionLog.ts'
import { toggleResources } from './resources.ts'

export type InputFrame = {
  stick: RawStick
  gamepad: boolean
  modeEdge: boolean
  cameraEdge: boolean
  resetEdge: boolean
  /** P, or the gamepad's ✕ (A): take a photo with the onboard camera. */
  photoEdge: boolean
  /** V, or the gamepad's Create (View): start or stop recording with the onboard camera. */
  recordEdge: boolean
  /** F: take a sample on the ground. Hand-over on Percy's pad needs no key. */
  sampleEdge: boolean
  /** E: parked on Percy's pad with the rotors stopped, open the workshop. (E also yaws in flight.) */
  workshopEdge: boolean
  /** The gamepad's □ (X): the workshop when parked on Percy's pad, else a sample. */
  padInteractEdge: boolean
  /** T, or the gamepad's right stick pressed in: tag the deposit in the middle of the onboard camera's picture. */
  tagEdge: boolean
  /** B or the gamepad's ○ (B) held: pay the winch's line out. Let go, it winds in. */
  lower: boolean
  /** The right mouse button, J or the gamepad's left stick pressed in, held: run the Boost motors. */
  boost: boolean
  /** Mouse wheel notches since the last read, positive (scrolling down) zooms the onboard camera in. */
  zoomSteps: number
  /** = or d-pad up held zooms in (+1), - or d-pad down out (-1), neither 0. */
  zoomHeld: number
  /** Pixels of mouse movement since the last read, only while the mouse is captured, plus what the right stick adds, times the player's camera speed. */
  lookX: number
  lookY: number
}

/** Keys that fly the craft. They only work while the mouse is captured. */
const flightKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyB', 'KeyJ', 'Space', 'ShiftLeft'])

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
  'KeyT',
  'KeyM',
  'KeyB',
  'KeyJ',
  'Equal',
  'Minus',
  'NumpadAdd',
  'NumpadSubtract',
  'Backspace',
  'ArrowUp',
  'ArrowDown',
])

/** The right mouse button, held among the keys. */
const rightButton = 'MouseRight'
const boostKeys = ['KeyJ', rightButton] as const

const zoomInKeys = ['Equal', 'NumpadAdd'] as const
const zoomOutKeys = ['Minus', 'NumpadSubtract'] as const

/** Nothing pressed. */
export const idleFrame: InputFrame = {
  stick: zeroStick,
  gamepad: false,
  modeEdge: false,
  cameraEdge: false,
  resetEdge: false,
  photoEdge: false,
  recordEdge: false,
  sampleEdge: false,
  workshopEdge: false,
  padInteractEdge: false,
  tagEdge: false,
  lower: false,
  boost: false,
  zoomSteps: 0,
  zoomHeld: 0,
  lookX: 0,
  lookY: 0,
}

export function useFlightInput(): RefObject<() => InputFrame> {
  const held = useRef(new Set<string>())
  const edges = useRef(gamepadButtons([]))
  const lastRead = useRef(0)
  const pending = useRef({ mode: false, camera: false, reset: false, photo: false, record: false, sample: false, workshop: false, tag: false })
  const look = useRef({ x: 0, y: 0 })
  const wheel = useRef(0)
  const read = useRef<() => InputFrame>(() => idleFrame)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event)) return
      // Leave browser shortcuts alone: Cmd/Ctrl+R and hard refresh must still reload.
      const browserShortcut = event.metaKey || event.ctrlKey
      if (blockedKeys.has(event.code) && !browserShortcut) event.preventDefault()
      held.current.add(event.code)
      // Flying from the keyboard again: the gamepad no longer keeps the controls live on its own.
      if (flightKeys.has(event.code)) notePad(false)
      if (event.repeat) return
      if (event.code === 'KeyH') pending.current.mode = true
      // C switches cameras; ignored while the workshop is open.
      if (event.code === 'KeyC' && !useWorkshop.getState().open) pending.current.camera = true
      if (event.code === 'KeyP') pending.current.photo = true
      // V is free fly's in the sandbox (FreeFlyCamera.tsx), from the chase view and to come back.
      if (event.code === 'KeyV' && !browserShortcut && !event.defaultPrevented && !cameraDetached()) pending.current.record = true
      if (event.code === 'KeyF') pending.current.sample = true
      if (event.code === 'KeyE') pending.current.workshop = true
      if (event.code === 'Backspace') pending.current.reset = true
      if (event.code === 'KeyT') pending.current.tag = true
      // M: the pop-up map. Like Resources, it never holds the clock.
      if (event.code === 'KeyM') toggleMap()
      // L: the landing light, in the air or on the ground. Without one fitted, the store says so.
      if (event.code === 'KeyL') useCampaign.getState().toggleLight()
      // R: the Resources window (or the workshop's Resources tab). It never holds the clock.
      if (event.code === 'KeyR' && !browserShortcut) toggleResources()
      // K: the mission log. It never holds the clock either.
      if (event.code === 'KeyK' && !browserShortcut) toggleMissionLog()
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
    // The right button only counts with the mouse captured, and then opens no menu.
    const onMouseDown = (event: MouseEvent) => {
      if (event.button === 2 && document.pointerLockElement !== null) held.current.add(rightButton)
    }
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 2) held.current.delete(rightButton)
    }
    const onContextMenu = (event: MouseEvent) => {
      if (document.pointerLockElement !== null) event.preventDefault()
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const target = event.target
      if (!(target instanceof HTMLCanvasElement)) return
      // The map drags with the mouse, so it needs the pointer free.
      if (useMapView.getState().open) return
      if (document.pointerLockElement !== target) target.requestPointerLock()
    }
    const onWheel = (event: WheelEvent) => {
      // The wheel zooms the onboard camera over the view, captured or not; panels scroll as usual.
      if (useMapView.getState().open) return
      if (document.pointerLockElement === null && !(event.target instanceof HTMLCanvasElement)) return
      const lines = event.deltaMode === 1 ? event.deltaY / 3 : event.deltaMode === 2 ? event.deltaY * 10 : event.deltaY / 100
      wheel.current += lines
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [])

  useLayoutEffect(() => {
    read.current = () => {
      // Null too while a window is open: then the gamepad works the window.
      const pad = flightPad()
      const padStick = pad ? stickFromGamepad(pad.axes, pad.buttons, inputTuning.deadzone) : zeroStick
      const padLook = pad ? lookFromGamepad(pad.axes, inputTuning.deadzone) : { x: 0, y: 0 }
      const now = performance.now() / 1000
      const turned = inputTuning.padLookSpeed * Math.min(0.1, now - lastRead.current)
      lastRead.current = now
      // The keyboard only flies with the mouse captured; with a free cursor the keys are for the HUD.
      const stick = mergeSticks(usePointer.getState().locked ? keyboardStick(held.current) : zeroStick, padStick)
      const buttons = gamepadButtons(pad?.buttons ?? [])
      const previous = edges.current
      const { lookSpeed, invertLook } = usePreferences.getState()
      const frame: InputFrame = {
        stick,
        gamepad: pad !== null,
        modeEdge: pending.current.mode,
        cameraEdge: pending.current.camera || (buttons.camera && !previous.camera),
        resetEdge: pending.current.reset,
        photoEdge: pending.current.photo || (buttons.photo && !previous.photo),
        recordEdge: pending.current.record || (buttons.record && !previous.record),
        sampleEdge: pending.current.sample,
        workshopEdge: pending.current.workshop,
        padInteractEdge: buttons.interact && !previous.interact,
        tagEdge: pending.current.tag || (buttons.tag && !previous.tag),
        lower: buttons.winch || (usePointer.getState().locked && held.current.has('KeyB')),
        boost: buttons.boost || (usePointer.getState().locked && boostKeys.some((key) => held.current.has(key))),
        zoomSteps: wheel.current,
        zoomHeld:
          (zoomInKeys.some((key) => held.current.has(key)) ? 1 : 0) - (zoomOutKeys.some((key) => held.current.has(key)) ? 1 : 0) || buttons.zoom,
        lookX: (look.current.x + padLook.x * turned) * lookSpeed,
        lookY: (look.current.y + padLook.y * turned) * lookSpeed * (invertLook ? -1 : 1),
      }
      pending.current.mode = false
      pending.current.camera = false
      pending.current.reset = false
      pending.current.photo = false
      pending.current.record = false
      pending.current.sample = false
      pending.current.workshop = false
      pending.current.tag = false
      wheel.current = 0
      look.current.x = 0
      look.current.y = 0
      edges.current = buttons
      return frame
    }
  }, [])

  return read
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
