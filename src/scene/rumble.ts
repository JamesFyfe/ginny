import { rumbleTuning } from '../config/rumble.ts'
import { usePreferences } from '../state/preferences.ts'
import { usePointer } from './pointer.ts'

/** Shakes the gamepad in use, `strength` 0..1. Nothing on the keyboard, on a gamepad that cannot, or with Vibration off. */
export function rumble(kind: keyof typeof rumbleTuning, strength = 1) {
  if (!usePointer.getState().pad || !usePreferences.getState().vibration || typeof navigator.getGamepads !== 'function') return
  const { heavy, light, ms } = rumbleTuning[kind]
  const share = Math.min(1, Math.max(0, strength))
  for (const pad of navigator.getGamepads()) {
    if (!pad?.connected || !pad.vibrationActuator) continue
    pad.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: heavy * share, weakMagnitude: light * share }).catch(() => {})
  }
}
