import { Group, Mesh, MeshBasicMaterial } from 'three'
import { expect, it, vi } from 'vitest'
import { shadowLayers } from '../config/graphics.ts'
import { TerrainStreamer } from './terrainStreamer.ts'

it('finishes inline terrain work and updates shadows without rebuilding settled chunks', () => {
  const group = new Group()
  const material = new MeshBasicMaterial()
  const streamer = new TerrainStreamer(group, material)
  const camera = { x: 64, y: 0, z: 64 }
  const add = vi.spyOn(group, 'add')
  try {
    streamer.update(camera, 10, false)
    expect(group.children).toHaveLength(1)
    const chunk = group.children[0]
    expect(chunk.layers.isEnabled(shadowLayers.terrain)).toBe(true)
    expect(chunk.castShadow).toBe(false)
    streamer.update(camera, 10.01, true)
    expect(chunk.castShadow).toBe(true)
    expect(add).toHaveBeenCalledTimes(1)
    streamer.update(camera, 10, false)
    expect(chunk.castShadow).toBe(false)
    for (let frame = 0; frame < 20; frame++) streamer.update(camera, 70, true)
    expect(group.children.length).toBeGreaterThan(1)
    expect(group.children.every((mesh) => mesh.castShadow)).toBe(true)
  } finally {
    streamer.dispose()
    material.dispose()
  }
})

it('hands ground built before there was a scene over to it', () => {
  const group = new Group()
  const material = new MeshBasicMaterial()
  const streamer = new TerrainStreamer()
  const camera = { x: 64, y: 0, z: 64 }
  try {
    streamer.update(camera, 10)
    streamer.show(group, material)
    expect(group.children).toHaveLength(1)
    expect((group.children[0] as Mesh).material).toBe(material)
    for (let frame = 0; frame < 20; frame++) streamer.update(camera, 70)
    expect(group.children.length).toBeGreaterThan(1)
    expect(group.children.every((mesh) => (mesh as Mesh).material === material)).toBe(true)
  } finally {
    streamer.dispose()
    material.dispose()
  }
  expect(group.children).toHaveLength(0)
})
