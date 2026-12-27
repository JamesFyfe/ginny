import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installLoadingScreen } from './scene/loadingScreen.ts'
import { startGround } from './scene/spawn.ts'
import { failLoading } from './state/loading.ts'

installLoadingScreen()
startGround()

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
