import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Group, type Vector3 } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { qualityPresets } from '../config/graphics.ts'
import { particleTuning } from '../config/particles.ts'
import { stormLook } from '../config/storm.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { gustTuning } from '../config/wind.ts'
import { currentStorm } from '../game/campaign.ts'
import { devilAirAt } from '../game/dustDevil.ts'
import { gustAt } from '../game/gusts.ts'
import { airAt, dustSpeed } from '../game/storm.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { skyAt } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGraphics } from '../state/graphics.ts'
import { blownSand, blownUniforms, dustClouds } from './blownDust.ts'
import { dustRunWrap, dustUniforms } from './dustNodes.ts'
import { cameraDetached } from './freeFly.ts'
import { useFlightHud } from './hud.ts'
import { emitCount, emitParticle } from './particlePool.ts'
import { roverLive } from './roverRig.ts'
import { createStormCloud } from './stormCloud.ts'
import { dustLight } from './stormSky.ts'

const look = stormLook

/**
 * Dust on the wind. A storm while there is one in sight (src/game/storm.ts): its cloud
 * rolling in, passing over and moving off, with dust and sand streaming past Ginny while
 * she is in it. And the dust a big gust lifts and sweeps along (src/game/gusts.ts). The
 * brown air of the storm itself is the sky's haze (src/scene/stormSky.ts).
 */
export function DustStorm() {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl) as unknown as WebGPURenderer
  const quality = useGraphics((state) => state.quality)
  const { stormWidth, stormHeight } = qualityPresets[quality]
  const cloud = useMemo(() => createStormCloud(stormWidth, stormHeight), [stormWidth, stormHeight])
  useEffect(() => () => cloud.dispose(), [cloud])
  const near = useMemo(() => {
    const clouds = dustClouds()
    const sand = blownSand()
    const group = new Group()
    group.add(clouds, sand)
    return group
  }, [])
  useEffect(
    () => () => {
      for (const mesh of near.children as ReturnType<typeof dustClouds>[]) {
        mesh.geometry.dispose()
        ;(mesh.material as { dispose(): void }).dispose()
      }
    },
    [near],
  )

  const memory = useMemo(() => ({ carry: { value: 0 }, x: 0, z: 0, downwind: 0, age: -1 }), [])

  useFrame((_, frameDt) => {
    const live = useCampaign.getState().live
    const storm = cameraDetached() ? null : currentStorm(live)
    const craft = roverLive.craft
    const devil = devilAirAt(live.missions, live.absSeconds, craft)
    const gust = cameraDetached() ? null : gustAt(live.absSeconds, storm, devil)
    const dt = useFlightHud.getState().paused ? 0 : Math.min(Math.max(frameDt, 0), 0.1)

    const u = dustUniforms
    const haze = storm?.haze ?? 0
    const blast = gust?.strength ?? 0
    const settled = u.blow.value < 0.01 && u.gust.value < 0.01 && u.haze.value < 0.01
    u.haze.value = haze
    u.blow.value = Math.min(1, Math.max(haze, storm?.strength ?? 0, blast * gustTuning.ground))
    u.gust.value = Math.min(1, blast * gustTuning.air)

    cloud.mesh.visible = storm != null
    near.visible = Math.max(u.blow.value, u.gust.value) > 0.01
    let day = 1
    if (storm || gust) {
      // The patterns turn only while there is no dust up to be seen turning.
      const fromDeg = storm?.fromDeg ?? gust!.fromDeg
      const from = (fromDeg * Math.PI) / 180
      if (storm || settled) u.toward.value.set(-Math.sin(from), Math.cos(from))
      day = dustLight(skyAt(live.absSeconds, timeTuning))
      u.light.value = day * (1 + (look.dustLight - 1) * haze)
    }
    const toward = u.toward.value

    // How fast she is going downwind, evened out over a few frames.
    if (dt > 0) {
      const moved = ((craft.x - memory.x) * toward.x + (craft.z - memory.z) * toward.y) / dt
      if (Math.abs(moved) < 80) memory.downwind += (moved - memory.downwind) * Math.min(1, dt * 5)
      memory.x = craft.x
      memory.z = craft.z
    }

    if (near.visible) {
      const air = airAt(live.absSeconds, storm, devil)
      const speed = dustSpeed(air.speed, memory.downwind)
      u.run.value = (u.run.value + speed * dt) % dustRunWrap
      const drift = blownUniforms.drift.value
      const wrapAcross = look.cloudBox.across * look.gritBox
      const wrapUp = look.cloudBox.up * look.gritBox
      drift.x = (drift.x + toward.x * speed * dt) % wrapAcross
      drift.y = (drift.y - 0.6 * dt) % wrapUp
      drift.z = (drift.z + toward.y * speed * dt) % wrapAcross
      const ahead = speed - memory.downwind
      blownUniforms.past.value.set(toward.x * ahead, -0.6, toward.y * ahead)
      blownUniforms.floor.value = terrainHeight(camera.position.x, camera.position.z, terrainTuning)
      const stormy = look.wisps * (storm?.strength ?? 0)
      const gusty = gustTuning.wisps * blast
      emitWisps(camera.position, { x: toward.x * speed, z: toward.y * speed }, Math.max(stormy, gusty), gusty > stormy ? gustTuning.wispsUp : 1.1, dt, memory.carry)
    }

    if (!storm) {
      memory.age = -1
      return
    }
    const c = cloud.u
    c.upwind.value.set(-toward.x, 0, -toward.y)
    c.across.value.set(toward.y, 0, -toward.x)
    c.side.value = camera.position.x * toward.y - camera.position.z * toward.x
    c.height.value = Math.max(1, camera.position.y - terrainHeight(craft.x, craft.z, terrainTuning))
    c.front.value = storm.front
    c.back.value = storm.back
    c.time.value = storm.age
    c.haze.value = haze
    c.light.value = day
    c.clearFar.value = skyAt(live.absSeconds, timeTuning).fogFar
    if (!gl.hasInitialized?.()) return
    // Asleep or restarted, the clock jumps: the last picture is of another moment.
    const jumped = memory.age < 0 || Math.abs(storm.age - memory.age) > 0.5
    if (dt > 0 || jumped) cloud.draw(gl, jumped)
    memory.age = storm.age
  })

  return (
    <>
      <primitive object={cloud.mesh} />
      <primitive object={near} />
    </>
  )
}

/** Puffs of dust racing over the ground round the camera, `rate` a second, most of them low and none above `up` metres. */
function emitWisps(camera: Vector3, dust: { x: number; z: number }, rate: number, up: number, dt: number, carry: { value: number }) {
  const tint = particleTuning.dust
  for (let i = emitCount(rate, dt, carry); i > 0; i -= 1) {
    const angle = Math.random() * Math.PI * 2
    const reach = 5 + 45 * Math.random()
    // Upwind of where they should be seen, since they cross the view in their short life.
    const x = camera.x + Math.cos(angle) * reach - dust.x * 0.8
    const z = camera.z + Math.sin(angle) * reach - dust.z * 0.8
    // Few come off steep ground.
    if (terrainNormal(x, z, terrainTuning).y < 0.8 + 0.16 * Math.random()) continue
    const pace = 0.65 + Math.random() * 0.35
    const shade = 0.62 + Math.random() * 0.24
    emitParticle({
      x,
      y: terrainHeight(x, z, terrainTuning) + 0.2 + Math.random() ** 2 * up,
      z,
      vx: dust.x * pace,
      vy: 0.2 + Math.random() * 0.7,
      vz: dust.z * pace,
      life: 1.6 + Math.random() * 1.3,
      size: 1.8 + Math.random() * 3,
      grow: 1.4,
      r: tint.r * shade * 1.1,
      g: tint.g * shade * 1.07,
      b: tint.b * shade * 1.03,
      alpha: 0.17,
      drag: 0.1,
      rise: 0.1,
    })
  }
}
