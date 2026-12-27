import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { int, texture } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { driftTexture, lakeTexture } from './lakeTexture.ts'
import { lavaTexture } from './lavaTexture.ts'

/** What each layer holds. */
const layers = { drifts: 0, detail: 1, ropes: 2 } as const

/**
 * The ground's tiles of one size in one array texture: wind ripples, fractured rock and lava
 * ropes. A shader may read only sixteen textures, and the ground's needs nearly all of them.
 */
export function groundTiles() {
  const tiles = [driftTexture(), lakeTexture(), lavaTexture()]
  const { width, height } = tiles[0].image
  const layerBytes = width * height * 4
  const data = new Uint8Array(layerBytes * tiles.length)
  tiles.forEach(({ image }, layer) => {
    if (image.width !== width || image.height !== height) throw new Error('Ground tiles must be one size')
    data.set(image.data as Uint8Array, layer * layerBytes)
  })
  const map = new DataArrayTexture(data, width, height, tiles.length)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = tiles[0].anisotropy
  map.needsUpdate = true
  const from = (layer: number) => (uv: Node<'vec2'>) => texture(map, uv).depth(int(layer))
  return { drifts: from(layers.drifts), detail: from(layers.detail), ropes: from(layers.ropes), dispose: () => map.dispose() }
}
