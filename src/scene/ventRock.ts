import type { Texture } from 'three'
import type { Node } from 'three/webgpu'
import { attribute, cameraViewMatrix, float, materialColor, max, mix, normalWorldGeometry, positionWorld, sin, smoothstep, time, triplanarTexture, texture, vec3 } from 'three/tsl'
import { skinTexture } from './caveTexture.ts'
import { caveMaterial, skinLayer } from './basalt.ts'
import { sharedUniform } from './sharedUniform.ts'

/** How bright the green in the cracks is now: it flares as Ginny loses power (FlightWorld.tsx). */
export const veinGlow = sharedUniform(1)

const green = vec3(0.045, 1, 0.33)

let skin: Texture | null = null

/**
 * Bare lava rock for the vent and the cave at its foot. Each corner carries `rock`: the sky's
 * share of its light, how much blown dust covers it, how strongly the cracks glow, and metres
 * down the tunnel, which the pulse in the cracks runs along.
 * `scale`: how much smaller the rock's grain is than in the vent, for seeing it from close to.
 */
export function ventRock(grain: Texture | null, glow: Node<'float'> = veinGlow, scale = 1) {
  skin ??= skinTexture()
  const rock = attribute('rock', 'vec4')
  const material = caveMaterial(rock.x)
  material.vertexColors = true
  const p = positionWorld
  const n = normalWorldGeometry
  const weights = n.abs().pow(4)
  const facing = weights.div(weights.x.add(weights.y).add(weights.z))
  const near = skinLayer(skin, p, facing, 1.7 * scale)
  const wide = skinLayer(skin, p, facing, 0.36 * scale)
  const bare = float(1).sub(rock.y)
  material.normalNode = n.sub(near.slope.mul(0.5).add(wide.slope.mul(0.62)).mul(bare)).normalize().transformDirection(cameraViewMatrix)
  const height = near.height.mul(0.5).add(wide.height.mul(0.5))
  const crack = max(wide.crack, near.crack.mul(0.35))
  const hollow = smoothstep(0.1, 0.62, height).mul(0.95).add(0.28).mul(float(1).sub(crack.mul(0.65)))
  const basalt = materialColor.mul(hollow)
  const dust = grain ? materialColor.mul(triplanarTexture(texture(grain), null, null, float(1 / 3.5)).rgb).mul(vec3(0.86, 0.82, 0.76)) : materialColor
  material.colorNode = mix(basalt, dust, rock.y)
  material.roughnessNode = mix(float(0.9), float(0.42), smoothstep(0.4, 0.75, near.height).mul(bare))
  // The cracks brighten with the tone's beat, and the beat runs down the tunnel.
  const beat = sin(time.mul(Math.PI * 2 / 3.2).sub(rock.w.mul(0.09))).mul(0.5).add(0.5).pow(3)
  const vein = smoothstep(0.62, 1, wide.crack).mul(smoothstep(0.35, 0.6, wide.height.add(near.height).mul(0.62))).add(smoothstep(0.7, 1, near.crack).mul(0.12))
  // Light the cracks throw on the rock beside them, and a little from all of them together, so the
  // walls keep their shape in the dark. It comes from below, where they are brightest.
  const bumps = n.sub(near.slope.mul(0.5).add(wide.slope.mul(0.62)).mul(bare)).normalize()
  const under = bumps.y.mul(-0.5).add(0.5).pow(2).mul(0.85).add(0.15)
  const beside = smoothstep(0.02, 0.7, wide.crack).mul(rock.z).mul(0.3)
  const all = smoothstep(55, 170, rock.w).mul(0.07)
  const lit = basalt.mul(green.add(vec3(0.05, 0.1, 0.2))).mul(under).mul(beside.add(all))
  const pulse = beat.mul(0.7).add(0.3).mul(glow)
  material.emissiveNode = green.mul(vein).mul(rock.z).mul(0.8).mul(pulse).add(lit.mul(pulse.mul(0.35).add(0.65)))
  return material
}

/** Dark grey lava, browner in some flows than others. */
export const flowColors = [
  [0.17, 0.15, 0.14],
  [0.2, 0.155, 0.128],
  [0.125, 0.115, 0.112],
  [0.19, 0.162, 0.145],
  [0.225, 0.15, 0.108],
] as const
