import { loadingLabel, loadingShare, useLoading } from '../state/loading.ts'

/**
 * Drives the loading screen. Its markup and styles are in index.html, so it is up
 * before any of the game's code has arrived; it fades and is removed once
 * everything in src/state/loading.ts is ready.
 */
export function installLoadingScreen() {
  const screen = document.getElementById('loading')
  if (!screen) return
  const bar = screen.querySelector<HTMLElement>('.loading-bar')
  const fill = screen.querySelector<HTMLElement>('.loading-fill')
  const label = screen.querySelector<HTMLElement>('.loading-label')
  const reload = screen.querySelector<HTMLButtonElement>('.loading-reload')
  reload?.addEventListener('click', () => window.location.reload())

  // Keys fly the craft and open windows; none of that until there is something to see.
  // Browser shortcuts still work, and so do Tab and Enter for the reload button.
  const holdKeys = (event: KeyboardEvent) => {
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
    unsubscribe()
    window.removeEventListener('keydown', holdKeys, true)
    screen.classList.add('done')
    // Longer than the fade in index.html. A timer, since transitionend never comes with motion reduced.
    window.setTimeout(() => screen.remove(), 800)
  }
  const unsubscribe = useLoading.subscribe(show)
  show()
}
