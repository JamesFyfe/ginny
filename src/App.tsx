import { skyTuning } from './config/sky.ts'
import {
  defaultFlightLeva,
  sceneTuning,
  viewConfigFromLeva,
} from './config/tuning.ts'
import { GameCanvas } from './scene/GameCanvas.tsx'
import { Hud } from './scene/Hud.tsx'
import { Menu } from './scene/Menu.tsx'
import { MissionBoard } from './scene/MissionBoard.tsx'
import { Toast } from './scene/Toast.tsx'
import { Viewfinder } from './scene/Viewfinder.tsx'
import { useSave } from './state/save.ts'

const view = viewConfigFromLeva(defaultFlightLeva)

export default function App() {
  useSave((state) => state.schemaVersion)

  return (
    <main className="app">
      <GameCanvas
        background={skyTuning.horizon}
        groundColor="#ffffff"
        forceWebGL={sceneTuning.forceWebGL}
        view={view}
      />
      <Viewfinder />
      <Hud />
      <div className="side">
        <Menu />
        <MissionBoard />
      </div>
      <Toast />
    </main>
  )
}
