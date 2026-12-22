import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { periodicValue } from './grainTexture.ts'

/**
 * A seamless patch of exposed rock. RG encode the two components of the
 * surface gradient (normal XY over Z), B weathering and A recessed joints.
 * Slopes average toward flat in the mip chain as the camera pulls back.
 */
export function cliffTexture() {
  const size = 512
  const relief = new Float32Array(size * size)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const noise = (n: number, seed: number) => periodicValue(x * n / size, y * n / size, n, seed) - 0.5
      const mass = noise(5, 210)
      const chips = noise(34, 211) + 0.55 * noise(72, 212) + 0.24 * noise(153, 213)
      const fault = noise(9, 214) + 0.16 * chips
      const split = noise(14, 215) + 0.27 * mass + 0.1 * chips
      const gap = Math.max(0, 1 - Math.min(Math.abs(fault) * 13, Math.abs(split) * 21))
      const wear = noise(18, 216) + 0.55 * chips
      // Resistant rock breaks along joints. Softer areas weather into shelves.
      const broken = Math.min(1, Math.max(0, 0.55 + mass + 0.32 * wear))
      relief[i] = 0.7 * mass + 0.36 * wear + broken * (0.2 * chips - 0.39 * gap + 0.28 * Math.abs(fault))
      data[4 * i + 2] = Math.min(255, Math.max(0, 128 + 138 * mass + 92 * wear))
      data[4 * i + 3] = 255 * gap * broken
    }
  }

  const at = (x: number, y: number) => relief[((y + size) % size) * size + (x + size) % size]
  const encode = (slope: number) => Math.round(127.5 * (1 + Math.tanh(slope * 4)))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      data[i] = encode(at(x - 1, y) - at(x + 1, y))
      data[i + 1] = encode(at(x, y - 1) - at(x, y + 1))
    }
  }
  const map = new DataTexture(data, size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
