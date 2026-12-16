import { Canvas } from '@react-three/fiber'
import { PCFShadowMap } from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { skyTuning, skyZenith } from '../config/sky.ts'
import { cameraTuning, type FlightViewConfig } from '../config/tuning.ts'
import { rendererBackendName } from './backend.ts'
import { FlightWorld } from './FlightWorld.tsx'
import { Horizon } from './Horizon.tsx'
import { useFlightHud } from './hud.ts'
import { MarsSky, SolLight, SunDisc } from './MarsSky.tsx'

type GameCanvasProps = {
  background: string
  groundColor: string
  forceWebGL: boolean
  view: FlightViewConfig
}

export function GameCanvas({ background, groundColor, forceWebGL, view }: GameCanvasProps) {
  const zenith = skyZenith(background)

  return (
    <Canvas
      key={forceWebGL ? 'webgl' : 'auto'}
      flat
      dpr={[1, 2]}
      shadows={{ enabled: false, type: PCFShadowMap }}
      camera={{
        fov: cameraTuning.fov,
        near: cameraTuning.near,
        far: cameraTuning.far,
        position: [0, cameraTuning.chaseHeight, cameraTuning.chaseDistance],
      }}
      gl={async (props) => {
        const renderer = new WebGPURenderer({
          canvas: props.canvas as HTMLCanvasElement,
          antialias: true,
          alpha: props.alpha,
          powerPreference: props.powerPreference === 'default' ? undefined : props.powerPreference,
          forceWebGL,
        })
        await renderer.init()
        return renderer
      }}
      onCreated={({ gl }) => {
        useFlightHud.setState({ backend: rendererBackendName(gl) })
      }}
    >
      <color key={`sky-${zenith}`} attach="background" args={[zenith]} />
      <fog
        key={`fog-${background}`}
        attach="fog"
        args={[background, skyTuning.fogNear, skyTuning.fogFar]}
      />
      <SolLight dayHorizon={background} />
      <MarsSky dayHorizon={background} />
      <Horizon dayHorizon={background} />
      <SunDisc />
      <FlightWorld groundColor={groundColor} view={view} />
    </Canvas>
  )
}
