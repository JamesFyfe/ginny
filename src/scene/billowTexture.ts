import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { periodicValue } from './grainTexture.ts'

/** Puffs across the tile. */
export const billowCells = 8
/** How sharp the creases between puffs are. Lower runs them together. */
const crease = 9

/** Height of a pile of round puffs, about 0..1, repeating every `billowCells`: one to a cell, run softly together. */
function puffs(x: number, y: number): number {
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  let sum = 0
  for (let j = cy - 2; j <= cy + 2; j += 1) {
    for (let i = cx - 2; i <= cx + 2; i += 1) {
      const wi = ((i % billowCells) + billowCells) % billowCells
      const wj = ((j % billowCells) + billowCells) % billowCells
      const dx = i + 0.1 + 0.8 * hash2(wi, wj, 71) - x
      const dy = j + 0.1 + 0.8 * hash2(wi, wj, 72) - y
      const top = 0.55 + 0.45 * hash2(wi, wj, 73)
      sum += Math.exp(crease * (top - (dx * dx + dy * dy) * 1.1))
    }
  }
  return Math.log(sum) / crease
}

/**
 * A repeating tile for the storm's billows: red is the height of a pile of puffs, blue and
 * alpha its slope across and up (per cell), green smooth noise to bend and vary them.
 */
export function billowTexture(size = 256): DataTexture {
  const heights = new Float32Array(size * size)
  const step = billowCells / size
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) heights[y * size + x] = puffs(x * step, y * step)
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)]
  const pixels = new Uint16Array(size * size * 4)
  const half = DataUtils.toHalfFloat
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x * step
      const v = y * step
      const i = (y * size + x) * 4
      pixels[i] = half(at(x, y))
      pixels[i + 1] = half(0.65 * periodicValue(u, v, billowCells, 74) + 0.35 * periodicValue(u * 2, v * 2, billowCells * 2, 75))
      pixels[i + 2] = half((at(x + 1, y) - at(x - 1, y)) / (2 * step))
      pixels[i + 3] = half((at(x, y + 1) - at(x, y - 1)) / (2 * step))
    }
  }
  const tile = new DataTexture(pixels, size, size, RGBAFormat, HalfFloatType)
  tile.wrapS = tile.wrapT = RepeatWrapping
  tile.magFilter = LinearFilter
  tile.minFilter = LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}
