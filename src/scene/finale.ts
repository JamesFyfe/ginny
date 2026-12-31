import { create } from 'zustand'
import { endingTuning } from '../config/ending.ts'
import { filmAt, filmLength, sceneStart } from '../game/ending.ts'
import { useCampaign } from '../state/campaign.ts'
import { setFreeFly } from './freeFly.ts'
import { lockMenu } from './menu.ts'
import { releaseMouse } from './pointer.ts'
import { veinGlow } from './ventRock.ts'

/**
 * The ending as it plays, in three parts. `failing`: still in the vent, Ginny sparks, loses power
 * and falls (FlightWorld.tsx). `film`: what Ginny's camera sees after that (film/). `waking`:
 * back on the summit, the screen clears. Nothing skips it, and the keys and the menu wait.
 */
export type FinalePhase = 'off' | 'failing' | 'film' | 'waking'

export const useFinale = create<{ phase: FinalePhase }>(() => ({ phase: 'off' }))

/** Read and written each frame. */
export const finaleLive = {
  /** Seconds into the phase. */
  time: 0,
  /** The power is gone for good and Ginny is falling. */
  dead: false,
  /** What is left of the landing light as the power stutters, 0..1. */
  lamp: 1,
  /** How far the screen is open, 0..1. */
  sight: 1,
  /** The film has a picture on screen. */
  drawn: false,
}

export function finaleOn(): boolean {
  return useFinale.getState().phase !== 'off'
}

/** The film has the screen, or the black after it: the flight scene is not to be seen or heard. */
export function filmOn(): boolean {
  return useFinale.getState().phase === 'film'
}

function enter(phase: FinalePhase) {
  finaleLive.time = 0
  lockMenu(phase !== 'off')
  useFinale.setState({ phase })
}

/** Deep in the vent: the power starts to go. */
export function startFailing() {
  if (finaleOn()) return
  finaleLive.dead = false
  finaleLive.sight = 1
  enter('failing')
}

/** Ginny has hit the bottom, or the sandbox skips to here. */
export function startFilm() {
  if (filmOn()) return
  finaleLive.sight = 0
  finaleLive.drawn = false
  finaleLive.lamp = 1
  veinGlow.value = 1
  setFreeFly(false)
  releaseMouse()
  enter('film')
}

/** The film's clock. `ready`: its sets can be drawn, or the first black holds on a little for them. */
export function stepFilm(dt: number, ready: boolean) {
  const live = finaleLive
  const wait = !ready && live.time + dt > sceneStart('ground')
  if (!wait) live.time += dt
  live.sight = filmAt(live.time).sight
  if (live.time < filmLength) return
  useCampaign.getState().finishEnding()
  live.sight = 0
  enter('waking')
}

/** The summit fades in once Ginny stands there. */
export function stepWaking(dt: number) {
  finaleLive.time += Math.min(dt, 0.1)
  finaleLive.sight = Math.min(1, Math.max(0, (finaleLive.time - 1.2) / endingTuning.clearing))
  if (finaleLive.sight >= 1) enter('off')
}
