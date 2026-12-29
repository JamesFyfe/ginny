import { create } from 'zustand'

/**
 * Who owns the mouse. Flying needs it captured (pointer lock): then the mouse
 * looks around and the keys fly. Free, it is a cursor for the HUD and menus,
 * the view holds still and the flight keys do nothing; in the air the game
 * pauses until the view is clicked again. A gamepad flies without the mouse,
 * so while one is in use it counts as flying too.
 */
export const usePointer = create<{ locked: boolean; pad: boolean }>(() => ({ locked: false, pad: false }))

/** The flight controls are live: the mouse is captured or a gamepad is in use. */
export function flightControlsLive(): boolean {
  const { locked, pad } = usePointer.getState()
  return locked || pad
}

/** A gamepad was used, or the keyboard was: the gamepad keeps flying without the mouse. */
export function notePad(active: boolean) {
  if (usePointer.getState().pad !== active) usePointer.setState({ pad: active })
}

/** Seconds since the mouse was last let go, so the Escape that let it go does not also open the menu. */
let releasedAt = -Infinity

export function secondsSinceRelease(): number {
  return performance.now() / 1000 - releasedAt
}

/** Capture the mouse on the game view. Needs a recent click or key press; quietly does nothing otherwise. */
export function captureMouse() {
  // A gamepad flies without the mouse.
  if (typeof document === 'undefined' || document.pointerLockElement || usePointer.getState().pad) return
  // On Begin the game view is not there yet: any element will hold the mouse.
  const view = document.querySelector<HTMLCanvasElement>('.app canvas') ?? document.body
  try {
    const request = view.requestPointerLock() as unknown
    if (request instanceof Promise) request.catch(() => {})
  } catch {
    // The browser refused (no recent gesture, or the lock was just released): the click prompt stays up.
  }
}

/** Let the mouse go, for a window that needs the cursor. A gamepad works windows without one, so then it stays away. */
export function releaseMouse() {
  if (usePointer.getState().pad) return
  if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock()
}

/** Track the pointer lock. Returns a cleanup. */
export function installPointer(): () => void {
  if (typeof document === 'undefined') return () => {}
  const onChange = () => {
    const locked = document.pointerLockElement != null
    if (!locked && usePointer.getState().locked) releasedAt = performance.now() / 1000
    // Taking the mouse back means flying with it, not the gamepad.
    usePointer.setState(locked ? { locked, pad: false } : { locked })
  }
  // Begin may have taken it already.
  if (document.pointerLockElement) onChange()
  document.addEventListener('pointerlockchange', onChange)
  return () => document.removeEventListener('pointerlockchange', onChange)
}
