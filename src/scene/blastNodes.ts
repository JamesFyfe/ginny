import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat } from 'three'
import { Fn, If, cameraPosition, float, length, log2, positionWorld, texture, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { meteoriteLook } from '../config/meteorite.ts'
import { blastAt } from '../game/crater.ts'
import { impactSite } from '../game/meteorite.ts'
import { sharedUniform } from './sharedUniform.ts'

/** Metres the streaks' picture covers, a little over their reach each way. */
const across = meteoriteLook.streaks.reach * 2 + 4
const size = 512

/** 1 once the meteorite has hit, written by Meteorite.tsx. */
export const blastShown = sharedUniform(0)

function blastTile(): DataTexture {
  const pixels = new Uint8Array(size * size)
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) pixels[j * size + i] = blastAt(((i + 0.5) / size - 0.5) * across, ((j + 0.5) / size - 0.5) * across) * 255
  }
  const tile = new DataTexture(pixels, size, size, RedFormat)
  tile.magFilter = LinearFilter
  tile.minFilter = LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

let tile: DataTexture | undefined
/** Made with the first ground material; lives as long as the page. */
const sharedTile = () => (tile ??= blastTile())

/** Dark streaks round the crater where the blast swept the pale dust off, laid over the ground's colour. */
export function blastStreaks(ground: Node<'vec3'>): Node<'vec3'> {
  const map = sharedTile()
  return Fn(() => {
    const color = vec3(ground).toVar()
    const at = positionWorld.xz.sub(vec2(impactSite.x, impactSite.z)).div(across).toVar()
    If(blastShown.greaterThan(0.5).and(at.abs().x.lessThan(0.5)).and(at.abs().y.lessThan(0.5)), () => {
      // A level of its own choosing: this only runs for some pixels, so there is no slope to pick one from.
      const far = length(cameraPosition.sub(positionWorld))
      const swept = texture(map, at.add(0.5)).level(log2(far.div(160).max(1))).r
      const bare = color.mul(vec3(0.36, 0.38, 0.42))
      color.assign(color.mul(float(1).sub(swept)).add(bare.mul(swept)))
    })
    return color
  })() as unknown as Node<'vec3'>
}
