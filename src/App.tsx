import { useEffect, useState } from 'react'
import { installSound } from './audio/engine.ts'
import { AutoLandPrompt } from './scene/AutoLandPrompt.tsx'
import { Boundary } from './scene/Boundary.tsx'
import { Ending } from './scene/Ending.tsx'
import { isEnded } from './game/campaign.ts'
import { endingStarts } from './game/ending.ts'
import { useCampaign } from './state/campaign.ts'
import { skyTuning } from './config/sky.ts'
import {
  defaultFlightLeva,
  sceneTuning,
  viewConfigFromLeva,
} from './config/tuning.ts'
import { installAutoPause } from './scene/autoPause.ts'
import { installHudToggle, useHudHidden } from './scene/hudHidden.ts'
import { installEscape } from './scene/escape.ts'
import { FlyPrompt, ShutterFlash } from './scene/FlyPrompt.tsx'
import { FpsCounter } from './scene/FpsCounter.tsx'
import { GameCanvas } from './scene/GameCanvas.tsx'
import { Hud } from './scene/Hud.tsx'
import { Menu } from './scene/Menu.tsx'
import { openMenu } from './scene/menu.ts'
import { installPad } from './scene/pad.ts'
import { installPointer, releaseMouse } from './scene/pointer.ts'
import { MissionBoard } from './scene/MissionBoard.tsx'
import { MissionLogWindow } from './scene/MissionLog.tsx'
import { ResourcesWindow } from './scene/Resources.tsx'
import { MapWindow } from './scene/MapWindow.tsx'
import { RoverWorkshop } from './scene/RoverWorkshop.tsx'
import { StormCard } from './scene/StormCard.tsx'
import { SleepPrompt, SleepVeil } from './scene/Sleep.tsx'
import { Pickup } from './scene/Pickup.tsx'
import { DebriefWindow } from './scene/Debrief.tsx'
import { RadarScope } from './scene/RadarScope.tsx'
import { Hint, Updates } from './scene/Updates.tsx'
import { Viewfinder } from './scene/Viewfinder.tsx'
import { LandingScreen } from './scene/LandingScreen.tsx'
import { useLanding } from './scene/landing.ts'
import { useLoading } from './state/loading.ts'
import { useSave } from './state/save.ts'

const view = viewConfigFromLeva(defaultFlightLeva)

export default function App() {
  useSave((state) => state.schemaVersion)
  // The loading screen (index.html) covers the page until then, and a new game opens on Percy's landing.
  // The HUD waits too, so its messages are not timed out unseen.
  const landed = useLanding((state) => state.phase === 'done')
  const loaded = useLoading((state) => state.open) && landed
  // After the opening scene the HUD fades in. The class goes again, or it would hold back animations of the HUD's own.
  const [arriving, setArriving] = useState(!landed)
  useEffect(() => {
    if (!landed || !arriving) return
    const timer = window.setTimeout(() => setArriving(false), 1500)
    return () => window.clearTimeout(timer)
  }, [landed, arriving])
  useEffect(() => installSound(), [])
  useEffect(() => installPointer(), [])
  useEffect(() => installPad(), [])
  useEffect(() => installAutoPause(), [])
  useEffect(() => installHudToggle(), [])
  const bare = useHudHidden((state) => state.on)
  // Escape with nothing open opens the menu.
  useEffect(() => installEscape(() => openMenu()), [])
  // The last mission done: the ending plays once, over everything, then back to the menu.
  const [ending, setEnding] = useState(false)
  useEffect(() => {
    let was = isEnded(useCampaign.getState().live)
    return useCampaign.subscribe((state) => {
      const now = isEnded(state.live)
      if (endingStarts(was, now)) {
        releaseMouse()
        setEnding(true)
      }
      was = now
    })
  }, [])

  if (ending) {
    return (
      <main className="app">
        <Ending
          forceWebGL={sceneTuning.forceWebGL}
          onDone={() => {
            setEnding(false)
            openMenu()
          }}
        />
      </main>
    )
  }

  return (
    <main className={`app${arriving ? ' arriving' : ''}${bare ? ' bare' : ''}`}>
      <GameCanvas
        background={skyTuning.horizon}
        groundColor="#ffffff"
        forceWebGL={sceneTuning.forceWebGL}
        view={view}
      />
      <LandingScreen />
      {loaded ? (
        <>
          <SleepVeil />
          <Viewfinder />
          <ShutterFlash />
          <div className="top-centre">
            <StormCard />
            <SleepPrompt />
            <AutoLandPrompt />
            <FlyPrompt />
            <RadarScope />
          </div>
          <Hud />
          <div className="side">
            <Menu />
            <MissionBoard />
          </div>
          <RoverWorkshop />
          <ResourcesWindow />
          <MissionLogWindow />
          <MapWindow />
          <DebriefWindow />
          <Updates />
          <Pickup />
          <Hint />
          <Boundary />
          <FpsCounter />
        </>
      ) : null}
    </main>
  )
}
