import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  Color,
  Fog,
  Mesh,
  Object3D,
  Scene,
  SphereGeometry,
  Vector3,
  type AmbientLight,
  type DirectionalLight,
  type Material,
} from 'three'
import { fog, normalize, positionLocal } from 'three/tsl'
import { MeshBasicNodeMaterial, PMREMGenerator, type CubeRenderTarget, type WebGPURenderer } from 'three/webgpu'
import { exposureTuning, qualityPresets, shadowLayers, terrainShadowTuning } from '../config/graphics.ts'
import { shadowTuning } from '../config/sky.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { skyAt } from '../game/time.ts'
import { terrainHeight } from '../game/terrain.ts'
import { currentStorm } from '../game/campaign.ts'
import { airAt } from '../game/storm.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGraphics } from '../state/graphics.ts'
import { cloudDrift } from './clouds.ts'
import { freeFlyTuning, useFreeFly } from './freeFly.ts'
import { paintSky, skyDome, skyEnvironment, skyFog, skyUniforms } from './skyNodes.ts'
import { createSkyBodies } from './skyBodies.ts'
import { createStars, starRotation } from './stars.ts'
import { stormGrade } from './stormSky.ts'
import { SunShadowNode } from './sunShadowNode.ts'

const skyRadius = 1800
const skyWidthSegments = 48
const skyHeightSegments = 32

type SkyProps = {
  dayHorizon: string
}

/** The sky dome round the camera. The colour is worked out per pixel in src/scene/skyNodes.ts. */
export function MarsSky() {
  const mesh = useRef<Mesh>(null)
  const stars = useMemo(() => createStars(skyRadius), [])
  const bodies = useMemo(() => createSkyBodies(skyRadius), [])
  const geometry = useMemo(() => new SphereGeometry(skyRadius, skyWidthSegments, skyHeightSegments), [])
  const material = useMemo(() => {
    const next = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false })
    next.colorNode = skyDome(normalize(positionLocal))
    return next
  }, [])

  useEffect(
    () => () => {
      stars.geometry.dispose()
      stars.material.dispose()
      stars.dispose()
      bodies.dispose()
      geometry.dispose()
      material.dispose()
    },
    [bodies, geometry, material, stars],
  )

  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position)
    const seconds = useCampaign.getState().live.absSeconds
    starRotation(seconds, stars.rotation)
    bodies.update(seconds)
    cloudDrift.value = seconds * 0.00014
  })

  return (
    <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={-2}>
      <primitive object={stars} />
      <primitive object={bodies.group} />
    </mesh>
  )
}

/**
 * The sky's light on everything: a small cube of the sky (no stars, no disc) and
 * the lit ground below it, filtered for image-based lighting. Rebuilt every few
 * seconds as the sun moves; the Graphics setting picks the size and pace.
 */
export function SkyEnvironment() {
  const gl = useThree((state) => state.gl) as unknown as WebGPURenderer
  const scene = useThree((state) => state.scene)
  const quality = useGraphics((state) => state.quality)
  const preset = qualityPresets[quality]
  const bag = useMemo(() => {
    const envScene = new Scene()
    const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false })
    material.colorNode = skyEnvironment(normalize(positionLocal))
    const geometry = new SphereGeometry(10, 32, 16)
    envScene.add(new Mesh(geometry, material))
    return { envScene, material, geometry, generator: null as PMREMGenerator | null, target: null as CubeRenderTarget | null, wait: 0 }
  }, [])

  useEffect(() => {
    // A new size needs a new target.
    bag.target?.dispose()
    bag.target = null
    bag.wait = 0
  }, [bag, preset.environmentSize])

  useEffect(
    () => () => {
      if (scene.environment === bag.target?.texture) scene.environment = null
      bag.target?.dispose()
      bag.generator?.dispose()
      bag.material.dispose()
      bag.geometry.dispose()
    },
    [bag, scene],
  )

  useFrame((_, dt) => {
    bag.wait -= dt
    if (bag.wait > 0) return
    bag.wait = preset.environmentEvery
    if (!gl.hasInitialized?.()) return
    bag.generator ??= new PMREMGenerator(gl)
    const target = bag.generator.fromScene(bag.envScene, 0, 0.1, 100, {
      size: preset.environmentSize,
      renderTarget: bag.target,
    })
    bag.target = target
    if (scene.environment !== target.texture) scene.environment = target.texture
  })

  return null
}

const sunTarget = new Vector3()
const sunDirection = new Vector3()
const groundUnder = new Vector3()

/** The sun, the night floor of light, the haze and the sky uniforms, all from the clock. */
export function SolLight({ dayHorizon }: SkyProps) {
  const sun = useRef<DirectionalLight>(null)
  const ambient = useRef<AmbientLight>(null)
  const scene = useThree((state) => state.scene)
  const quality = useGraphics((state) => state.quality)
  const preset = qualityPresets[quality]
  const target = useMemo(() => {
    const node = new Object3D()
    node.name = 'sun_target'
    return node
  }, [])
  const color = useMemo(() => new Color(), [])

  // The haze takes the sky's colour in each direction.
  useEffect(() => {
    const haze = skyFog()
    scene.fogNode = fog(haze.color, haze.factor)
    return () => {
      scene.fogNode = undefined
    }
  }, [scene])

  // Quality: a far map of the terrain alone, so ridges and canyon walls cast long shadows.
  const terrainShadows = useRef<SunShadowNode | null>(null)
  useEffect(() => {
    const light = sun.current
    if (!light || !preset.terrainShadowMapSize) return
    const node = new SunShadowNode(light, {
      ...terrainShadowTuning,
      mapSize: preset.terrainShadowMapSize,
      layer: shadowLayers.terrain,
      nearLayer: shadowLayers.near,
    })
    light.shadow.shadowNode = node
    terrainShadows.current = node
    rebuildMaterials(scene)
    return () => {
      terrainShadows.current = null
      node.dispose()
      rebuildMaterials(scene)
    }
  }, [preset.terrainShadowMapSize, scene])

  useFrame(({ scene, camera }, dt) => {
    const live = useCampaign.getState().live
    const freeFly = useFreeFly.getState().on
    // Free fly lifts the haze, a storm's included.
    const storm = freeFly ? null : currentStorm(live)
    const grade = stormGrade(skyAt(live.absSeconds, timeTuning, dayHorizon), storm)
    skyUniforms.storm.value = storm?.haze ?? 0
    if (storm) {
      const air = airAt(live.absSeconds, storm)
      skyUniforms.stormDrift.value.x += air.x * dt * 0.006
      skyUniforms.stormDrift.value.y += air.z * dt * 0.006
    }
    const fogNear = freeFly ? freeFlyTuning.fogNear : grade.fogNear
    const fogFar = freeFly ? freeFlyTuning.fogFar : grade.fogFar
    paintSky(grade, fogNear, fogFar)
    color.set(grade.zenith)
    if (scene.background instanceof Color) scene.background.copy(color)
    // Kept for the terrain streamer, which hides chunks past the haze.
    if (scene.fog instanceof Fog) {
      scene.fog.color.set(grade.horizon)
      scene.fog.near = fogNear
      scene.fog.far = fogFar
    }
    scene.environmentIntensity = grade.skyLight * exposureTuning.environmentIntensity
    if (typeof document !== 'undefined') document.body.style.background = grade.horizon

    const sunLight = sun.current
    if (sunLight) {
      sunLight.color.set(grade.sun)
      sunLight.intensity = grade.sunIntensity
      // Left on at night: switching it would rebuild every material at dusk and dawn.
      const ground = followSunShadow(sunLight, target, camera.position, grade.direction, preset.shadowMapSize)
      const far = terrainShadows.current
      if (far) {
        groundUnder.set(camera.position.x, ground, camera.position.z)
        far.follow(groundUnder, sunDirection, terrainShadowTuning.moveBy, terrainShadowTuning.turnBy)
      }
    }
    const ambientLight = ambient.current
    if (ambientLight) {
      ambientLight.color.set(grade.ambient)
      ambientLight.intensity = grade.ambientIntensity
    }
  })

  return (
    <>
      <ambientLight ref={ambient} />
      <primitive object={target} />
      {/* Three builds a light's shadow once: a new kind of shadow needs a new light. */}
      <directionalLight
        key={preset.terrainShadowMapSize ? `terrain-${preset.terrainShadowMapSize}` : 'near'}
        name="sun"
        ref={sun}
        castShadow
        target={target}
      />
    </>
  )
}

/** Shadow setup changed: every material has to be built again with or without it. */
function rebuildMaterials(scene: Scene) {
  scene.traverse((node) => {
    const material = (node as Mesh).material as Material | Material[] | undefined
    if (!material) return
    for (const each of Array.isArray(material) ? material : [material]) each.needsUpdate = true
  })
}

/** Keep the sun's direction, and slide its near shadow frustum with the camera. */
function followSunShadow(
  sunLight: DirectionalLight,
  target: Object3D,
  camera: Vector3,
  direction: { x: number; y: number; z: number },
  mapSize: number,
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
  const texel = (extent * 2) / mapSize
  sunTarget.x = Math.round(sunTarget.x / texel) * texel
  sunTarget.z = Math.round(sunTarget.z / texel) * texel
  target.position.copy(sunTarget)
  target.updateMatrixWorld()
  sunLight.position.copy(sunTarget).addScaledVector(sunDirection, shadowTuning.lightDistance)
  sunLight.updateMatrixWorld()
  const shadow = sunLight.shadow
  if (shadow.mapSize.x !== mapSize) shadow.mapSize.set(mapSize, mapSize)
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
  return ground
}
