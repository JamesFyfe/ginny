import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { periodicValue } from './grainTexture.ts'

// Store negative height gradients in RG so mipmaps average the slopes
// before lighting. Wrap the stencil across the tile edges.
function surfaceTexture(pixels: Uint8Array, heights: Float32Array, size: number) {
  const mask = size - 1 // Both tiles have power-of-two dimensions.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const dx = heights[y * size + ((x - 1) & mask)] - heights[y * size + ((x + 1) & mask)]
      const dy = heights[((y - 1) & mask) * size + x] - heights[((y + 1) & mask) * size + x]
      pixels[i * 4] = Math.max(0, Math.min(255, Math.round(128 + 64 * dx)))
      pixels[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(128 + 64 * dy)))
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

// B stores fractured bedrock, A controls dust cover.
export function lakeTexture() {
  const size = 512
  const heights = new Float32Array(size * size)
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const noise = (n: number) => periodicValue(u * n, v * n, n, 861 + n) - 0.5
      const coarse = noise(8) + 0.54 * noise(16)
      const fine = noise(32) + 0.6 * noise(64) + 0.45 * noise(128) + 0.33 * noise(256)
      const joint = Math.max(0, 1 - 14 * Math.abs(coarse + fine * 0.21))
      const i = (y * size + x) * 4
      pixels[i + 2] = Math.max(0, Math.min(255, 139 + 95 * fine + 65 * coarse - 86 * joint))
      heights[i / 4] = pixels[i + 2] * (0.31 * size / (13 * 255))
      pixels[i + 3] = Math.max(0, Math.min(255, 128 + 157 * coarse + 47 * fine))
    }
  }

  return surfaceTexture(pixels, heights, size)
}

// Four metres across. Heights are measured in texels. Keep pebble contrast
// in B separate from sand in A so drifting dust can partially bury the stones.
export function sandTexture() {
  const size = 1024
  const heights = new Float32Array(size * size)
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const u = x / size, v = y / size
      const warp = periodicValue(u * 7, v * 7, 7, 71) - 0.5
      const drift = periodicValue(u * 8 + warp, v * 24 + warp * 2, 8, 75) - 0.5
      const clumps = periodicValue(u * 96, v * 96, 96, 76) - 0.5
      const grit = periodicValue(u * 384, v * 384, 384, 79) - 0.5
      const grain = hash2(x, y, 77) - 0.5
      const ripple = Math.sin(2 * Math.PI * (v * 29 + u * 6 + warp + drift * 0.28))
      const ridge = ripple * Math.max(0, warp + 0.18)
      heights[i] = ridge * 0.85 + clumps * 0.48 + grit * 0.28 + grain * 0.13
      pixels[i * 4 + 2] = 128
      pixels[i * 4 + 3] = 128 + drift * 43 + ridge * 35 + clumps * 35 + grit * 44 + grain * 53
    }
  }

  for (let k = 0; k < 3800; k++) {
    const cx = hash2(k, 1, 837) * size, cy = hash2(k, 2, 837) * size
    const radius = 2.6 + 12 * hash2(k, 3, 837) ** 5
    const angle = Math.PI * hash2(k, 4, 837)
    const c = Math.cos(angle) / radius, s = Math.sin(angle) / radius
    const aspect = 1 + 0.9 * hash2(k, 5, 837)
    const shade = 165 * hash2(k, 6, 837) - 100
    const tilt = hash2(k, 7, 837) * 0.4 - 0.2
    const reach = radius * 1.5
    for (let y = Math.floor(cy - reach); y <= cy + reach; y++) {
      for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
        const u = (x - cx) * c + (y - cy) * s
        const v = ((y - cy) * c - (x - cx) * s) * aspect
        const facet = Math.max(Math.abs(u), Math.abs(v), 0.68 * Math.abs(u + v), 0.8 * Math.abs(u - v))
        const d = facet * 0.58 + Math.sqrt(u * u + v * v) * 0.42
        if (d > 1.22) continue
        const i = ((y + size) % size) * size + (x + size) % size
        const cap = 0.49 + tilt * u - d * d * 0.24
        const height = radius * Math.min(cap, 0.88 * (1 - d))
        if (heights[i] > Math.max(0.2, height)) continue
        heights[i] = Math.max(heights[i], height)
        const rim = Math.max(0, 1 - Math.abs(d - 0.95) * 4)
        const body = Math.min(1, Math.max(0, (1 - d) * 5))
        pixels[i * 4 + 2] = 128 + shade * body - 43 * rim
      }
    }
  }
  return surfaceTexture(pixels, heights, size)
}

// Wind from the north leaves roughly east-west ripple crests. Sample A
// separately at landscape scale to vary the extent of dark sand sheets.
export function driftTexture() {
  const size = 512
  const heights = new Float32Array(size * size)
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const u = x / size, v = y / size
      const noise = (n: number) => periodicValue(u * n, v * n, n, 528 + n) - 0.5
      const sweep = noise(4) + 0.45 * noise(8)
      const warp = periodicValue(8 * u, 16 * v, 8, 530) - 0.5
      const phase = 2 * Math.PI * (v * 36 + sweep * 3 + warp * 0.85)
      const crest = Math.sin(phase) - 0.24 * Math.sin(2 * phase)
      const ridge = crest * Math.max(0, 0.53 + noise(16) + sweep * 0.5)
      heights[i] = ridge * 0.58
      pixels[i * 4 + 2] = 128 + ridge * 59
      pixels[i * 4 + 3] = Math.min(255, Math.max(0, 128 + 158 * (sweep + 0.26 * noise(16) + 0.13 * noise(32))))
    }
  }
  return surfaceTexture(pixels, heights, size)
}
