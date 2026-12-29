import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { armJoints, attachmentPoints, modelFiles, rotorNames } from '../config/models.ts'

type GltfNode = {
  name?: string
  mesh?: number
  children?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
}

type Gltf = {
  asset?: { copyright?: string }
  nodes?: GltfNode[]
  meshes?: { primitives: { attributes: { POSITION?: number } }[] }[]
  accessors?: { min?: number[]; max?: number[] }[]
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

describe('flight models', () => {
  it('loads Ingenuity in metres with rotors and attachment points', () => {
    const gltf = loadGlb(modelFiles.ingenuity)
    const names = new Set((gltf.nodes ?? []).map((node) => node.name))
    expect(gltf.asset?.copyright).toBe('NASA/JPL-Caltech')
    expect(names.has(rotorNames.upper)).toBe(true)
    expect(names.has(rotorNames.lower)).toBe(true)
    for (const point of attachmentPoints) expect(names.has(point)).toBe(true)

    const bounds = worldBounds(gltf)
    expect(bounds.size[0]).toBeGreaterThan(0.9)
    expect(bounds.size[0]).toBeLessThan(1.5)
    expect(bounds.size[2]).toBeGreaterThan(0.8)
    expect(bounds.size[2]).toBeLessThan(1.4)
    expect(bounds.size[1]).toBeGreaterThan(0.4)
    expect(bounds.size[1]).toBeLessThan(0.8)
    expect(bounds.min[1]).toBeGreaterThan(-0.08)
    expect(bounds.min[1]).toBeLessThan(0.08)
  })

  it('loads Perseverance in metres with the arm joint chain', () => {
    const gltf = loadGlb(modelFiles.perseverance)
    const names = new Set((gltf.nodes ?? []).map((node) => node.name))
    expect(gltf.asset?.copyright).toBe('NASA/JPL-Caltech')
    for (const joint of armJoints) expect(names.has(joint)).toBe(true)

    const bounds = worldBounds(gltf)
    expect(bounds.size[0]).toBeGreaterThan(2.2)
    expect(bounds.size[0]).toBeLessThan(3.6)
    expect(bounds.size[2]).toBeGreaterThan(2.4)
    expect(bounds.size[2]).toBeLessThan(3.8)
    expect(bounds.size[1]).toBeGreaterThan(1.5)
    expect(bounds.size[1]).toBeLessThan(2.4)
    expect(bounds.min[1]).toBeGreaterThan(-0.15)
    expect(bounds.min[1]).toBeLessThan(0.15)
  })

  it('loads the skycrane in metres, wider than Percy, with its eight engines', () => {
    const gltf = loadGlb(modelFiles.skycrane)
    const names = new Set((gltf.nodes ?? []).map((node) => node.name))
    for (let index = 0; index < 8; index += 1) expect(names.has(`engine_${index}`)).toBe(true)
    const bounds = worldBounds(gltf)
    expect(bounds.size[0]).toBeGreaterThan(2.8)
    expect(bounds.size[0]).toBeLessThan(4)
  })
})
