import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { DynamicDrawUsage, InstancedBufferAttribute, Vector3 } from 'three'
import { Sprite, SpriteNodeMaterial } from 'three/webgpu'
import { cameraFar, cameraNear, cameraPosition, cameraViewMatrix, dot, float, instancedDynamicBufferAttribute, length, mix, normalize, perspectiveDepthToViewZ, positionView, smoothstep, texture, uniform, uv, vec2, vec3, vec4, viewportDepthTexture } from 'three/tsl'
import { wisps } from './dustNoise.ts'
import { particleLight, particleWind, pool, removeParticle } from './particlePool.ts'
import { useFlightHud } from './hud.ts'
import { skyUniforms } from './skyNodes.ts'

const max = pool.px.length
/** A puff fades out over this share of its size as it reaches whatever is behind it, and at least this many metres. */
const softShare = 0.3
const softLeast = 0.15

/** Draws and steps the shared puff pool (particlePool.ts) as one instanced sprite. */
export function Particles() {
  const { sprite, offsets, looks, kinds, light, sun } = useMemo(() => {
    const attributes = () => {
      const made = new InstancedBufferAttribute(new Float32Array(max * 4), 4)
      made.setUsage(DynamicDrawUsage)
      return made
    }
    const offsets = attributes()
    const looks = attributes()
    const kinds = attributes()
    const light = uniform(1)
    const sun = uniform(new Vector3(0, 1, 0))
    const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false })
    const place = instancedDynamicBufferAttribute<'vec4'>(offsets, 'vec4')
    const look = instancedDynamicBufferAttribute<'vec4'>(looks, 'vec4')
    // Its piece of the noise, how far through its life it is, its height as a share of its width, and whether it is dust.
    const kind = instancedDynamicBufferAttribute<'vec4'>(kinds, 'vec4')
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
    material.colorNode = look.xyz.mul(light).mul(mix(1, shade, kind.w))
    // Soft particles: fade where the puff meets the ground or a body behind it, so the
    // flat sprite never shows a hard line where it cuts into the terrain.
    const behind = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar)
    const clearance = positionView.z.sub(behind).div(place.w.mul(softShare).add(softLeast)).clamp(0, 1)
    // And where it would fill the screen, right against the camera.
    const close = smoothstep(0.25, 1.1, positionView.z.negate())
    material.opacityNode = mix(disc, ragged, kind.w).mul(clearance).mul(mix(1, close, kind.w)).mul(look.w)
    const sprite = new Sprite(material)
    sprite.count = 0
    sprite.frustumCulled = false
    sprite.renderOrder = 2
    return { sprite, offsets, looks, kinds, light, sun }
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
      d[k * 4 + 3] = pool.dusty[k]
    }
    offsets.needsUpdate = true
    looks.needsUpdate = true
    kinds.needsUpdate = true
    light.value = particleLight.value
    sun.value.copy(skyUniforms.sunDirection.value)
    sprite.count = pool.count
    sprite.visible = pool.count > 0
  })

  return <primitive object={sprite} />
}
