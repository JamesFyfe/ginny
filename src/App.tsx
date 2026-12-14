import { useControls } from 'leva'
import { sceneTuning } from './config/tuning.ts'
import { GameCanvas } from './scene/GameCanvas.tsx'
import { useSave } from './state/save.ts'

export default function App() {
  useSave((state) => state.schemaVersion)

  const { background, groundColor, cameraHeight, forceWebGL } = useControls('Scene', {
    background: { value: sceneTuning.background, label: 'Sky' },
    groundColor: { value: sceneTuning.groundColor, label: 'Ground' },
    cameraHeight: {
      value: sceneTuning.cameraHeight,
      min: sceneTuning.cameraHeightMin,
      max: sceneTuning.cameraHeightMax,
      step: 0.5,
      label: 'Height',
    },
    forceWebGL: {
      value: sceneTuning.forceWebGL,
      label: 'WebGL',
    },
  })

  return (
    <main className="app">
      <GameCanvas
        background={background}
        groundColor={groundColor}
        cameraHeight={cameraHeight}
        forceWebGL={forceWebGL}
      />
    </main>
  )
}
