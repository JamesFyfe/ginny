import { useControls } from 'leva'
import { skyTuning } from './config/sky.ts'
import {
  defaultFlightLeva,
  sceneTuning,
  viewConfigFromLeva,
} from './config/tuning.ts'
import { GameCanvas } from './scene/GameCanvas.tsx'
import { Hud } from './scene/Hud.tsx'
import { useSave } from './state/save.ts'

export default function App() {
  useSave((state) => state.schemaVersion)

  const { background, groundColor, forceWebGL } = useControls('Scene', {
    background: { value: skyTuning.horizon, label: 'Sky' },
    groundColor: { value: '#ffffff', label: 'Ground' },
    forceWebGL: {
      value: sceneTuning.forceWebGL,
      label: 'WebGL',
    },
  })

  const flightPanel = useControls('Flight', {
    maxTiltDeg: {
      value: defaultFlightLeva.maxTiltDeg,
      min: 6,
      max: 70,
      step: 0.5,
      label: 'Max tilt',
    },
    rotorTau: {
      value: defaultFlightLeva.rotorTau,
      min: 0.15,
      max: 1.5,
      step: 0.05,
      label: 'Rotor lag',
    },
    thrustToWeight: {
      value: defaultFlightLeva.thrustToWeight,
      min: 1.15,
      max: 2.2,
      step: 0.05,
      label: 'Thrust',
    },
    groundEffect: {
      value: defaultFlightLeva.groundEffect,
      min: 0,
      max: 0.5,
      step: 0.01,
      label: 'Ground effect',
    },
    wind: {
      value: defaultFlightLeva.wind,
      min: 0,
      max: 0.15,
      step: 0.005,
      label: 'Wind',
    },
    hardVertical: {
      value: defaultFlightLeva.hardVertical,
      min: 0.4,
      max: 4,
      step: 0.1,
      label: 'Land sink',
    },
    hardSlide: {
      value: defaultFlightLeva.hardSlide,
      min: 0.5,
      max: 8,
      step: 0.1,
      label: 'Land slide',
    },
    hardTiltDeg: {
      value: defaultFlightLeva.hardTiltDeg,
      min: 4,
      max: 25,
      step: 0.5,
      label: 'Tilt warn',
    },
  })

  const cameraPanel = useControls('Camera', {
    chaseDistance: {
      value: defaultFlightLeva.chaseDistance,
      min: 2,
      max: 14,
      step: 0.1,
      label: 'Distance',
    },
    chaseHeight: {
      value: defaultFlightLeva.chaseHeight,
      min: 0.4,
      max: 8,
      step: 0.1,
      label: 'Height',
    },
  })

  return (
    <main className="app">
      <GameCanvas
        background={background}
        groundColor={groundColor}
        forceWebGL={forceWebGL}
        view={viewConfigFromLeva({ ...flightPanel, ...cameraPanel })}
      />
      <Hud />
    </main>
  )
}
