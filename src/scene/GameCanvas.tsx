import { Canvas } from '@react-three/fiber'
import { PCFShadowMap } from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { qualityPresets, shadowLayers } from '../config/graphics.ts'
import { skyTuning, skyZenith } from '../config/sky.ts'
import { useGraphics } from '../state/graphics.ts'
import { failLoading, reportLoading } from '../state/loading.ts'
import { cameraTuning, type FlightViewConfig } from '../config/tuning.ts'
import { compileInBackground } from './backgroundCompile.ts'
import { rendererBackendName } from './backend.ts'
import { FirstFrames } from './FirstFrames.tsx'
import { FlightWorld } from './FlightWorld.tsx'
import { Horizon } from './Horizon.tsx'
import { useFlightHud } from './hud.ts'
import { MarsSky, SkyEnvironment, SolLight } from './MarsSky.tsx'
import { ClipRecorder } from './ClipRecorder.tsx'
import { PhotoCapture } from './PhotoCapture.tsx'
import { PostEffects } from './PostEffects.tsx'

type GameCanvasProps = {
  background: string
  groundColor: string
  forceWebGL: boolean
  view: FlightViewConfig
}

export function GameCanvas({ background, groundColor, forceWebGL, view }: GameCanvasProps) {
  const zenith = skyZenith(background)
  const quality = useGraphics((state) => state.quality)
  const preset = qualityPresets[quality]

  return (
    <Canvas
      key={forceWebGL ? 'webgl' : 'auto'}
      flat
      dpr={[1, preset.maxDpr]}
      shadows={{ enabled: true, type: PCFShadowMap }}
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
        try {
          await renderer.init()
        } catch (error) {
          failLoading()
          throw error
        }
        compileInBackground(renderer)
        reportLoading('renderer')
        return renderer
      }}
      onCreated={({ gl, camera }) => {
        // The terrain, Ginny and Percy sit on layers of their own, each drawn by its own shadow map (sunShadowNode.ts).
        camera.layers.enable(shadowLayers.terrain)
        camera.layers.enable(shadowLayers.ginny)
        camera.layers.enable(shadowLayers.percy)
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
      <MarsSky />
      <SkyEnvironment />
      <Horizon dayHorizon={background} />
      <FlightWorld groundColor={groundColor} view={view} />
      <PostEffects key={quality} preset={preset} />
      <PhotoCapture />
      <ClipRecorder />
      <FirstFrames />
    </Canvas>
  )
}
