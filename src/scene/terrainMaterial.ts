import type { Texture } from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { float, materialColor, normalWorld, positionWorld, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl'

/** Fine bedding follows world elevation even on near-vertical triangles.
 * The broad beds and the map view share the vertex colours in groundColor. */
export function terrainMaterial(grain: Texture) {
  const material = new MeshStandardNodeMaterial()
  material.map = grain
  material.vertexColors = true
  material.roughness = 0.98
  const p = positionWorld
  const canyon = smoothstep(-400, -120, p.x).mul(float(1).sub(smoothstep(1850, 2100, p.x)))
    .mul(smoothstep(1150, 1450, p.z.negate())).mul(smoothstep(-2450, -2220, p.z))
  const face = float(1).sub(smoothstep(0.32, 0.78, normalWorld.y))
  const slope = float(1).sub(smoothstep(0.89, 0.99, normalWorld.y))
  // Sample coarser grit obliquely so it also breaks up vertical exposures.
  const grit = texture(grain, vec2(p.x.add(p.z.mul(0.41)), p.z.sub(p.y)).mul(0.081)).r
  const level = p.y.sub(p.x.mul(0.028)).add(sin(p.x.mul(0.033).add(p.z.mul(0.021))).mul(0.8))
  const beds = sin(level.mul(0.66)).mul(0.19).add(sin(level.mul(1.83)).mul(0.105))
  const seam = smoothstep(0.73, 0.98, sin(level.mul(0.94).add(sin(level.mul(0.19)))))
  const relief = grit.sub(0.69).mul(1.7).mul(slope).add(beds.add(seam.mul(0.42)).mul(face))
  // Pale sulfate beds vary in thickness and follow the same dip across the gorge.
  const deposit = sin(level.mul(0.161)).add(sin(level.mul(0.29).add(1.6)).mul(0.45))
  const sulfate = smoothstep(0.62, 1.25, deposit).mul(face).mul(canyon)
  const tint = vec3(0.64, 1.03, 1.18).mul(sulfate).add(1)
  material.colorNode = materialColor.mul(tint).mul(relief.mul(canyon).add(1).clamp(0.48, 1.75))
  return material
}
