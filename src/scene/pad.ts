import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { inputTuning } from '../config/tuning.ts'
import { controlText, keyName, padFamily, type PadFamily } from '../game/controlText.ts'
import { applyDeadzone, padButton } from '../game/input.ts'
import { useLoading } from '../state/loading.ts'
import { stepBack } from './escape.ts'
import { toggleMap, useMapView } from './mapView.ts'
import { beginLanding, landingOn, skipLanding, useLanding } from './landing.ts'
import { skipOpening } from './loadingScreen.ts'
import { openingPlaying } from './openingVideo.ts'
import { closeMenu, openMenu, useMenu } from './menu.ts'
import { toggleMissionLog, useMissionLog } from './missionLog.ts'
import { nextInDirection, type Direction } from './padFocus.ts'
import { notePad, releaseMouse, usePointer } from './pointer.ts'
import { toggleResources, useResources } from './resources.ts'
import { act, openWindow, scrollWindow, tabButton, takesActions, type WindowAction } from './windowControls.ts'

/**
 * The gamepad. With no window open it flies (useFlightInput.ts reads flightPad) and its
 * other buttons go to whoever listens with onPadPress. With one open it works the window:
 * the d-pad or left stick moves a highlight, ✕ presses, ○ goes back, L1 and R1 change tab,
 * and the right stick scrolls. The workshop, Resources and the mission log take the buttons themselves
 * (windowControls.ts). A button that was down when a window closed does nothing in
 * flight until it is let go, so the ✕ on Resume takes no photo.
 */
export type PadReading = { axes: readonly number[]; buttons: readonly number[] }
type PadButton = keyof typeof padButton

/** The names to print on buttons. Which device is in use is usePointer's `pad`. */
const usePadFamily = create<{ family: PadFamily }>(() => ({ family: 'xbox' }))

/** The gamepad whose names the text should use now, or null for the keyboard. */
function usePadNames(): PadFamily | null {
  const pad = usePointer((state) => state.pad)
  const family = usePadFamily((state) => state.family)
  return pad ? family : null
}

/** A gamepad is what was used last. */
export function usePadInUse(): boolean {
  return usePadNames() != null
}

/** Rewords text that names keys for whatever is in use. */
export function useControlText(): (text: string) => string {
  const names = usePadNames()
  return (text) => controlText(text, names)
}

/** Names one key for whatever is in use. */
export function useKeyName(): (key: string) => string {
  const names = usePadNames()
  return (key) => keyName(key, names)
}

type Listener = (button: PadButton) => void
const listeners = new Set<Listener>()

/** Hear buttons pressed with no window open. */
export function usePadPress(onPress: Listener) {
  const latest = useRef(onPress)
  useEffect(() => {
    latest.current = onPress
  })
  useEffect(() => {
    const listener: Listener = (button) => latest.current(button)
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }, [])
}

/** Buttons that were pressed in a window, until they are let go. */
const spent = new Set<number>()

/** The gamepad's sticks and buttons for flying: null without one, or while it is working a window. */
export function flightPad(): PadReading | null {
  const pad = readPad()
  if (!pad || openWindow()) return null
  return { axes: pad.axes, buttons: pad.buttons.map((value, index) => (spent.has(index) ? 0 : value)) }
}

/** The gamepad's sticks and buttons for a window that steers itself (the map). */
export function windowPad(): PadReading | null {
  return readPad()
}

function readPad(): (PadReading & { id: string }) | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null
  // Some systems list a controller's motion sensors as a gamepad of their own: the standard one is the controller.
  const pads = navigator.getGamepads().filter((pad): pad is Gamepad => pad != null && pad.connected)
  const pad = pads.find((each) => each.mapping === 'standard') ?? pads[0]
  if (!pad) return null
  return { id: pad.id, axes: pad.axes, buttons: pad.buttons.map((button) => button.value) }
}

const mark = 'data-pad-focus'
const controls = 'button:not(:disabled), a[href], input:not(:disabled), summary, video'
let focused: HTMLElement | null = null
/** Where the highlight was, for when what it was on goes away (a fitted upgrade). */
let lastBox: DOMRect | null = null
let page = ''

function focusOn(element: HTMLElement | null, reveal = true) {
  if (focused !== element) focused?.removeAttribute(mark)
  focused = element
  if (!element) return
  element.setAttribute(mark, '')
  if (reveal) element.scrollIntoView({ block: 'nearest' })
  lastBox = element.getBoundingClientRect()
}

function controlsIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(controls)].filter((each) => each.getClientRects().length > 0)
}

/** Keeps the highlight on something: the first control of a new page, or the nearest to one that has gone. */
function settleFocus(root: HTMLElement) {
  const now = root.getAttribute('aria-label') ?? ''
  const turned = now !== page
  page = now
  if (!turned && focused?.isConnected && root.contains(focused) && !focused.matches(':disabled')) return
  const all = controlsIn(root)
  const first = all.find((each) => !each.classList.contains('icon-button')) ?? all[0] ?? null
  const box = lastBox
  if (turned || !box) return focusOn(first, false)
  const away = (each: HTMLElement) => {
    const at = each.getBoundingClientRect()
    return Math.hypot(at.left - box.left, at.top - box.top)
  }
  focusOn(all.reduce<HTMLElement | null>((best, each) => (best && away(best) <= away(each) ? best : each), null))
}

function move(root: HTMLElement, direction: Direction) {
  if (focused instanceof HTMLInputElement && focused.type === 'range' && (direction === 'left' || direction === 'right')) {
    if (direction === 'right') focused.stepUp()
    else focused.stepDown()
    focused.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  const all = controlsIn(root).filter((each) => each !== focused)
  const from = focused?.getBoundingClientRect()
  const next = from ? nextInDirection(from, all.map((each) => each.getBoundingClientRect()), direction) : -1
  if (next >= 0) focusOn(all[next])
  // Nothing further that way: show the rest of the text.
  else if (direction === 'up' || direction === 'down') scrollWindow(root, direction === 'down' ? 120 : -120, focused)
}

function press(root: HTMLElement) {
  settleFocus(root)
  if (focused instanceof HTMLVideoElement) {
    if (focused.paused) void focused.play().catch(() => {})
    else focused.pause()
  } else focused?.click()
}

/** L1 and R1: the tab or picture either side, or round the map, Resources and the mission log. */
function turnPage(root: HTMLElement, to: 'previous' | 'next') {
  const button = tabButton(root, to)
  if (button) {
    if (!takesActions(root)) focusOn(button)
    button.click()
    return
  }
  if (useMenu.getState().page != null) return
  const round = [
    { open: useMapView.getState().open, toggle: toggleMap },
    { open: useResources.getState().open, toggle: toggleResources },
    { open: useMissionLog.getState().open, toggle: toggleMissionLog },
  ]
  const at = round.findIndex((each) => each.open)
  if (at >= 0) round[(at + (to === 'next' ? 1 : round.length - 1)) % round.length].toggle()
}

function stickDirection(axes: readonly number[]): Direction | null {
  const [x = 0, y = 0] = axes
  if (Math.max(Math.abs(x), Math.abs(y)) < 0.55) return null
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left'
  return y > 0 ? 'down' : 'up'
}

/** Starts reading the gamepad. Returns a cleanup. */
export function installPad(): () => void {
  if (typeof window === 'undefined') return () => {}
  let frame = 0
  let last = performance.now()
  let before: readonly number[] = []
  let held: Direction | null = null
  let nextStep = 0
  const names = Object.keys(padButton) as PadButton[]

  const poll = () => {
    frame = requestAnimationFrame(poll)
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const pad = readPad()
    if (!pad) {
      before = []
      focusOn(null)
      return
    }
    const down = (index: number) => (pad.buttons[index] ?? 0) > 0.5
    const pressed = names.filter((name) => down(padButton[name]) && !((before[padButton[name]] ?? 0) > 0.5))
    before = pad.buttons
    for (const index of spent) if (!down(index)) spent.delete(index)
    const root = openWindow()
    // Behind the loading screen, and in a window, what is held now is not for flying later.
    if (root || !useLoading.getState().open) pad.buttons.forEach((value, index) => value > 0 && spent.add(index))
    if (!useLoading.getState().open) return

    const stirred = pad.buttons.some((value) => value > 0.5) || pad.axes.slice(0, 4).some((value) => applyDeadzone(value, inputTuning.deadzone) !== 0)
    if (stirred) {
      const family = padFamily(pad.id)
      if (usePadFamily.getState().family !== family) usePadFamily.setState({ family })
      notePad(true)
    }

    if (landingOn()) {
      pad.buttons.forEach((value, index) => value > 0 && spent.add(index))
      if (!pressed.some((name) => name === 'cross' || name === 'options')) return
      if (openingPlaying()) skipOpening()
      else if (useLanding.getState().phase === 'waiting') beginLanding()
      else skipLanding()
      return
    }

    if (pressed.includes('options')) {
      if (useMenu.getState().page != null) closeMenu()
      // Not over the ending, which has no menu.
      else if (document.querySelector('.menu-button')) openMenu()
      return
    }
    if (pressed.includes('touchpad') && useMenu.getState().page == null && document.querySelector('.menu-button')) {
      toggleMap()
      return
    }
    if (!root) {
      focusOn(null)
      page = ''
      held = null
      for (const button of pressed) for (const listener of [...listeners]) listener(button)
      return
    }
    if (!usePointer.getState().pad) return focusOn(null)

    // A window that takes actions itself shows what is picked, with no highlight of ours.
    const own = takesActions(root)
    if (own) {
      focusOn(null)
      page = ''
    } else settleFocus(root)
    if (pressed.includes('circle')) return void stepBack()
    const action = own ? pressed.find((name): name is WindowAction & PadButton => name === 'cross' || name === 'square' || name === 'triangle') : undefined
    if (action) return void act(root, action)
    if (pressed.includes('cross')) return press(root)
    if (pressed.includes('l1')) return turnPage(root, 'previous')
    if (pressed.includes('r1')) return turnPage(root, 'next')
    const pads = (['up', 'down', 'left', 'right'] as const).find((name) => down(padButton[name]))
    // The map takes the sticks itself, to pan.
    const steers = root.hasAttribute('data-pad-steers')
    const direction = pads ?? (steers ? null : stickDirection(pad.axes))
    if (direction && (direction !== held || now >= nextStep)) {
      if (own) act(root, direction)
      else move(root, direction)
      nextStep = now + 1000 * (direction === held ? inputTuning.padRepeat : inputTuning.padRepeatDelay)
    }
    held = direction
    const roll = steers ? 0 : applyDeadzone(pad.axes[3] ?? 0, inputTuning.deadzone)
    if (roll !== 0) scrollWindow(root, roll * inputTuning.padScrollSpeed * dt, focused)
  }
  frame = requestAnimationFrame(poll)

  // The cursor hides while the gamepad is in use (index.css). Back on the mouse, a window needs it.
  const hideCursor = (pad: boolean) => document.documentElement.classList.toggle('pad-in-use', pad)
  hideCursor(usePointer.getState().pad)
  const unsubscribe = usePointer.subscribe((state, was) => {
    if (state.pad === was.pad) return
    hideCursor(state.pad)
    if (!state.pad && openWindow()) releaseMouse()
  })
  // Moving the mouse on purpose brings it back; a knock on the desk does not. Captured in flight it only looks around.
  let moved = 0
  let movedAt = 0
  const onMouseMove = (event: MouseEvent) => {
    if (!usePointer.getState().pad || (document.pointerLockElement && !openWindow())) return
    if (event.timeStamp - movedAt > 300) moved = 0
    movedAt = event.timeStamp
    moved += Math.hypot(event.movementX, event.movementY)
    if (moved < inputTuning.mouseTakesOver) return
    moved = 0
    notePad(false)
  }
  window.addEventListener('mousemove', onMouseMove)

  // A real click is the mouse back in hand. The gamepad's own presses make no pointer events.
  const onPointerDown = () => notePad(false)
  window.addEventListener('pointerdown', onPointerDown, true)
  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('mousemove', onMouseMove)
    unsubscribe()
    hideCursor(false)
    focusOn(null)
  }
}
