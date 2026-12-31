/** Percy glad to have Ginny back after the ending: when, and how the body and the head move, as plain rules. */
import { joyTuning as tuning } from '../config/rover.ts'

export type Joy = {
  /** Seconds into it, or null when there is none going on. */
  at: number | null
  /** Ginny has been far enough away, so the next sight of Ginny is a reunion. */
  missed: boolean
}

export const noJoy: Joy = { at: null, missed: true }

/** The next frame's joy. `gifted`: Ginny is back from the vent. `free`: nothing else is asked of Percy. */
export function stepJoy(joy: Joy, now: { gifted: boolean; free: boolean; distance: number; dt: number }): Joy {
  if (!now.gifted) return joy === noJoy ? joy : noJoy
  if (joy.at != null) {
    const at = joy.at + now.dt
    return at < tuning.seconds ? { at, missed: false } : { at: null, missed: false }
  }
  if (now.distance > tuning.missedFrom) return joy.missed ? joy : { at: null, missed: true }
  if (joy.missed && now.free && now.distance < tuning.greetWithin) return { at: 0, missed: false }
  return joy
}

/** Radians: the head's nod and its shake from side to side, and where the body rocks to on its springs. */
export function joyMoves(at: number | null): { nod: number; shake: number; rock: number } {
  if (at == null || at <= 0 || at >= tuning.seconds) return still
  const { nod, shake, rock, beat, seconds } = tuning
  // Eased in and out, so nothing jumps.
  const strength = Math.min(1, at / 0.4, (seconds - at) / 0.8)
  const turn = (at / beat) * Math.PI * 2
  return {
    nod: strength * nod * (0.5 - 0.5 * Math.cos(turn)),
    shake: strength * shake * Math.sin(turn / 2),
    rock: strength * rock * Math.sin(turn),
  }
}

const still = { nod: 0, shake: 0, rock: 0 }
