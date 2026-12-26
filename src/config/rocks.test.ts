import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { rockAssets } from './rocks.ts'
import type { RockRole } from './rocks.ts'

type GltfNode = {
  mesh?: number
  children?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
}

type Gltf = {
  nodes?: GltfNode[]
  meshes?: { primitives: { attributes: { POSITION?: number } }[] }[]
  accessors?: { min?: number[]; max?: number[] }[]
}

const horizontalMax: Record<RockRole, number> = {
  pebble: 0.4,
  cobble: 0.7,
  stone: 1.3,
  slab: 1.6,
  boulder: 2.2,
  paver: 1.8,
  flag: 0.75,
  block: 3.8,
  ledge: 5.4,
}

function loadGlb(file: string): Gltf {
  const bytes = readFileSync(new URL(`../../public/${file}`, import.meta.url))
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jsonLength = view.getUint32(12, true)
  const json = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))
  return JSON.parse(json) as Gltf
}

function quatMul(a: number[], b: number[]): number[] {
  const [aw, ax, ay, az] = a
  const [bw, bx, by, bz] = b
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ]
}

function quatRotate(q: number[], v: number[]): number[] {
  const [w, x, y, z] = q
  const [vx, vy, vz] = v
  const ix = w * vx + y * vz - z * vy
  const iy = w * vy + z * vx - x * vz
  const iz = w * vz + x * vy - y * vx
  const iw = -x * vx - y * vy - z * vz
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ]
}

function worldBounds(gltf: Gltf): { min: number[]; max: number[]; size: number[] } {
  const nodes = gltf.nodes ?? []
  const parent = new Array<number>(nodes.length).fill(-1)
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) parent[child] = index
  })

  function worldOf(index: number) {
    const chain: number[] = []
    for (let cursor = index; cursor >= 0; cursor = parent[cursor]) chain.push(cursor)
    chain.reverse()
    let translation = [0, 0, 0]
    let rotation = [1, 0, 0, 0]
    let scale = [1, 1, 1]
    for (const nodeIndex of chain) {
      const node = nodes[nodeIndex]
      const localT = node.translation ?? [0, 0, 0]
      const xyzw = node.rotation ?? [0, 0, 0, 1]
      const localR = [xyzw[3], xyzw[0], xyzw[1], xyzw[2]]
      const localS = node.scale ?? [1, 1, 1]
      const moved = quatRotate(rotation, [
        localT[0] * scale[0],
        localT[1] * scale[1],
        localT[2] * scale[2],
      ])
      translation = [translation[0] + moved[0], translation[1] + moved[1], translation[2] + moved[2]]
      rotation = quatMul(rotation, localR)
      scale = [scale[0] * localS[0], scale[1] * localS[1], scale[2] * localS[2]]
    }
    return { translation, rotation, scale }
  }

  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  nodes.forEach((node, index) => {
    if (node.mesh == null) return
    const world = worldOf(index)
    for (const primitive of gltf.meshes?.[node.mesh]?.primitives ?? []) {
      const accessor = gltf.accessors?.[primitive.attributes.POSITION ?? -1]
      if (!accessor?.min || !accessor.max) continue
      for (const x of [accessor.min[0], accessor.max[0]]) {
        for (const y of [accessor.min[1], accessor.max[1]]) {
          for (const z of [accessor.min[2], accessor.max[2]]) {
            const point = quatRotate(world.rotation, [
              x * world.scale[0],
              y * world.scale[1],
              z * world.scale[2],
            ])
            const worldPoint = [
              point[0] + world.translation[0],
              point[1] + world.translation[1],
              point[2] + world.translation[2],
            ]
            for (let axis = 0; axis < 3; axis += 1) {
              min[axis] = Math.min(min[axis], worldPoint[axis])
              max[axis] = Math.max(max[axis], worldPoint[axis])
            }
          }
        }
      }
    }
  })
  return { min, max, size: max.map((value, axis) => value - min[axis]) }
}

describe('mars rocks', () => {
  for (const asset of rockAssets) {
    it(`loads ${asset.file} on the ground as a ${asset.role}`, () => {
      const gltf = loadGlb(asset.file)
      let sawPosition = false
      for (const node of gltf.nodes ?? []) {
        if (node.mesh == null) continue
        for (const primitive of gltf.meshes?.[node.mesh]?.primitives ?? []) {
          expect(primitive.attributes.POSITION).toEqual(expect.any(Number))
          sawPosition = true
        }
      }
      expect(sawPosition).toBe(true)

      const bounds = worldBounds(gltf)
      const horizontal = Math.max(bounds.size[0], bounds.size[2])
      expect(bounds.min[1]).toBeGreaterThan(-0.02)
      expect(bounds.min[1]).toBeLessThan(0.04)
      expect(bounds.size[1]).toBeGreaterThan(0.03)
      expect(horizontal).toBeLessThan(asset.ground === 'lava' ? 2.6 : horizontalMax[asset.role])
      // Lava slabs are two or three plates deep.
      if (asset.role === 'slab') expect(bounds.size[1]).toBeLessThan(asset.ground === 'lava' ? 0.5 : 0.4)
      if (asset.role === 'paver' || asset.role === 'flag') expect(bounds.size[1]).toBeLessThan(0.2)
      if (asset.role === 'boulder') expect(bounds.size[1]).toBeGreaterThan(0.35)
      const half = horizontal / 2
      expect(asset.radius).toBeGreaterThan(half * 0.85)
      expect(asset.radius).toBeLessThan(half * 1.15)
    })
  }
})
