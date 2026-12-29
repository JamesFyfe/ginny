/**
 * The first code to run, small so it comes quickly. A saved game loads at once. A new one offers Begin
 * and plays the opening scene's video over the loading. The game's files download meanwhile, but
 * building the scene waits for the video to be under way: it holds the page still, and a click on
 * Begin would go unanswered.
 */
import { startBar } from './scene/loadingBar.ts'
import { openingPlaying, playOpening } from './scene/openingVideo.ts'
import { isNewGame } from './state/newGame.ts'

const game = import('./main.tsx')
if (isNewGame()) await playOpening()
startBar()
try {
  ;(await game).start()
} catch (error) {
  reportError(error)
  const screen = document.getElementById('loading')
  const label = screen?.querySelector('.loading-label')
  const reload = screen?.querySelector<HTMLButtonElement>('.loading-reload')
  if (openingPlaying()) screen?.classList.remove('filming')
  screen?.classList.add('failed')
  if (label) label.textContent = 'Ginny could not be loaded. Check your connection and try again.'
  if (reload) {
    reload.hidden = false
    reload.addEventListener('click', () => window.location.reload())
  }
}
