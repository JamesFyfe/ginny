import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { DynamicDrawUsage, InstancedBufferAttribute } from 'three'
import { Sprite, SpriteNodeMaterial } from 'three/webgpu'
import { cameraFar, cameraNear, float, instancedDynamicBufferAttribute, length, perspectiveDepthToViewZ, positionView, smoothstep, uniform, uv, vec2, viewportDepthTexture } from 'three/tsl'
import { particleLight, particleWind, pool, removeParticle } from './particlePool.ts'
import { useFlightHud } from './hud.ts'

const max = pool.px.length
/** Metres over which a puff fades out as it reaches whatever is behind it. */
const softDistance = 1.2

/** Draws and steps the shared puff pool (particlePool.ts) as one instanced sprite. */
export function Particles() {
  const { sprite, offsets, looks, light } = useMemo(() => {
    const offsets = new InstancedBufferAttribute(new Float32Array(max * 4), 4)
    offsets.setUsage(DynamicDrawUsage)
    const looks = new InstancedBufferAttribute(new Float32Array(max * 4), 4)
    looks.setUsage(DynamicDrawUsage)
    const light = uniform(1)
    const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false })
    const place = instancedDynamicBufferAttribute<'vec4'>(offsets, 'vec4')
    const look = instancedDynamicBufferAttribute<'vec4'>(looks, 'vec4')
    material.positionNode = place.xyz
    material.scaleNode = vec2(place.w, place.w)
    material.colorNode = look.xyz.mul(light)
    // A soft disc: full in the middle, nothing at the edge. Edges in rising order:
    // smoothstep with them reversed is undefined on some GPUs and fills the whole square.
    const edge = float(1).sub(smoothstep(float(0.12), float(0.5), length(uv().sub(0.5))))
    // Soft particles: fade where the puff meets the ground or a body behind it, so the
    // flat sprite never shows a hard line where it cuts into the terrain.
    const behind = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar)
    const clearance = positionView.z.sub(behind).div(softDistance).clamp(0, 1)
    material.opacityNode = edge.mul(clearance).mul(look.w)
    const sprite = new Sprite(material)
    sprite.count = 0
    sprite.frustumCulled = false
    sprite.renderOrder = 2
    return { sprite, offsets, looks, light }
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
    }
    offsets.needsUpdate = true
    looks.needsUpdate = true
    light.value = particleLight.value
    sprite.count = pool.count
    sprite.visible = pool.count > 0
  })

  return <primitive object={sprite} />
}
