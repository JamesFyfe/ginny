import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  BufferAttribute,
  Color,
  Fog,
  MathUtils,
  SphereGeometry,
  Vector3,
  type AmbientLight,
  type DirectionalLight,
  type Mesh,
} from 'three'
import { timeTuning } from '../config/time.ts'
import type { SkyGrade } from '../game/time.ts'
import { skyAt } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'

const skyRadius = 1800
const skyWidthSegments = 48
const skyHeightSegments = 32
const paleRadians = 0.4
const sunGlowStart = 0.5

type SkyProps = {
  dayHorizon: string
}

export function MarsSky({ dayHorizon }: SkyProps) {
  const mesh = useRef<Mesh>(null)
  const geometry = useMemo(() => {
    const built = new SphereGeometry(skyRadius, skyWidthSegments, skyHeightSegments)
    const position = built.attributes.position
    built.setAttribute('color', new BufferAttribute(new Float32Array(position.count * 3), 3))
    return built
  }, [])
  const scratch = useMemo(() => new SkyPaint(), [])

  useEffect(() => {
    return () => geometry.dispose()
  }, [geometry])

  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position)
    const grade = skyAt(useCampaign.getState().live.absSeconds, timeTuning, dayHorizon)
    scratch.paint(geometry, grade)
  })

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false}>
      <meshBasicMaterial vertexColors side={BackSide} depthWrite={false} fog={false} />
    </mesh>
  )
}

export function SolLight({ dayHorizon }: SkyProps) {
  const sun = useRef<DirectionalLight>(null)
  const fill = useRef<DirectionalLight>(null)
  const ambient = useRef<AmbientLight>(null)
  const horizon = useMemo(() => new Color(), [])
  const sunColor = useMemo(() => new Color(), [])
  const ambientColor = useMemo(() => new Color(), [])
  const fillColor = useMemo(() => new Color(), [])

  useFrame(({ scene }) => {
    const grade = skyAt(useCampaign.getState().live.absSeconds, timeTuning, dayHorizon)
    horizon.set(grade.horizon)
    if (scene.background instanceof Color) scene.background.copy(horizon)
    if (scene.fog instanceof Fog) {
      scene.fog.color.copy(horizon)
      scene.fog.near = grade.fogNear
      scene.fog.far = grade.fogFar
    }
    if (typeof document !== 'undefined') document.body.style.background = grade.horizon

    const sunLight = sun.current
    if (sunLight) {
      sunColor.set(grade.sun)
      sunLight.color.copy(sunColor)
      sunLight.intensity = grade.sunIntensity
      sunLight.position.set(grade.direction.x, grade.direction.y, grade.direction.z).multiplyScalar(80)
    }
    const fillLight = fill.current
    if (fillLight) {
      fillColor.set(grade.fill)
      fillLight.color.copy(fillColor)
      fillLight.intensity = grade.fillIntensity
      fillLight.position.set(-grade.direction.x, Math.abs(grade.direction.y) + 0.35, -grade.direction.z)
    }
    const ambientLight = ambient.current
    if (ambientLight) {
      ambientColor.set(grade.ambient)
      ambientLight.color.copy(ambientColor)
      ambientLight.intensity = grade.ambientIntensity
    }
  })

  return (
    <>
      <ambientLight ref={ambient} />
      <directionalLight ref={sun} castShadow={false} />
      <directionalLight ref={fill} castShadow={false} />
    </>
  )
}

class SkyPaint {
  private readonly horizon = new Color()
  private readonly sun = new Color()
  private readonly white = new Color('#ffffff')
  private readonly black = new Color('#000000')
  private readonly color = new Color()
  private readonly direction = new Vector3()
  private readonly sunDirection = new Vector3()

  paint(geometry: SphereGeometry, grade: SkyGrade) {
    const position = geometry.attributes.position
    const colors = geometry.attributes.color
    if (!colors) return
    this.horizon.set(grade.horizon)
    this.sun.set(grade.sun)
    this.sunDirection.set(grade.direction.x, grade.direction.y, grade.direction.z).normalize()
    for (let index = 0; index < position.count; index += 1) {
      this.direction.fromBufferAttribute(position, index).normalize()
      const elevation = Math.asin(MathUtils.clamp(this.direction.y, -1, 1))
      this.color.copy(this.horizon)
      if (elevation > 0) {
        const lift = MathUtils.smoothstep(elevation, 0, paleRadians)
        this.color.lerp(this.white, grade.zenithLift * lift)
        const glow =
          MathUtils.smoothstep(this.direction.dot(this.sunDirection), sunGlowStart, 1) * grade.sunGlow
        this.color.lerp(this.sun, glow)
      } else if (elevation < 0) {
        this.color.lerp(this.black, grade.belowDarken)
      }
      colors.setXYZ(index, this.color.r, this.color.g, this.color.b)
    }
    colors.needsUpdate = true
  }
}
