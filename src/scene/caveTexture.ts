import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { periodicValue2 } from './strataTexture.ts'

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

function repeating(pixels: Uint8Array, width: number, height: number) {
  const texture = new DataTexture(pixels, width, height)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

/** Distance to the nearest edge between cooling plates, in plates. */
function plates(u: number, v: number) {
  const n = 7
  const x = ((u % 1) + 1) % 1 * n, y = ((v % 1) + 1) % 1 * n
  let first = Infinity, second = Infinity
  for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
      const a = (i + n) % n, b = (j + n) % n
      const d = Math.hypot(i + hash2(a, b, 822) - x, j + hash2(a, b, 823) - y)
      if (d < first) [first, second] = [d, first]
      else if (d < second) second = d
    }
  }
  return second - first
}

/** Metres one tile of the glazed skin covers, and the steepest slope it stores. */
export const skinTile = 4.2
export const skinSlope = 1.8

/**
 * The remelted skin of a lava tube, v upward: beads and runnels that sagged before
 * they set, pits between them, and a net of cooling cracks. RG hold the slope, B the
 * height and A the cracks.
 */
export function skinTexture() {
  const size = 512
  const heights = new Float32Array(size * size)
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const noise = (n: number, m: number, seed: number, du = 0, dv = 0) =>
        periodicValue2(((u + du + 1) % 1) * n, ((v + dv + 1) % 1) * m, n, m, seed)
      const bendU = 0.05 * (noise(6, 6, 811) - 0.5) + 0.016 * (noise(17, 17, 812) - 0.5)
      const bendV = 0.05 * (noise(6, 6, 813) - 0.5)
      const folds = noise(5, 4, 814, bendU, bendV)
      // Runnels are drawn out downward, and break into beads.
      const runnel = smooth(0.3, 0.85, noise(24, 10, 815, bendU, bendV))
      const bead = smooth(0.35, 0.85, noise(46, 32, 816, bendU, bendV))
      const fine = noise(96, 74, 817, bendU, 0)
      const pit = smooth(0.66, 0.92, noise(58, 48, 818))
      const crack = (1 - smooth(0.02, 0.09, plates(u + bendU * 0.7, v + bendV * 0.7))) * smooth(0.35, 0.6, noise(3, 3, 819))
      // Smooth glaze in places, heavily beaded in others.
      const rough = 0.35 + 0.65 * smooth(0.3, 0.65, noise(4, 4, 821))
      const h = 0.5 * folds + rough * (0.26 * runnel + 0.2 * bead) + 0.07 * fine - 0.17 * pit * rough - 0.08 * crack
      const i = y * size + x
      heights[i] = h
      pixels[i * 4 + 2] = Math.min(255, Math.max(0, 255 * h * 1.15))
      pixels[i * 4 + 3] = 255 * crack
    }
  }
  // 0.2 m from the bottom of a pit to the top of a bead.
  const scale = (0.2 * size) / (2 * skinTile * skinSlope)
  const encode = (rise: number) => Math.round(127.5 * (1 + Math.max(-1, Math.min(1, rise * scale))))
  const mask = size - 1
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      pixels[i * 4] = encode(heights[y * size + ((x + 1) & mask)] - heights[y * size + ((x - 1) & mask)])
      pixels[i * 4 + 1] = encode(heights[((y + 1) & mask) * size + x] - heights[((y - 1) & mask) * size + x])
    }
  }
  return repeating(pixels, size, size)
}

/** Metres the stains cover along the passage, and up the wall. */
export const stainTile = { along: 64, up: 7 }

/**
 * Stains on the walls, u along the passage and v up it, in long streaks where lava
 * stood and minerals seeped. R is rust, G pale crust, B dark glaze.
 */
export function stainTexture() {
  const width = 256, height = 512
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width, v = y / height
      const noise = (n: number, m: number, seed: number) => periodicValue2(u * n, ((v + 0.02 * Math.sin(u * Math.PI * 4) + 1) % 1) * m, n, m, seed)
      const rust = 0.5 * noise(3, 5, 831) + 0.3 * noise(5, 17, 832) + 0.2 * noise(9, 60, 833)
      const pale = 0.55 * noise(4, 23, 834) + 0.45 * noise(11, 70, 835)
      const dark = 0.55 * noise(3, 13, 836) + 0.45 * noise(8, 46, 837)
      pixels.set([
        255 * smooth(0.36, 0.66, rust),
        255 * smooth(0.62, 0.8, pale) * smooth(0.35, 0.6, noise(5, 3, 838)),
        255 * smooth(0.5, 0.74, dark),
        255,
      ], (y * width + x) * 4)
    }
  }
  return repeating(pixels, width, height)
}
