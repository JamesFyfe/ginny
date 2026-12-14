import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  BufferAttribute,
  Color,
  MathUtils,
  SphereGeometry,
  Vector3,
  type Mesh,
} from 'three'
import { skyTuning } from '../config/sky.ts'

const skyRadius = 1800
const skyWidthSegments = 48
const skyHeightSegments = 32
const paleRadians = 0.4
const sunGlowStart = 0.5

type MarsSkyProps = {
  horizon: string
}

export function MarsSky({ horizon }: MarsSkyProps) {
  const mesh = useRef<Mesh>(null)
  const geometry = useMemo(() => buildSkyGeometry(horizon), [horizon])

  useEffect(() => {
    return () => geometry.dispose()
  }, [geometry])

  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position)
  })

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false}>
      <meshBasicMaterial vertexColors side={BackSide} depthWrite={false} fog={false} />
    </mesh>
  )
}

function buildSkyGeometry(horizon: string): SphereGeometry {
  const geometry = new SphereGeometry(skyRadius, skyWidthSegments, skyHeightSegments)
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  const horizonColor = new Color(horizon)
  const sunColor = new Color(skyTuning.sun)
  const white = new Color('#ffffff')
  const black = new Color('#000000')
  const sunDirection = new Vector3(
    skyTuning.sunPosition[0],
    skyTuning.sunPosition[1],
    skyTuning.sunPosition[2],
  ).normalize()
  const direction = new Vector3()
  const color = new Color()

  for (let index = 0; index < position.count; index += 1) {
    direction.fromBufferAttribute(position, index)
    direction.normalize()
    const elevation = Math.asin(MathUtils.clamp(direction.y, -1, 1))
    color.copy(horizonColor)
    if (elevation > 0) {
      const lift = MathUtils.smoothstep(elevation, 0, paleRadians)
      color.lerp(white, skyTuning.zenithLift * lift)
      const glow = MathUtils.smoothstep(direction.dot(sunDirection), sunGlowStart, 1) * skyTuning.sunGlow
      color.lerp(sunColor, glow)
    } else if (elevation < 0) {
      color.lerp(black, skyTuning.belowDarken)
    }
    colors[index * 3] = color.r
    colors[index * 3 + 1] = color.g
    colors[index * 3 + 2] = color.b
  }

  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}
