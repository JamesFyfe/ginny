import { BufferGeometry, InstancedBufferAttribute } from 'three'
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { abs, attribute, cameraViewMatrix, float, max, mix, normalView, normalWorldGeometry, positionGeometry, positionWorld, smoothstep, texture, vec3, vec4, vertexColor } from 'three/tsl'
import { rockLook } from '../config/rocks.ts'
import { rockTexture } from './rockTexture.ts'

type Stone = {
  /** Colour of clean stone, linear. */
  body: Node<'vec3'>
  /** Colour of the dust on it. */
  dust: Node<'vec3'>
  /** Height above the ground as a share of the sand skirt: 0 where the rock leaves the ground, 1 where the skirt ends. */
  rise?: Node<'float'>
  /** Scales how much dust settles on top. */
  cover?: number
}

/**
 * Stone for every rock. The texture is laid on from three sides in world space: rocks never
 * move, so each shows its own piece of it at the same scale whatever its size. The mesh's
 * colours are the sculpt's hollows, tone and wear (scripts/generate-weathered-rocks.py).
 */
export function rockMaterial({ body, dust, rise, cover = 1 }: Stone): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0 })
  const skin = rockTexture()
  material.addEventListener('dispose', () => skin.dispose())
  const facing = normalWorldGeometry
  const sides = abs(facing).pow(vec3(4))
  const weights = sides.div(sides.x.add(sides.y).add(sides.z)).toVar()
  const p = positionWorld
  /** Slope in world space, tone, and hold on dust, each around zero. */
  const layer = (tile: number) => {
    const x = texture(skin, p.zy.div(tile)).sub(128 / 255)
    const y = texture(skin, p.xz.div(tile)).sub(128 / 255)
    const z = texture(skin, p.xy.div(tile)).sub(128 / 255)
    return {
      slope: vec3(0, x.g, x.r).mul(weights.x).add(vec3(y.r, 0, y.g).mul(weights.y)).add(vec3(z.r, z.g, 0).mul(weights.z)),
      tone: x.b.mul(weights.x).add(y.b.mul(weights.y)).add(z.b.mul(weights.z)),
      hold: x.a.mul(weights.x).add(y.a.mul(weights.y)).add(z.a.mul(weights.z)),
    }
  }
  const coarse = layer(rockLook.coarseTile)
  const fine = layer(rockLook.fineTile)
  // Where a rock's edge covers only part of a pixel, the GPU reads the mesh's colours at a point just
  // off the triangle. On a thin far one that can be many times too bright: a glint.
  const sculpt = vertexColor().clamp(0, 1).toVar()
  const open = sculpt.r
  const wear = sculpt.b

  const tone = sculpt.g.sub(0.5).mul(0.9).add(coarse.tone.mul(1.25)).add(fine.tone.mul(0.8)).add(wear.mul(0.16)).add(1)
  const stone = body.mul(tone.clamp(0.35, 1.7)).mul(mix(0.5, 1, open))
  // Dust lies on what faces up and in the hollows. The wind keeps edges bare.
  const settled = smoothstep(0.3, 0.95, facing.y.add(coarse.hold.mul(0.9)).add(fine.hold.mul(0.45)).add(float(1).sub(open).mul(0.2)).sub(wear.mul(0.35)))
    .mul(rockLook.dustCover * cover)
  const skirt = rise ? float(1).sub(smoothstep(0.1, 1, rise.add(coarse.tone.mul(1.5)))).mul(0.92) : float(0)
  const sand = max(settled, skirt)
  // Light hardly reaches where a leaning side meets the ground.
  const nook = rise ? mix(1, smoothstep(-0.2, 1.3, rise), smoothstep(0.5, -0.3, facing.y).mul(0.32)) : float(1)
  material.colorNode = mix(stone, dust.mul(fine.tone.mul(0.5).add(1)), sand).mul(nook)
  material.roughnessNode = mix(float(0.86), float(0.99), sand)
  material.aoNode = mix(0.45, 1, open).mul(nook)

  const bumps = coarse.slope.mul(rockLook.coarseBump).add(fine.slope.mul(rockLook.fineBump)).mul(float(1).sub(sand.mul(0.72)))
  const tangent = bumps.sub(facing.mul(bumps.dot(facing)))
  material.normalNode = normalView.add(cameraViewMatrix.mul(vec4(tangent, 0)).xyz).normalize()
  return material
}

/** The scattered rocks' material. Each instance brings its own stone, dust and burial. */
export function scatterRockMaterial(): MeshStandardNodeMaterial {
  const body = attribute('rockBody', 'vec4') as Node<'vec4'>
  const dust = attribute('rockDust', 'vec4') as Node<'vec4'>
  return rockMaterial({ body: body.xyz, dust: dust.xyz, rise: positionGeometry.y.mul(body.w).sub(dust.w) })
}

/** The rock's mesh, sharing its buffers, with room for `capacity` rocks' looks. */
export function rockBatchGeometry(source: BufferGeometry, capacity: number, from?: BufferGeometry): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setIndex(source.index)
  for (const [name, item] of Object.entries(source.attributes)) geometry.setAttribute(name, item)
  geometry.boundingSphere = source.boundingSphere
  geometry.boundingBox = source.boundingBox
  for (const name of ['rockBody', 'rockDust']) {
    const kept = from?.getAttribute(name)
    if (kept && kept.count >= capacity) {
      geometry.setAttribute(name, kept)
      continue
    }
    const next = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    if (kept) next.array.set(kept.array)
    geometry.setAttribute(name, next)
  }
  return geometry
}
