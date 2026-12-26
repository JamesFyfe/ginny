import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three'
import { terrainTuning } from '../config/tuning.ts'
import { lavaAt, lavaSample } from '../game/lava.ts'
import { compileMap } from '../game/map.ts'
import { periodicValue } from './grainTexture.ts'

/** Metres one tile of the ropes covers, across the flow and along it. */
const tile = { across: 21, along: 70 }

/**
 * A tile of frozen lava, u across the flow and v along it: long drawn-out
 * strands, folded into ropes where the skin wrinkled, broken by cooling cracks.
 * RG hold the surface slope, B the shade and A the cracks.
 */
export function lavaTexture() {
  const size = 512
  const heights = new Float32Array(size * size)
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const noise = (nu: number, seed: number) => periodicValue(u * nu, v * nu, nu, seed) - 0.5
      const sway = noise(4, 881) + 0.5 * noise(8, 882)
      // The tile is longer than it is wide, which draws the strands out along the flow.
      const strand = (n: number, seed: number) => 1 - Math.abs(2 * periodicValue(u * n + sway * n * 0.16, v * n, n, seed) - 1)
      const strands = 0.6 * strand(8, 883) + 0.4 * strand(16, 884)
      const bow = Math.sin(u * Math.PI * 2 * 3 + 2.4 * sway)
      const rope = Math.abs(Math.sin(Math.PI * (22 * v + 0.55 * bow + 1.5 * sway)))
      const folded = Math.min(1, Math.max(0, 0.5 + 2.6 * noise(5, 885)))
      const grit = noise(64, 886) + 0.6 * noise(128, 887)
      const crack = Math.max(0, 1 - 22 * Math.abs(noise(9, 888) + 0.35 * noise(27, 889)))
      const i = y * size + x
      const h = 0.62 * strands * (1 - 0.5 * folded) + 0.34 * rope * folded + 0.12 * grit - 0.3 * crack
      heights[i] = h
      pixels[i * 4 + 2] = Math.min(255, Math.max(0, 128 + 210 * (h - 0.4)))
      pixels[i * 4 + 3] = 255 * crack
    }
  }
  const mask = size - 1
  const encode = (slope: number) => Math.round(127.5 * (1 + Math.max(-1, Math.min(1, slope / 1.6))))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const du = heights[y * size + ((x - 1) & mask)] - heights[y * size + ((x + 1) & mask)]
      const dv = heights[((y - 1) & mask) * size + x] - heights[((y + 1) & mask) * size + x]
      pixels[i * 4] = encode((du * 0.7 * size) / (2 * tile.across))
      pixels[i * 4 + 1] = encode((dv * 0.7 * size) / (2 * tile.along))
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

/** Finest spacing of lavaMap, metres, and the most texels along its longer side. */
const mapStep = 4
const mapTexels = 1024

/**
 * Where the flows lie, for the material: RG are the rope tile's coordinates at
 * each point and BA the direction across the flow. Its length is 0 off the flow, and
 * in the seam where one flow meets another, 0.5 at the margin and 1 from `lavaMargin` metres in.
 */
export const lavaMargin = 26

export function lavaMap() {
  const { lava } = compileMap(terrainTuning.map).volcano
  const minX = Math.min(...lava.map((flow) => flow.reach.minX))
  const minZ = Math.min(...lava.map((flow) => flow.reach.minZ))
  const sizeX = Math.max(...lava.map((flow) => flow.reach.maxX)) - minX
  const sizeZ = Math.max(...lava.map((flow) => flow.reach.maxZ)) - minZ
  const step = Math.max(mapStep, Math.max(sizeX, sizeZ) / mapTexels)
  const width = Math.ceil(sizeX / step)
  const height = Math.ceil(sizeZ / step)
  const cover = new Float32Array(width * height)
  const across = new Float32Array(width * height)
  const along = new Float32Array(width * height)
  const data = new Uint16Array(width * height * 4)
  const sample = lavaSample()
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i
      lavaAt(minX + (i + 0.5) * step, minZ + (j + 0.5) * step, lava, sample)
      cover[k] = sample.cover
      if (!sample.cover) continue
      across[k] = sample.across
      along[k] = sample.along
    }
  }
  // Metres in from the edge, near enough: one sweep each way.
  const inside = new Float32Array(width * height)
  for (let k = width; k < inside.length; k++) if (cover[k]) inside[k] = Math.min(lavaMargin, step + Math.min(inside[k - 1], inside[k - width]))
  for (let k = inside.length - width - 1; k >= 0; k--) inside[k] = Math.min(inside[k], step + Math.min(inside[k + 1], inside[k + width]))
  const ways = [1, -1, width, -width]
  for (let j = 2; j < height - 2; j++) {
    for (let i = 2; i < width - 2; i++) {
      const k = j * width + i
      if (!cover[k]) {
        // Carry the ropes on past the edge, or the texture would squeeze them up against it.
        const way = ways.find((way) => cover[k + way] && cover[k + 2 * way])
        if (way === undefined) continue
        data[k * 4] = DataUtils.toHalfFloat((2 * across[k + way] - across[k + 2 * way]) / tile.across)
        data[k * 4 + 1] = DataUtils.toHalfFloat((2 * along[k + way] - along[k + 2 * way]) / tile.along)
        continue
      }
      data[k * 4] = DataUtils.toHalfFloat(across[k] / tile.across)
      data[k * 4 + 1] = DataUtils.toHalfFloat(along[k] / tile.along)
      // Each flow counts from its own source. Where two meet the count jumps, so dust fills the seam.
      if (ways.some((way) => cover[k + way] && Math.max(Math.abs(across[k + way] - across[k]), Math.abs(along[k + way] - along[k])) > 3.5 * step)) continue
      const slope = (one: number, other: number) => (cover[one] ? across[one] : across[k]) - (cover[other] ? across[other] : across[k])
      const dx = slope(k + 1, k - 1)
      const dz = slope(k + width, k - width)
      const length = (Math.hypot(dx, dz) || 1) / (cover[k] * (0.5 + 0.5 * inside[k] / lavaMargin))
      data[k * 4 + 2] = DataUtils.toHalfFloat(dx / length)
      data[k * 4 + 3] = DataUtils.toHalfFloat(dz / length)
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType)
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping
  texture.magFilter = texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return { texture, minX, minZ, sizeX: width * step, sizeZ: height * step }
}
