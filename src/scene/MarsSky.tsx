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
import { exposureTuning, ginnyShadowTuning, percyShadowMap, percyShadowTuning, qualityPresets, shadowLayers, terrainShadowTuning } from '../config/graphics.ts'
import { shadowTuning } from '../config/sky.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { skyAt } from '../game/time.ts'
import { terrainHeight } from '../game/terrain.ts'
import { currentStorm } from '../game/campaign.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGraphics } from '../state/graphics.ts'
import { useLoading } from '../state/loading.ts'
import { airNow } from './air.ts'
import { landingLive } from './landing.ts'
import { cloudDrift } from './clouds.ts'
import { starChartOverlay } from './filterOverlay.ts'
import { caveLamp } from './basalt.ts'
import { cameraDetached, freeFlyTuning, useFreeFly } from './freeFly.ts'
import { useFlightHud } from './hud.ts'
import { fallLight } from './meteoriteLight.ts'
import { createMeteors } from './meteors.ts'
import { createMilkyWay } from './milkyWay.ts'
import { paintReach, skyFog } from './mountains.ts'
import { skyLift } from './photoShade.ts'
import { recordingNow } from './recording.ts'
import { roverLive } from './roverRig.ts'
import { paintSky, skyDome, skyEnvironment, skyUniforms } from './skyNodes.ts'
import { createSkyBodies } from './skyBodies.ts'
import { createStarChart } from './starChart.ts'
import { createStars, starRotation, starZoom } from './stars.ts'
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
  const chart = useMemo(() => createStarChart(skyRadius), [])
  const bodies = useMemo(() => createSkyBodies(skyRadius), [])
  const meteors = useMemo(() => createMeteors(skyRadius), [])
  const milkyWay = useMemo(() => createMilkyWay(skyRadius), [])
  const geometry = useMemo(() => new SphereGeometry(skyRadius, skyWidthSegments, skyHeightSegments), [])
  const material = useMemo(() => {
    const next = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false })
    const direction = normalize(positionLocal)
    next.colorNode = skyDome(direction, milkyWay.light(direction)).mul(skyLift())
    return next
  }, [milkyWay])

  useEffect(() => {
    starChartOverlay.group = chart.group
    return () => {
      if (starChartOverlay.group === chart.group) starChartOverlay.group = null
      chart.dispose()
    }
  }, [chart])

  useEffect(
    () => () => {
      stars.geometry.dispose()
      stars.material.dispose()
      stars.dispose()
      bodies.dispose()
      meteors.dispose()
      geometry.dispose()
      material.dispose()
      milkyWay.dispose()
    },
    [bodies, geometry, material, meteors, milkyWay, stars],
  )

  useFrame(({ camera, size, viewport }) => {
    mesh.current?.position.copy(camera.position)
    const seconds = useCampaign.getState().live.absSeconds
    starRotation(seconds, stars.rotation)
    // The names and lines are Ginny's camera's, at night.
    const hud = useFlightHud.getState()
    chart.group.visible = hud.cameraMode === 'drone' && !hud.crashed && skyUniforms.stars.value > 0.01 && !cameraDetached() && !recordingNow()
    if (chart.group.visible) chart.update(seconds, stars.rotation, size, camera)
    starZoom.value = hud.cameraMode === 'drone' ? Math.max(1, hud.cameraZoom) : 1
    milkyWay.update(stars.rotation, size, viewport.dpr, starZoom.value)
    bodies.update(seconds)
    meteors.update()
    cloudDrift.value = seconds * 0.00014
  })

  return (
    <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={-2}>
      <primitive object={milkyWay.stars} />
      <primitive object={stars} />
      <primitive object={chart.group} />
      <primitive object={bodies.group} />
      <primitive object={meteors.mesh} />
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

/** The sun's light at noon, which the fireball's is a share of. */
const noonSun = skyAt(timeTuning.solSeconds / 2, timeTuning).sunIntensity
const sunTarget = new Vector3()
const sunDirection = new Vector3()
const groundUnder = new Vector3()
const ginnyMiddle = new Vector3()
const percyMiddle = new Vector3()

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

  // Fine maps for Ginny and Percy, and with Quality a far map of the terrain alone, so ridges and canyon walls cast long shadows.
  const shadows = useRef<SunShadowNode | null>(null)
  useEffect(() => {
    const light = sun.current
    if (!light) return
    const mapSize = preset.terrainShadowMapSize
    const node = new SunShadowNode(light, shadowLayers, ginnyShadowTuning, percyShadowMap(), mapSize ? { ...terrainShadowTuning, mapSize } : null)
    light.shadow.shadowNode = node
    shadows.current = node
    rebuildMaterials(scene)
    return () => {
      shadows.current = null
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
    caveLamp.value = freeFly ? freeFlyTuning.caveLight : 0
    if (storm) {
      const air = airNow(storm)
      skyUniforms.stormDrift.value.x += air.x * dt * 0.006
      skyUniforms.stormDrift.value.y += air.z * dt * 0.006
    }
    const fogNear = freeFly ? freeFlyTuning.fogNear : grade.fogNear
    const fogFar = freeFly ? freeFlyTuning.fogFar : grade.fogFar
    paintSky(grade, fogNear, fogFar)
    const reach = paintReach(fogFar)
    color.set(grade.zenith)
    if (scene.background instanceof Color) scene.background.copy(color)
    // Kept for the terrain streamer, which hides chunks past where any ground shows.
    if (scene.fog instanceof Fog) {
      scene.fog.color.set(grade.horizon)
      scene.fog.near = fogNear
      scene.fog.far = reach
    }
    scene.environmentIntensity = grade.skyLight * exposureTuning.environmentIntensity
    if (typeof document !== 'undefined') document.body.style.background = grade.horizon

    const sunLight = sun.current
    if (sunLight) {
      // The meteorite's fireball borrows it at night (meteoriteLight.ts).
      const fall = grade.sunIntensity > 0 ? null : fallLight(live, camera.position)
      if (fall) sunLight.color.copy(fall.color)
      else sunLight.color.set(grade.sun)
      sunLight.intensity = fall ? fall.intensity * noonSun : grade.sunIntensity
      const ground = followSunShadow(sunLight, target, camera.position, fall ? fall.toward : grade.direction, preset.shadowMapSize)
      const maps = shadows.current
      if (maps) maps.shine(sunLight.intensity > 0)
      if (maps && sunLight.intensity > 0) {
        groundUnder.set(camera.position.x, ground, camera.position.z)
        // While loading, its shaders may not be there yet (backgroundCompile.ts): again each frame, so it is whole.
        maps.follow(groundUnder, sunDirection, terrainShadowTuning.moveBy, terrainShadowTuning.turnBy, !useLoading.getState().open)
        const { craft, percy } = roverLive
        ginnyMiddle.set(craft.x, craft.y + ginnyShadowTuning.middle, craft.z)
        const height = Math.max(0, craft.y - terrainHeight(craft.x, craft.z, terrainTuning))
        const drop = (height + shadowTuning.groundDrop) / Math.max(shadowTuning.lowSun, sunDirection.y)
        maps.ginny.follow(ginnyMiddle, sunDirection, useFlightHud.getState().crashed ? ginnyShadowTuning.brokenHalfSize : ginnyShadowTuning.halfSize, drop)
        // In the opening scene Percy is in the air, under the skycrane: one box for the two.
        const air = landingLive.shadow
        const halfSize = air?.halfSize ?? percyShadowTuning.halfSize
        const over = air?.height ?? percyShadowTuning.middle
        if (air) percyMiddle.copy(air)
        else percyMiddle.set(percy.x, percy.y + percyShadowTuning.middle, percy.z)
        // How much of the screen's height Percy takes, by distance and zoom.
        const share = (halfSize * camera.projectionMatrix.elements[5]) / Math.max(1, percyMiddle.distanceTo(camera.position))
        if (share < percyShadowTuning.leastShare) maps.percy.rest()
        else maps.percy.follow(percyMiddle, sunDirection, halfSize, (over + shadowTuning.groundDrop) / Math.max(shadowTuning.lowSun, sunDirection.y))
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
  const sunUp = Math.max(shadowTuning.lowSun, sunDirection.y)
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
