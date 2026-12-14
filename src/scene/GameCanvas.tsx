import { useLayoutEffect, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { PCFShadowMap } from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { sceneTuning } from '../config/tuning.ts'
import { rendererBackendName, type RendererBackendName } from './backend.ts'
import { EmptyScene } from './EmptyScene.tsx'

type GameCanvasProps = {
  background: string
  groundColor: string
  cameraHeight: number
  forceWebGL: boolean
}

type BackendLabel = RendererBackendName | 'starting'

export function GameCanvas({
  background,
  groundColor,
  cameraHeight,
  forceWebGL,
}: GameCanvasProps) {
  const [reading, setReading] = useState<{
    forceWebGL: boolean
    name: RendererBackendName
  } | null>(null)
  const backend: BackendLabel =
    reading?.forceWebGL === forceWebGL ? reading.name : 'starting'

  return (
    <>
      <Canvas
        key={forceWebGL ? 'webgl' : 'auto'}
        flat
        dpr={[1, 2]}
        shadows={{ enabled: false, type: PCFShadowMap }}
        camera={{
          fov: sceneTuning.cameraFov,
          near: sceneTuning.cameraNear,
          far: sceneTuning.cameraFar,
          position: [0, cameraHeight, sceneTuning.cameraDistance],
        }}
        gl={async (props) => {
          const renderer = new WebGPURenderer({
            canvas: props.canvas as HTMLCanvasElement,
            antialias: true,
            alpha: props.alpha,
            powerPreference:
              props.powerPreference === 'default' ? undefined : props.powerPreference,
            forceWebGL,
          })
          await renderer.init()
          return renderer
        }}
        onCreated={({ gl }) => {
          setReading({ forceWebGL, name: rendererBackendName(gl) })
        }}
      >
        <color key={background} attach="background" args={[background]} />
        <ambientLight intensity={sceneTuning.ambientIntensity} />
        <directionalLight
          position={[12, 18, 6]}
          intensity={sceneTuning.sunIntensity}
        />
        <TunedCamera height={cameraHeight} />
        <EmptyScene groundColor={groundColor} />
      </Canvas>
      <div className="hud">
        <strong>Ginny</strong>
        <span>{backend === 'starting' ? 'Starting renderer…' : backend}</span>
      </div>
    </>
  )
}

function TunedCamera({ height }: { height: number }) {
  const camera = useThree((state) => state.camera)

  useLayoutEffect(() => {
    camera.position.set(0, height, sceneTuning.cameraDistance)
    camera.lookAt(0, 0, 0)
  }, [camera, height])

  return null
}
