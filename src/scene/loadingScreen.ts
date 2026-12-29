import { landingTuning } from '../config/landing.ts'
import { beginLanding, landingLive, leaveLanding, skipKeys, useLanding } from './landing.ts'
import { barBuilt, finishBar, shareNow } from './loadingBar.ts'
import { closeOpening, cutOpening, fadeOpening, openingPlaying } from './openingVideo.ts'
import { captureMouse } from './pointer.ts'
import { loadingLabel, useLoading } from '../state/loading.ts'

/**
 * Drives the loading screen. Its markup and styles are in index.html, so it is up
 * before any of the game's code has arrived; it fades and is removed once
 * everything in src/state/loading.ts is ready. A new game has the opening scene's video playing over
 * it by now (openingVideo.ts), and the game waits for the cut. Without the video it waits here for
 * a click: the scene is loud, and browsers allow no sound before one.
 */
export function installLoadingScreen() {
  const screen = document.getElementById('loading')
  if (!screen) return
  const bar = screen.querySelector<HTMLElement>('.loading-bar')
  const label = screen.querySelector<HTMLElement>('.loading-label')
  const reload = screen.querySelector<HTMLButtonElement>('.loading-reload')
  reload?.addEventListener('click', () => window.location.reload())
  const begin = screen.querySelector<HTMLButtonElement>('.loading-begin')
  begin?.addEventListener('click', () => {
    captureMouse()
    beginLanding()
  })
  const filming = openingPlaying()
  // Everything is made ready on the view the video cuts to.
  if (filming) landingLive.time = landingTuning.deploy
  const waiting = () => useLoading.getState().open && useLanding.getState().phase === 'waiting'

  // Keys fly the craft and open windows; none of that until there is something to see.
  // Browser shortcuts still work, and so do Tab and Enter for the reload button.
  const holdKeys = (event: KeyboardEvent) => {
    if (filming && waiting() && skipKeys.includes(event.code) && !event.repeat) skipOpening()
    // These press Begin.
    if (!filming && waiting() && (event.code === 'Enter' || event.code === 'Space')) return
    if (!event.metaKey && !event.ctrlKey && !event.altKey) event.stopImmediatePropagation()
  }
  window.addEventListener('keydown', holdKeys, true)

  let built = false
  const show = () => {
    const { progress, open, failed } = useLoading.getState()
    if (open) finishBar()
    // The models are the last of what React builds in one go.
    else if (!built && progress.ginny >= 1 && progress.percy >= 1) {
      built = true
      barBuilt()
    }
    bar?.setAttribute('aria-valuenow', String(open ? 100 : Math.round(shareNow() * 100)))
    if (failed) {
      closeOpening()
      screen.classList.remove('filming')
      screen.classList.add('failed')
      if (label) label.textContent = 'Ginny could not be loaded. Check your connection and try again.'
      if (reload) reload.hidden = false
      return
    }
    if (!open) {
      if (label) label.textContent = loadingLabel(progress)
      return
    }
    if (filming && waiting()) {
      screen.classList.add('ready')
      if (label) label.innerHTML = '<kbd>Enter</kbd> to skip'
      cutOpening(beginLanding)
      return
    }
    // Skipped: it is taken away in the dark.
    if (filming && useLanding.getState().phase === 'leaving') return
    if (waiting()) {
      screen.classList.add('ready')
      if (begin) begin.hidden = false
      begin?.focus()
      return
    }
    unsubscribe()
    unsubscribeLanding()
    window.removeEventListener('keydown', holdKeys, true)
    if (filming) {
      // A cut, from one shot to the next.
      closeOpening()
      screen.remove()
      return
    }
    screen.classList.add('done')
    // Longer than the fade in index.html. A timer, since transitionend never comes with motion reduced.
    window.setTimeout(() => screen.remove(), 800)
  }
  const unsubscribe = useLoading.subscribe(show)
  const unsubscribeLanding = useLanding.subscribe(show)
  show()
}

/** The player wants to get on with it, and the game is ready to. */
export function skipOpening() {
  fadeOpening()
  leaveLanding()
}
