import { finaleOn } from './finale.ts'
import { landingOn } from './landing.ts'
import { useLoading } from '../state/loading.ts'
import { useFlightHud } from './hud.ts'
import { openMenu, useMenu } from './menu.ts'
import { notePad, usePointer } from './pointer.ts'

/**
 * Opens the menu, which pauses, when the player is gone in mid-flight: the tab was left, or the gamepad flying
 * Ginny went dead. On the ground the world may as well run on. Returns a cleanup.
 */
export function installAutoPause(): () => void {
  if (typeof document === 'undefined') return () => {}
  const flying = () => {
    const { airborne, crashed } = useFlightHud.getState()
    return airborne && !crashed && useLoading.getState().open && !landingOn() && !finaleOn() && useMenu.getState().page == null
  }
  const onVisibility = () => {
    if (document.visibilityState === 'hidden' && flying()) openMenu()
  }
  const onPadGone = () => {
    if (!usePointer.getState().pad) return
    notePad(false)
    if (flying()) openMenu()
  }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('gamepaddisconnected', onPadGone)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('gamepaddisconnected', onPadGone)
  }
}
