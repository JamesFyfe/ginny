import { useEffect, useRef, type RefObject } from 'react'
import { useMenu } from './menu.ts'
import type { Direction } from './padFocus.ts'
import { notePad } from './pointer.ts'

/**
 * Windows that work the same on the keyboard and a gamepad: what is in them says what each
 * action does, instead of a highlight going from button to button (pad.ts). The workshop
 * and Resources. A `data-pad-page` button is a tab: Q and E, or L1 and R1, turn to it.
 */
export type WindowAction = Direction | 'cross' | 'square' | 'triangle'
/** Does the action; false to leave it to whatever else is in the window. */
type Handler = (action: WindowAction) => boolean

const parts: { element: HTMLElement; handle: Handler }[] = []

const keys: Readonly<Record<string, WindowAction | 'previous' | 'next'>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Enter: 'cross',
  NumpadEnter: 'cross',
  KeyF: 'square',
  KeyC: 'triangle',
  KeyQ: 'previous',
  KeyE: 'next',
}

/** Takes the window's actions while the part `ref` is on is in the window on top. */
export function useWindowControls(ref: RefObject<HTMLElement | null>, handle: Handler) {
  const latest = useRef(handle)
  useEffect(() => {
    latest.current = handle
  })
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const part = { element, handle: (action: WindowAction) => latest.current(action) }
    parts.push(part)
    if (parts.length === 1) window.addEventListener('keydown', onKeyDown, true)
    return () => {
      parts.splice(parts.indexOf(part), 1)
      if (parts.length === 0) window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [ref])
}

/** The window on top, or null. The menu goes over everything, then the debrief. */
export function openWindow(): HTMLElement | null {
  const windows = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')]
  return (
    (useMenu.getState().page != null ? windows.find((each) => each.closest('.side')) : undefined) ??
    windows.find((each) => each.classList.contains('debrief')) ??
    windows.at(-1) ??
    null
  )
}

/** The window takes actions itself. */
export function takesActions(root: HTMLElement): boolean {
  return parts.some((part) => root.contains(part.element))
}

/** Up and down scroll when nothing takes them. */
export function act(root: HTMLElement, action: WindowAction): boolean {
  if (parts.some((part) => root.contains(part.element) && part.handle(action))) return true
  if (action !== 'up' && action !== 'down') return false
  scrollWindow(root, action === 'down' ? 120 : -120)
  return true
}

export function tabButton(root: HTMLElement, to: 'previous' | 'next'): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>(`[data-pad-page="${to}"]`)
}

/** Scrolls what `from` is in, or else the part marked for it, or the window's first that can. */
export function scrollWindow(root: HTMLElement, pixels: number, from: Element | null = null) {
  const scrolls = (each: Element) => each.scrollHeight > each.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(each).overflowY)
  let at = from
  while (at && root.contains(at) && !scrolls(at)) at = at.parentElement
  if (!at || !root.contains(at)) at = [...root.querySelectorAll('[data-pad-scroll]'), root, ...root.querySelectorAll('*')].find(scrolls) ?? null
  if (at) at.scrollTop += pixels
}

/** Heard before the flight keys, which then never see a key the window took. */
function onKeyDown(event: KeyboardEvent) {
  const action = keys[event.code]
  if (!action || event.metaKey || event.ctrlKey || event.altKey) return
  const root = openWindow()
  if (!root || !takesActions(root)) return
  // Enter on a button reached with Tab presses that button. A list row has nothing of its own to press.
  if (action === 'cross' && event.target instanceof HTMLButtonElement && !event.target.classList.contains('pick')) return
  if (action === 'previous' || action === 'next') {
    // Only a window with tabs takes Q and E, the last tab's too.
    if (!tabButton(root, 'previous') && !tabButton(root, 'next')) return
    if (!event.repeat) tabButton(root, action)?.click()
  } else if (event.repeat && action !== 'up' && action !== 'down') {
    // Held down, it counts once.
  } else if (!act(root, action)) return
  event.preventDefault()
  event.stopImmediatePropagation()
  notePad(false)
}
