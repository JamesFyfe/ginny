import { useEffect, useRef } from 'react'
import { secondsSinceRelease } from './pointer.ts'

/**
 * One Escape key for every window. Whatever opened last closes first (the
 * gallery's photo, then the gallery, then the menu); with nothing open, Escape
 * opens the menu. While flying, the browser spends the first Escape on letting
 * the mouse go, which is the step back to the cursor.
 */
type Layer = { close: () => void }

const layers: Layer[] = []

/** While `active`, Escape calls `close` before anything opened earlier. */
export function useEscapeLayer(active: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!active) return
    const layer: Layer = { close: () => latest.current() }
    layers.push(layer)
    return () => {
      const index = layers.indexOf(layer)
      if (index >= 0) layers.splice(index, 1)
    }
  }, [active])
}

/** Close whatever opened last, as Escape does. False with nothing open. */
export function stepBack(): boolean {
  const top = layers[layers.length - 1]
  top?.close()
  return top != null
}

/** Listen for Escape. `whenEmpty` runs when no window is open. Returns a cleanup. */
export function installEscape(whenEmpty: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code !== 'Escape' || event.repeat) return
    // This Escape (or the one just before it) let the mouse go; that is all it does.
    if (document.pointerLockElement || secondsSinceRelease() < 0.25) return
    event.preventDefault()
    if (!stepBack()) whenEmpty()
  }
  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}
