import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three'
import { terrainTuning } from '../config/tuning.ts'
import { mapLayout } from '../config/map.ts'
import { compileMap, hillCover, type HillCover } from '../game/map.ts'

/** Metres one texel covers. The edge of a hill's cover fades over about this. */
const step = 7

/**
 * Where the layered hills stand, for the ground's shader: R is how far the ground
 * belongs to one, G the metres its beds are tilted by there, and B and A the heights
 * between which they are tilted.
 */
export function hillMap() {
  const map = compileMap(terrainTuning.map)
  const { minX, maxX, minZ, maxZ } = mapLayout.bounds
  const width = Math.ceil((maxX - minX) / step)
  const height = Math.ceil((maxZ - minZ) / step)
  const data = new Uint16Array(width * height * 4)
  const sample: HillCover = { cover: 0, dip: 0, from: 0, to: 0 }
  const read = (i: number, j: number) => {
    hillCover(minX + (i + 0.5) * step, minZ + (j + 0.5) * step, map, sample)
    if (!sample.cover) return
    const k = (j * width + i) * 4
    data[k] = DataUtils.toHalfFloat(sample.cover)
    data[k + 1] = DataUtils.toHalfFloat(sample.dip)
    data[k + 2] = DataUtils.toHalfFloat(sample.from)
    data[k + 3] = DataUtils.toHalfFloat(sample.to)
  }
  // Most of the map is open ground. Look at every other point, as on a chessboard, then at whatever lies
  // next to a hill, until all its edge is found.
  const seen = new Uint8Array(width * height)
  const next: number[] = []
  const look = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= width || j >= height || seen[j * width + i]) return
    seen[j * width + i] = 1
    read(i, j)
    if (data[(j * width + i) * 4]) next.push(i, j)
  }
  for (let j = 0; j < height; j++) for (let i = j & 1; i < width; i += 2) look(i, j)
  while (next.length) {
    const j = next.pop()!, i = next.pop()!
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) look(i + di, j + dj)
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType)
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping
  texture.magFilter = texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return { texture, minX, minZ, sizeX: width * step, sizeZ: height * step }
}
