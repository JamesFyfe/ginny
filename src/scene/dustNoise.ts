import { Data3DTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { periodicValue } from './grainTexture.ts'

/** Stretch values to 0..1. */
function level(values: Float32Array): Float32Array {
  let low = Infinity
  let high = -Infinity
  for (const v of values) {
    low = Math.min(low, v)
    high = Math.max(high, v)
  }
  return values.map((v) => (v - low) / (high - low))
}

/** Round puffs packed together, one to a cell, filling a cube `size` texels and `cells` cells a side. It repeats. */
function puffs(size: number, cells: number, seed: number): Float32Array {
  const points = new Float32Array(cells ** 3 * 3)
  for (let i = 0; i < points.length; i += 1) points[i] = hash2(i, cells, seed)
  const out = new Float32Array(size ** 3)
  const step = cells / size
  for (let z = 0, n = 0; z < size; z += 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1, n += 1) {
        const px = x * step
        const py = y * step
        const pz = z * step
        let best = 4
        for (let k = Math.floor(pz) - 1; k <= pz + 1; k += 1) {
          for (let j = Math.floor(py) - 1; j <= py + 1; j += 1) {
            for (let i = Math.floor(px) - 1; i <= px + 1; i += 1) {
              const cell = (((k + cells) % cells) * cells + ((j + cells) % cells)) * cells + ((i + cells) % cells)
              const dx = i + points[cell * 3] - px
              const dy = j + points[cell * 3 + 1] - py
              const dz = k + points[cell * 3 + 2] - pz
              best = Math.min(best, dx * dx + dy * dy + dz * dz)
            }
          }
        }
        out[n] = 1 - Math.sqrt(best)
      }
    }
  }
  return out
}

/** Cells of smooth noise a side in the volume's blue channel. */
const smoothCells = 4

/**
 * A repeating cube of billows for clouds of dust: red big puffs with smaller ones on
 * them, green finer puffs, blue smooth noise to bend them.
 */
function billowVolume(size = 64): Data3DTexture {
  const big = puffs(size, 4, 71)
  const middle = puffs(size, 8, 72)
  const small = puffs(size, 16, 73)
  const red = level(big.map((v, i) => v * 0.68 + middle[i] * 0.32))
  const green = level(middle.map((v, i) => v * 0.62 + small[i] * 0.38))
  const pixels = new Uint8Array(size ** 3 * 4)
  const step = smoothCells / size
  for (let z = 0, n = 0; z < size; z += 1) {
    // Between two sheets of smooth noise.
    const sheet = Math.floor(z * step)
    const t = z * step - sheet
    const ease = t * t * (3 - 2 * t)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1, n += 1) {
        const a = periodicValue(x * step, y * step, smoothCells, 80 + sheet)
        const b = periodicValue(x * step, y * step, smoothCells, 80 + ((sheet + 1) % smoothCells))
        pixels[n * 4] = red[n] * 255
        pixels[n * 4 + 1] = green[n] * 255
        pixels[n * 4 + 2] = (a + (b - a) * ease) * 255
        pixels[n * 4 + 3] = 255
      }
    }
  }
  const volume = new Data3DTexture(pixels, size, size, size)
  volume.format = RGBAFormat
  volume.wrapS = volume.wrapT = volume.wrapR = RepeatWrapping
  volume.magFilter = volume.minFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}

let billows: Data3DTexture | undefined

/** The billows shared by the storm's cloud and the dust devil. Made when first wanted; lives as long as the page. */
export function sharedBillows(): Data3DTexture {
  billows ??= billowVolume()
  return billows
}

/** A repeating tile of soft, wispy noise: red and green are two unrelated fields, about 0.5 on average. */
function wispTile(size = 256): DataTexture {
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const v = y / size
      const field = (seed: number) => {
        let sum = 0
        let share = 0.5
        for (let cells = 6; cells <= 48; cells *= 2, share /= 2) sum += share * periodicValue(u * cells, v * cells, cells, seed + cells)
        return sum / 0.9375
      }
      const i = (y * size + x) * 4
      pixels[i] = field(91) * 255
      pixels[i + 1] = field(191) * 255
      pixels[i + 3] = 255
    }
  }
  const tile = new DataTexture(pixels, size, size, RGBAFormat)
  tile.wrapS = tile.wrapT = RepeatWrapping
  tile.magFilter = LinearFilter
  tile.minFilter = LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

/** Shared by the haze, the ground and the dust near the camera. Lives as long as the page. */
export const wisps = wispTile()
