import { create } from 'zustand'
import { releaseMouse } from './pointer.ts'

export type MenuPage = 'main' | 'gallery' | 'record' | 'log' | 'controls' | 'settings' | 'missions' | 'restart'

/** The pause menu's page, or null when it is closed. The game pauses while it is open. */
export const useMenu = create<{ page: MenuPage | null }>(() => ({ page: null }))

export function openMenu(page: MenuPage = 'main') {
  releaseMouse()
  useMenu.setState({ page })
}

export function closeMenu() {
  useMenu.setState({ page: null })
}

let resetAsked = false

/** Ask the flight loop to restart from the last spawn (same as Backspace) on its next running frame. */
export function requestReset() {
  resetAsked = true
}

/** True once after requestReset, for the flight loop to act on. */
export function takeResetRequest(): boolean {
  const asked = resetAsked
  resetAsked = false
  return asked
}

let unstickAsked = false

/** Ask the flight loop to move a stuck Ginny to free ground (src/game/unstick.ts) on its next running frame. */
export function requestUnstick() {
  unstickAsked = true
}

/** True once after requestUnstick, for the flight loop to act on. */
export function takeUnstickRequest(): boolean {
  const asked = unstickAsked
  unstickAsked = false
  return asked
}

let autoLandAsked = false

/** Start or stop the automatic landing (src/game/autoLand.ts), same as its key, on the flight loop's next running frame. */
export function requestAutoLand() {
  autoLandAsked = true
}

/** True once after requestAutoLand, for the flight loop to act on. */
export function takeAutoLandRequest(): boolean {
  const asked = autoLandAsked
  autoLandAsked = false
  return asked
}

let modeAsked = false

/** Ask the flight loop to switch between assisted and manual flight (same as H) on its next running frame. */
export function requestModeSwitch() {
  modeAsked = true
}

/** True once after requestModeSwitch, for the flight loop to act on. */
export function takeModeRequest(): boolean {
  const asked = modeAsked
  modeAsked = false
  return asked
}
