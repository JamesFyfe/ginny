import { beginLanding, useLanding } from './landing.ts'
import { captureMouse } from './pointer.ts'
import { loadingLabel, loadingShare, useLoading } from '../state/loading.ts'

/**
 * Drives the loading screen. Its markup and styles are in index.html, so it is up
 * before any of the game's code has arrived; it fades and is removed once
 * everything in src/state/loading.ts is ready. A new game waits here for a click first:
 * the opening scene is loud, and browsers allow no sound before one.
 */
export function installLoadingScreen() {
  const screen = document.getElementById('loading')
  if (!screen) return
  const bar = screen.querySelector<HTMLElement>('.loading-bar')
  const fill = screen.querySelector<HTMLElement>('.loading-fill')
  const label = screen.querySelector<HTMLElement>('.loading-label')
  const reload = screen.querySelector<HTMLButtonElement>('.loading-reload')
  reload?.addEventListener('click', () => window.location.reload())
  const begin = screen.querySelector<HTMLButtonElement>('.loading-begin')
  begin?.addEventListener('click', () => {
    captureMouse()
    beginLanding()
  })
  const waiting = () => useLoading.getState().open && useLanding.getState().phase === 'waiting'

  // Keys fly the craft and open windows; none of that until there is something to see.
  // Browser shortcuts still work, and so do Tab and Enter for the reload button.
  const holdKeys = (event: KeyboardEvent) => {
    // These press Begin.
    if (waiting() && (event.code === 'Enter' || event.code === 'Space')) return
    if (!event.metaKey && !event.ctrlKey && !event.altKey) event.stopImmediatePropagation()
  }
  window.addEventListener('keydown', holdKeys, true)

  const show = () => {
    const { progress, open, failed } = useLoading.getState()
    const share = loadingShare(progress)
    if (fill) fill.style.transform = `scaleX(${share})`
    bar?.setAttribute('aria-valuenow', String(Math.round(share * 100)))
    if (failed) {
      screen.classList.add('failed')
      if (label) label.textContent = 'Ginny could not be loaded. Check your connection and try again.'
      if (reload) reload.hidden = false
      return
    }
    if (label) label.textContent = loadingLabel(progress)
    if (!open) return
    if (waiting()) {
      screen.classList.add('ready')
      if (begin) begin.hidden = false
      begin?.focus()
      return
    }
    unsubscribe()
    unsubscribeLanding()
    window.removeEventListener('keydown', holdKeys, true)
    screen.classList.add('done')
    // Longer than the fade in index.html. A timer, since transitionend never comes with motion reduced.
    window.setTimeout(() => screen.remove(), 800)
  }
  const unsubscribe = useLoading.subscribe(show)
  const unsubscribeLanding = useLanding.subscribe(show)
  show()
}
