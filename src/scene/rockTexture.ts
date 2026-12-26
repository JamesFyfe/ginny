import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { periodicValue } from './grainTexture.ts'

const size = 512

/** Distance to the nearest scattered point on a tile of `n` by `n` cells, in cells, and that point's own number. */
function periodicCell(u: number, v: number, n: number, seed: number): { near: number; pick: number } {
  const x = u * n
  const y = v * n
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let near = 9
  let pick = 0
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const cx = (ix + dx + n) % n
      const cy = (iy + dy + n) % n
      const d = Math.hypot(ix + dx + hash2(cx, cy, seed) - x, iy + dy + hash2(cx, cy, seed + 1) - y)
      if (d >= near) continue
      near = d
      pick = hash2(cx, cy, seed + 2)
    }
  }
  return { near, pick }
}

/**
 * Bare weathered stone: a gritty skin, wind pits in patches and a few hairline cracks.
 * RG hold the slope, B the tone and A how readily dust stays (high in the hollows).
 * 128 is neutral in all four, so distant rocks settle to their own colour.
 */
export function rockTexture(): DataTexture {
  const heights = new Float32Array(size * size)
  const tones = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const v = y / size
      const noise = (n: number, seed: number) => periodicValue(u * n, v * n, n, seed) - 0.5
      const broad = noise(5, 41) + 0.55 * noise(11, 42)
      const mid = noise(23, 43) + 0.6 * noise(47, 44)
      const grit = noise(97, 45) + 0.7 * noise(191, 46)
      const patch = Math.min(1, Math.max(0, noise(6, 47) * 3 + 0.45))
      let pit = 0
      for (const [n, seed] of [[26, 51], [58, 55]] as const) {
        const cell = periodicCell(u, v, n, seed)
        const wide = 0.2 + 0.28 * cell.pick
        if (cell.pick > 0.35) pit = Math.max(pit, 1 - (cell.near / wide) ** 2)
      }
      pit *= patch
      const crack = Math.max(0, 1 - Math.abs(noise(4, 61) + 0.35 * noise(13, 62) + 0.12 * noise(41, 63)) * 34)
      const i = y * size + x
      heights[i] = 3.4 * broad + 2.1 * mid + 0.95 * grit - 2.3 * pit - 1.5 * crack
      tones[i] = 0.42 * broad + 0.34 * mid + 0.42 * grit - 0.42 * pit - 0.4 * crack
    }
  }
  let toneMean = 0
  let heightMean = 0
  for (let i = 0; i < tones.length; i += 1) {
    toneMean += tones[i] / tones.length
    heightMean += heights[i] / heights.length
  }
  const byte = (value: number) => Math.max(0, Math.min(255, Math.round(value)))
  const mask = size - 1
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x
      const dx = heights[y * size + ((x - 1) & mask)] - heights[y * size + ((x + 1) & mask)]
      const dy = heights[((y - 1) & mask) * size + x] - heights[((y + 1) & mask) * size + x]
      pixels[i * 4] = byte(128 + 74 * dx)
      pixels[i * 4 + 1] = byte(128 + 74 * dy)
      pixels[i * 4 + 2] = byte(128 + 150 * (tones[i] - toneMean))
      pixels[i * 4 + 3] = byte(128 - 42 * (heights[i] - heightMean))
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
