import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { DynamicDrawUsage, InstancedBufferAttribute, Vector3 } from 'three'
import { Sprite, SpriteNodeMaterial } from 'three/webgpu'
import { cameraPosition, cameraViewMatrix, cameraWorldMatrix, dot, float, instancedDynamicBufferAttribute, length, mix, normalize, positionView, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { terrainTuning } from '../config/tuning.ts'
import { terrainHeight } from '../game/terrain.ts'
import { airLight, lampOnDust } from './airLight.ts'
import { wisps } from './dustNoise.ts'
import { particleWind, pool, removeParticle } from './particlePool.ts'
import { useFlightHud } from './hud.ts'
import { skyUniforms } from './skyNodes.ts'

const max = pool.px.length
/** A puff fades out over this share of its size as it reaches the ground, and at least this many metres. */
const softShare = 0.3
const softLeast = 0.15

/** Draws and steps the shared puff pool (particlePool.ts) as one instanced sprite. */
export function Particles() {
  const { sprite, offsets, looks, kinds, grounds, sun } = useMemo(() => {
    const attributes = (each = 4) => {
      const made = new InstancedBufferAttribute(new Float32Array(max * each), each)
      made.setUsage(DynamicDrawUsage)
      return made
    }
    const offsets = attributes()
    const looks = attributes()
    const kinds = attributes()
    const grounds = attributes(1)
    const sun = uniform(new Vector3(0, 1, 0))
    const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false })
    const place = instancedDynamicBufferAttribute<'vec4'>(offsets, 'vec4')
    const look = instancedDynamicBufferAttribute<'vec4'>(looks, 'vec4')
    // Its piece of the noise, how far through its life it is, its height as a share of its width, and its kind (particlePool.ts).
    const kind = instancedDynamicBufferAttribute<'vec4'>(kinds, 'vec4')
    const dusty = kind.w.max(0)
    material.positionNode = place.xyz
    // Low puffs lie along the ground: thin from the side, round from above.
    const down = normalize(cameraPosition.sub(place.xyz)).y.abs()
    material.scaleNode = vec2(place.w, place.w.mul(mix(kind.z, 1, down)))
    const at = uv().sub(0.5)
    const out = length(at)
    // A soft disc: full in the middle, nothing at the edge. Edges in rising order:
    // smoothstep with them reversed is undefined on some GPUs and fills the whole square.
    const disc = float(1).sub(smoothstep(float(0.12), float(0.5), out))
    // Dust is ragged: two sizes of noise eat into the disc, more as it ages and thins, and
    // drift through it so it keeps churning.
    const own = vec2(kind.x.mul(17.3), kind.x.mul(7.9))
    const churn = kind.y.mul(0.05)
    const coarse = texture(wisps, at.mul(0.17).add(own).add(vec2(0, churn))).rg
    const fine = texture(wisps, at.mul(0.46).add(own.yx).sub(vec2(churn, 0))).rg
    const lumps = coarse.x.mul(0.62).add(fine.x.mul(0.38))
    const ragged = smoothstep(0, 0.75, disc.mul(0.95).add(lumps.sub(0.5).mul(2.4)).sub(0.2).sub(kind.y.mul(0.15)))
      .mul(float(1).sub(smoothstep(0.26, 0.5, out)))
    // Lit like a lumpy ball: bright toward the sun, darker under, and glowing when the sun is behind it.
    const lump = vec2(coarse.y, fine.y).sub(0.5).mul(0.9)
    const face = normalize(vec3(at.mul(2.2).add(lump), 0.62))
    const toSun = cameraViewMatrix.mul(vec4(sun, 0)).xyz
    const facing = dot(face, toSun).mul(0.5).add(0.5)
    const through = dot(normalize(positionView), toSun).max(0).pow(6).mul(0.55)
    const shade = facing.mul(0.62).add(0.56).add(through)
    // The sun's side of it matters only as far as there is sun; the landing light reaches all of it.
    const lit = airLight.sky.mul(airLight.puffs).mul(mix(1, shade, dusty)).add(varying(lampOnDust(place.xyz)))
    material.colorNode = look.xyz.mul(mix(lit, 1, kind.w.negate().max(0)))
    // Fade where the puff meets the ground, so the flat sprite never shows a hard line where
    // it cuts into the terrain: how far the line of sight still runs to the ground under the
    // puff. Reading the depth buffer instead would copy the whole screen every frame, which
    // costs more than all the dust.
    const ground = instancedDynamicBufferAttribute<'float'>(grounds, 'float')
    const over = cameraWorldMatrix.mul(vec4(positionView, 1)).y.sub(ground)
    const clearance = varying(over.div(down.max(0.1)).div(place.w.mul(softShare).add(softLeast))).clamp(0, 1)
    // And where it would fill the screen, right against the camera.
    const close = smoothstep(0.25, 1.1, positionView.z.negate())
    material.opacityNode = mix(disc, ragged, dusty).mul(clearance).mul(mix(1, close, dusty)).mul(look.w)
    const sprite = new Sprite(material)
    sprite.count = 0
    sprite.frustumCulled = false
    sprite.renderOrder = 2
    return { sprite, offsets, looks, kinds, grounds, sun }
  }, [])

  useEffect(
    () => () => {
      sprite.material.dispose()
      sprite.geometry.dispose()
    },
    [sprite],
  )

  useFrame((_, frameDt) => {
    const dt = useFlightHud.getState().paused ? 0 : Math.min(Math.max(frameDt, 0), 0.1)
    const o = offsets.array as Float32Array
    const l = looks.array as Float32Array
    const d = kinds.array as Float32Array
    const g = grounds.array as Float32Array
    let i = 0
    while (i < pool.count) {
      pool.age[i] += dt
      if (pool.age[i] >= pool.life[i]) {
        removeParticle(i)
        continue
      }
      const keep = Math.exp(-pool.drag[i] * dt)
      pool.vx[i] = particleWind.x + (pool.vx[i] - particleWind.x) * keep
      pool.vz[i] = particleWind.z + (pool.vz[i] - particleWind.z) * keep
      pool.vy[i] = pool.vy[i] * keep + pool.rise[i] * dt
      pool.px[i] += pool.vx[i] * dt
      pool.py[i] += pool.vy[i] * dt
      pool.pz[i] += pool.vz[i] * dt
      i += 1
    }
    for (let k = 0; k < pool.count; k += 1) {
      const t = pool.age[k] / pool.life[k]
      const fadeIn = Math.min(1, t / 0.12)
      const fadeOut = 1 - t * t
      o[k * 4] = pool.px[k]
      o[k * 4 + 1] = pool.py[k]
      o[k * 4 + 2] = pool.pz[k]
      o[k * 4 + 3] = pool.size[k] * (1 + pool.grow[k] * Math.sqrt(t))
      l[k * 4] = pool.r[k]
      l[k * 4 + 1] = pool.g[k]
      l[k * 4 + 2] = pool.b[k]
      l[k * 4 + 3] = pool.alpha[k] * fadeIn * fadeOut
      d[k * 4] = pool.seed[k]
      d[k * 4 + 1] = t
      d[k * 4 + 2] = pool.flat[k]
      d[k * 4 + 3] = pool.kind[k]
      // Down in the volcano's vent the ground is overhead.
      const height = terrainHeight(pool.px[k], pool.pz[k], terrainTuning)
      g[k] = pool.py[k] < height - 6 ? pool.py[k] - 50 : height
    }
    offsets.needsUpdate = true
    looks.needsUpdate = true
    kinds.needsUpdate = true
    grounds.needsUpdate = true
    sun.value.copy(skyUniforms.sunDirection.value)
    sprite.count = pool.count
    sprite.visible = pool.count > 0
  })

  return <primitive object={sprite} />
}
