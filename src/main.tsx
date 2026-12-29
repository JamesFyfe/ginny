import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installLoadingScreen } from './scene/loadingScreen.ts'
import { startGround } from './scene/spawn.ts'
import { failLoading } from './state/loading.ts'

// The workers get on with the ground and the rocks while a new game waits on Begin.
startGround()

/** Builds the game behind the loading screen (src/boot.ts). */
export function start() {
  installLoadingScreen()
  createRoot(document.getElementById('root')!, {
    // A model that will not load ends up here and takes the whole page with it.
    onUncaughtError: (error) => {
      reportError(error)
      failLoading()
    },
  }).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
