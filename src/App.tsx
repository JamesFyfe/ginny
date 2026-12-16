import { useEffect } from 'react'
import { installSound } from './audio/engine.ts'
import { Boundary } from './scene/Boundary.tsx'
import { skyTuning } from './config/sky.ts'
import {
  defaultFlightLeva,
  sceneTuning,
  viewConfigFromLeva,
} from './config/tuning.ts'
import { installEscape } from './scene/escape.ts'
import { FlyPrompt, ShutterFlash } from './scene/FlyPrompt.tsx'
import { FpsCounter } from './scene/FpsCounter.tsx'
import { GameCanvas } from './scene/GameCanvas.tsx'
import { Hud } from './scene/Hud.tsx'
import { Menu } from './scene/Menu.tsx'
import { openMenu } from './scene/menu.ts'
import { installPointer } from './scene/pointer.ts'
import { MissionBoard } from './scene/MissionBoard.tsx'
import { RoverWorkshop } from './scene/RoverWorkshop.tsx'
import { SleepVeil } from './scene/Sleep.tsx'
import { Toast } from './scene/Toast.tsx'
import { Viewfinder } from './scene/Viewfinder.tsx'
import { useSave } from './state/save.ts'

const view = viewConfigFromLeva(defaultFlightLeva)

export default function App() {
  useSave((state) => state.schemaVersion)
  useEffect(() => installSound(), [])
  useEffect(() => installPointer(), [])
  // Escape with nothing open opens the menu.
  useEffect(() => installEscape(() => openMenu()), [])

  return (
    <main className="app">
      <GameCanvas
        background={skyTuning.horizon}
        groundColor="#ffffff"
        forceWebGL={sceneTuning.forceWebGL}
        view={view}
      />
      <SleepVeil />
      <Viewfinder />
      <ShutterFlash />
      <FlyPrompt />
      <Hud />
      <div className="side">
        <Menu />
        <MissionBoard />
      </div>
      <RoverWorkshop />
      <Toast />
      <Boundary />
      <FpsCounter />
    </main>
  )
}
