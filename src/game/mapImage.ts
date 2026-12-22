/**
 * The pop-up map's picture (docs/map.md, "The map"): a top-down image of the
 * terrain, from the same heights and ground colours the 3D world draws, with a
 * hillshade on top. Built once, in a worker (src/scene/mapImageWorker.ts).
 * Row 0 is the north edge (smallest z).
 */
import { groundColor } from './groundColor.ts'
import { surfaceHeight, type TerrainConfig } from './terrain.ts'

export type MapImage = { width: number; height: number; rgba: Uint8ClampedArray }

export type MapImageBounds = { minX: number; maxX: number; minZ: number; maxZ: number }

/** Lit from the north-west and high, like the rendered map preview. */
const light = { x: -0.5, y: 0.75, z: -0.5 }
const lightLength = Math.hypot(light.x, light.y, light.z)

function toSrgb(linear: number): number {
  const c = Math.min(1, Math.max(0, linear))
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.round(v * 255)
}

/**
 * The terrain over `bounds` at `metresPerPixel`, as RGBA. `shade` (0..1) mixes in a
 * hillshade from the height grid, so relief reads from straight above.
 */
export function buildMapImage(config: TerrainConfig, bounds: MapImageBounds, metresPerPixel: number, shade: number): MapImage {
  const width = Math.max(1, Math.round((bounds.maxX - bounds.minX) / metresPerPixel))
  const height = Math.max(1, Math.round((bounds.maxZ - bounds.minZ) / metresPerPixel))
  const heights = new Float32Array(width * height)
  for (let row = 0; row < height; row += 1) {
    const z = bounds.minZ + (row + 0.5) * metresPerPixel
    for (let col = 0; col < width; col += 1) {
      heights[row * width + col] = surfaceHeight(bounds.minX + (col + 0.5) * metresPerPixel, z, config)
    }
  }
  const at = (row: number, col: number) =>
    heights[Math.min(height - 1, Math.max(0, row)) * width + Math.min(width - 1, Math.max(0, col))]
  const rgba = new Uint8ClampedArray(width * height * 4)
  const colour = new Float32Array(3)
  const normal = { x: 0, y: 1, z: 0 }
  for (let row = 0; row < height; row += 1) {
    const z = bounds.minZ + (row + 0.5) * metresPerPixel
    for (let col = 0; col < width; col += 1) {
      const x = bounds.minX + (col + 0.5) * metresPerPixel
      const dx = (at(row, col + 1) - at(row, col - 1)) / (2 * metresPerPixel)
      const dz = (at(row + 1, col) - at(row - 1, col)) / (2 * metresPerPixel)
      const length = Math.hypot(dx, 1, dz)
      normal.x = -dx / length
      normal.y = 1 / length
      normal.z = -dz / length
      const h = heights[row * width + col]
      groundColor(x, z, normal, config, colour, 0, h)
      // Flat ground stays as it is; slopes toward the light brighten, away darken.
      const lit = (normal.x * light.x + normal.y * light.y + normal.z * light.z) / lightLength
      const flat = light.y / lightLength
      const factor = Math.max(0.2, 1 + (lit - flat) * 2.2 * shade)
      const offset = (row * width + col) * 4
      rgba[offset] = toSrgb(colour[0] * factor)
      rgba[offset + 1] = toSrgb(colour[1] * factor)
      rgba[offset + 2] = toSrgb(colour[2] * factor)
      rgba[offset + 3] = 255
    }
  }
  return { width, height, rgba }
}

/**
 * The unexplored look from a sharp image: `factor` times coarser (a box average),
 * with only `saturation` of its colour and `brightness` of its light left. Drawn
 * scaled back up, it reads as blurred, low-grade imagery.
 */
export function lowQualityImage(image: MapImage, factor: number, saturation: number, brightness: number): MapImage {
  const width = Math.max(1, Math.ceil(image.width / factor))
  const height = Math.max(1, Math.ceil(image.height / factor))
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let y = row * factor; y < Math.min(image.height, (row + 1) * factor); y += 1) {
        for (let x = col * factor; x < Math.min(image.width, (col + 1) * factor); x += 1) {
          const o = (y * image.width + x) * 4
          r += image.rgba[o]
          g += image.rgba[o + 1]
          b += image.rgba[o + 2]
          n += 1
        }
      }
      r /= n
      g /= n
      b /= n
      const grey = 0.3 * r + 0.59 * g + 0.11 * b
      const o = (row * width + col) * 4
      rgba[o] = (grey + (r - grey) * saturation) * brightness
      rgba[o + 1] = (grey + (g - grey) * saturation) * brightness
      rgba[o + 2] = (grey + (b - grey) * saturation) * brightness
      rgba[o + 3] = 255
    }
  }
  return { width, height, rgba }
}
