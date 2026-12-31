import type { WebGPURenderer } from 'three/webgpu'
import { filmAt, sceneStart } from '../../game/ending.ts'
import { useCampaign } from '../../state/campaign.ts'
import { startFilmSound, type FilmSound } from '../../audio/filmSound.ts'
import { filmOn, finaleLive, stepFilm } from '../finale.ts'
import type { Film } from './film.ts'

/**
 * Keeps the film ready to roll. Its code, models and sets load while Ginny is on the way down the
 * vent, so the game never pays for them before that.
 */
let film: Film | null = null
let asked = false
let failed = false
let sound: FilmSound | null = null
/** Real seconds the first black has waited for the film. */
let waited = 0
const longestWait = 20

/** Ginny is well down the vent: get the film ready in the background. */
export function prepareFilm(gl: WebGPURenderer) {
  if (asked) return
  asked = true
  void import('./film.ts').then(({ createFilm }) => {
    film = createFilm(gl, useCampaign.getState().live.owned)
  }).catch((error: unknown) => {
    console.error('The ending film could not be set up', error)
    failed = true
  })
}

/** Draws the film's next frame. False when it is not on, and the game should be drawn. */
export function drawFilm(gl: WebGPURenderer, frameDt: number): boolean {
  if (!filmOn()) return false
  prepareFilm(gl)
  sound ??= startFilmSound()
  // A slow frame, or a tab left and come back to, does not skip any of it.
  const dt = Math.min(frameDt, 0.1)
  const ready = film?.ready() ?? false
  if (!ready && !failed) {
    waited += dt
    film?.warm()
  }
  stepFilm(dt, ready || failed || waited > longestWait)
  if (!filmOn()) {
    closeFilm()
    return false
  }
  const { time } = finaleLive
  sound.update(time)
  finaleLive.drawn = film != null && time >= sceneStart('ground')
  if (film && finaleLive.drawn) film.draw(filmAt(time), dt)
  return true
}

function closeFilm() {
  film?.dispose()
  sound?.stop()
  sound = null
  film = null
  asked = false
  failed = false
  waited = 0
}
