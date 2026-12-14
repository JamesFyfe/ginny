import { Canvas } from '@react-three/fiber'
import { PCFShadowMap } from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { cameraTuning, sceneTuning, type FlightViewConfig } from '../config/tuning.ts'
import { rendererBackendName } from './backend.ts'
import { FlightWorld } from './FlightWorld.tsx'
import { useFlightHud } from './hud.ts'

type GameCanvasProps = {
  background: string
  groundColor: string
  forceWebGL: boolean
  view: FlightViewConfig
}

export function GameCanvas({ background, groundColor, forceWebGL, view }: GameCanvasProps) {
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
      <color key={`sky-${background}`} attach="background" args={[background]} />
      <fog
        key={`fog-${background}`}
        attach="fog"
        args={[background, sceneTuning.fogNear, sceneTuning.fogFar]}
      />
      <ambientLight intensity={sceneTuning.ambientIntensity} />
      <directionalLight position={[320, 210, 140]} intensity={sceneTuning.sunIntensity} />
      <directionalLight position={[-90, 50, -40]} intensity={sceneTuning.fillIntensity} />
      <FlightWorld groundColor={groundColor} view={view} />
    </Canvas>
  )
}
