import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  CanvasTexture,
  Color,
  Fog,
  MathUtils,
  Object3D,
  SphereGeometry,
  Vector3,
  type AmbientLight,
  type DirectionalLight,
  type Mesh,
  type MeshBasicMaterial,
} from 'three'
import { shadowTuning } from '../config/sky.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { SkyGrade } from '../game/time.ts'
import { skyAt, sunAt } from '../game/time.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { freeFlyTuning, useFreeFly } from './freeFly.ts'

const skyRadius = 1800
const skyWidthSegments = 48
const skyHeightSegments = 32
const paleRadians = 0.4
const sunGlowStart = 0.5

/**
 * The visible sun: a small bright disc and a wide soft halo, set inside the sky
 * dome in the light's direction. From Mars the sun is about two thirds the size
 * it looks from Earth; the disc is drawn a little larger so it reads on screen.
 */
const sunLook = {
  distance: 1500,
  /** Angular radius of the disc, radians (about 0.5°). */
  discRadius: 0.0087,
  /** Angular radius of the halo, radians (about 9°). */
  haloRadius: 0.16,
  haloOpacity: 0.55,
  /** Near the horizon the halo turns blue, as Martian sunsets do. */
  lowHalo: '#9cbbe6',
  highHalo: '#fff1dc',
} as const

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
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={-2}>
      <meshBasicMaterial vertexColors side={BackSide} depthWrite={false} fog={false} />
    </mesh>
  )
}

/** The sun disc and halo, always facing the camera. Hidden below the horizon. */
export function SunDisc() {
  const disc = useRef<Mesh>(null)
  const halo = useRef<Mesh>(null)
  const haloMaterial = useRef<MeshBasicMaterial>(null)
  const discMaterial = useRef<MeshBasicMaterial>(null)
  const discMap = useMemo(() => radialTexture([[0, 1], [0.62, 1], [0.8, 0.55], [1, 0]]), [])
  const haloMap = useMemo(() => radialTexture([[0, 0.9], [0.08, 0.5], [0.3, 0.16], [0.65, 0.04], [1, 0]]), [])
  const low = useMemo(() => new Color(sunLook.lowHalo), [])
  const high = useMemo(() => new Color(sunLook.highHalo), [])

  useEffect(
    () => () => {
      discMap?.dispose()
      haloMap?.dispose()
    },
    [discMap, haloMap],
  )

  useFrame(({ camera }) => {
    const sun = sunAt(useCampaign.getState().live.absSeconds, timeTuning)
    const show = MathUtils.smoothstep(sun.elevation, -0.035, 0.015)
    const blue = 1 - MathUtils.smoothstep(sun.elevation, 0.03, 0.3)
    for (const node of [disc.current, halo.current]) {
      if (!node) continue
      node.visible = show > 0
      node.position.set(
        camera.position.x + sun.direction.x * sunLook.distance,
        camera.position.y + sun.direction.y * sunLook.distance,
        camera.position.z + sun.direction.z * sunLook.distance,
      )
      node.quaternion.copy(camera.quaternion)
    }
    if (discMaterial.current) discMaterial.current.opacity = show
    if (haloMaterial.current) {
      haloMaterial.current.opacity = show * sunLook.haloOpacity
      haloMaterial.current.color.copy(high).lerp(low, blue)
    }
  })

  const discSize = 2 * sunLook.distance * Math.tan(sunLook.discRadius) * 1.25
  const haloSize = 2 * sunLook.distance * Math.tan(sunLook.haloRadius)
  return (
    <>
      <mesh ref={halo} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[haloSize, haloSize]} />
        <meshBasicMaterial
          ref={haloMaterial}
          map={haloMap}
          transparent
          blending={AdditiveBlending}
          depthWrite={false}
          fog={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={disc} frustumCulled={false} renderOrder={2}>
        <planeGeometry args={[discSize, discSize]} />
        <meshBasicMaterial ref={discMaterial} map={discMap} color="#fffaf2" transparent depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
    </>
  )
}

/** White with alpha falling off from the middle, through [radius 0..1, alpha] stops. */
function radialTexture(stops: readonly (readonly [number, number])[]): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(255,255,255,${alpha})`)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  return new CanvasTexture(canvas)
}

const sunTarget = new Vector3()
const sunDirection = new Vector3()

export function SolLight({ dayHorizon }: SkyProps) {
  const sun = useRef<DirectionalLight>(null)
  const fill = useRef<DirectionalLight>(null)
  const ambient = useRef<AmbientLight>(null)
  const target = useMemo(() => {
    const node = new Object3D()
    node.name = 'sun_target'
    return node
  }, [])
  const horizon = useMemo(() => new Color(), [])
  const sunColor = useMemo(() => new Color(), [])
  const ambientColor = useMemo(() => new Color(), [])
  const fillColor = useMemo(() => new Color(), [])

  useFrame(({ scene, camera }) => {
    const grade = skyAt(useCampaign.getState().live.absSeconds, timeTuning, dayHorizon)
    horizon.set(grade.horizon)
    if (scene.background instanceof Color) scene.background.copy(horizon)
    if (scene.fog instanceof Fog) {
      scene.fog.color.copy(horizon)
      const freeFly = useFreeFly.getState().on
      scene.fog.near = freeFly ? freeFlyTuning.fogNear : grade.fogNear
      scene.fog.far = freeFly ? freeFlyTuning.fogFar : grade.fogFar
    }
    if (typeof document !== 'undefined') document.body.style.background = grade.horizon

    const sunLight = sun.current
    if (sunLight) {
      sunColor.set(grade.sun)
      sunLight.color.copy(sunColor)
      sunLight.intensity = grade.sunIntensity
      sunLight.castShadow = grade.sunIntensity > 0.02
      followSunShadow(sunLight, target, camera.position, grade.direction)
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
      <primitive object={target} />
      <directionalLight ref={sun} castShadow target={target} />
      <directionalLight ref={fill} castShadow={false} />
    </>
  )
}

/** Keep the sun's direction, and slide its shadow frustum with the camera. */
function followSunShadow(
  sunLight: DirectionalLight,
  target: Object3D,
  camera: Vector3,
  direction: { x: number; y: number; z: number },
) {
  sunDirection.set(direction.x, direction.y, direction.z).normalize()
  const ground = terrainHeight(camera.x, camera.z, terrainTuning)
  const altitude = Math.max(0, camera.y - ground)
  const sunUp = Math.max(0.14, sunDirection.y)
  const reach = altitude / sunUp
  const extent = Math.min(shadowTuning.maxExtent, shadowTuning.extent + altitude * shadowTuning.extentPerMetre)
  // Sit the frustum between the camera and where a high shadow lands.
  sunTarget.set(camera.x, ground, camera.z)
  sunTarget.addScaledVector(sunDirection, -reach * 0.35)
  const texel = (extent * 2) / shadowTuning.mapSize
  sunTarget.x = Math.round(sunTarget.x / texel) * texel
  sunTarget.z = Math.round(sunTarget.z / texel) * texel
  target.position.copy(sunTarget)
  target.updateMatrixWorld()
  sunLight.position.copy(sunTarget).addScaledVector(sunDirection, shadowTuning.lightDistance)
  sunLight.updateMatrixWorld()
  const shadow = sunLight.shadow
  if (shadow.mapSize.x !== shadowTuning.mapSize) shadow.mapSize.set(shadowTuning.mapSize, shadowTuning.mapSize)
  shadow.bias = shadowTuning.bias
  shadow.normalBias = shadowTuning.normalBias
  shadow.radius = shadowTuning.radius
  const shadowCam = shadow.camera
  shadowCam.left = -extent
  shadowCam.right = extent
  shadowCam.top = extent
  shadowCam.bottom = -extent
  shadowCam.near = shadowTuning.near
  shadowCam.far = shadowTuning.far + altitude
  shadowCam.updateProjectionMatrix()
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
