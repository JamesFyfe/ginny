/**
 * The ground as square chunks, each built at one of a few levels of detail.
 *
 * Chunks line up with the physics height tiles (heightTiles.ts): the finest
 * level samples the same grid and cuts cells along the same diagonal, so
 * the nearest ground is exactly the surface the craft collides with. Coarser
 * levels halve the grid each step, and steep chunks hold the finer ones
 * further out (see lodsFor). A skirt hangs from every chunk edge so neighbours
 * at different levels never show a crack.
 */
import { compileMap, openingEdge, rimNormal, tubeFloorAt } from './map.ts'
import { openingRim } from './rim.ts'
import { groundColor } from './groundColor.ts'
import { tileSize, tileSpacing, type HeightTile } from './heightTiles.ts'
import { writeTrackFrame } from './siteGround.ts'
import { wheelFrames } from './wheelTracks.ts'
import { fineSpacing, isSandChunk, terrainChunkSize, terrainHeight, type TerrainConfig } from './terrain.ts'

/** Chunk edge, metres. Two height tiles across. */
export const chunkSize = terrainChunkSize
const tilesPerChunk = chunkSize / tileSize

export type ChunkLod = {
  /** Cells along one chunk edge. */
  cells: number
  /** Camera distance, metres, out to which this level is used. */
  until: number
}

/**
 * Finest first. Level 0 matches the collider. The survey camera sits a couple
 * of kilometres up, so level 3 still covers the whole map from there.
 */
export const chunkLods: readonly ChunkLod[] = [
  { cells: chunkSize / tileSpacing, until: 110 },
  { cells: chunkSize / tileSpacing / 2, until: 260 },
  { cells: chunkSize / tileSpacing / 4, until: 600 },
  { cells: chunkSize / tileSpacing / 8, until: 3400 },
  { cells: chunkSize / tileSpacing / 16, until: Number.POSITIVE_INFINITY },
]

/**
 * The only level plain-sand chunks are built at (see isSandChunk). Its spacing
 * is heightTiles' sandTileSpacing, so the coarse collider matches the mesh.
 */
export const sandLod = chunkLods.length - 1

/** The level whose error is measured, and the metres between the samples it is measured against. */
const errorLod = 3
const errorSpacing = chunkSize / chunkLods[errorLod].cells
const errorStep = errorSpacing / 2
/**
 * Height a drawn triangle may miss the ground by, per metre from the camera.
 * About 4 pixels on a 1080-line screen.
 */
const errorTolerance = 0.004

/** Fraction of a level's range the camera must cross back before it switches, so edges do not flicker. */
const hysteresis = 0.08

export type ChunkSpec = { ix: number; iz: number; minX: number; minZ: number }

export type ChunkArrays = {
  ix: number
  iz: number
  lod: number
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  /** Three per vertex: where it lies on a dust-devil track (writeTrackFrame). */
  tracks: Float32Array
  /** Three per vertex: where it lies on the line Percy drives (wheelFrames). */
  wheels: Float32Array
  indices: Uint32Array
  minY: number
  maxY: number
  /** Metres by which errorLod's triangles miss the ground at worst. 0 on plain sand. */
  error: number
  /** Level 0 only: the height tiles inside the chunk, for the physics cache. */
  tiles?: HeightTile[]
}

/** Every chunk that touches the rectangle. Chunks start at multiples of chunkSize from the origin. */
export function chunkGrid(bounds: { minX: number; maxX: number; minZ: number; maxZ: number }): ChunkSpec[] {
  const out: ChunkSpec[] = []
  const x0 = Math.floor(bounds.minX / chunkSize)
  const x1 = Math.ceil(bounds.maxX / chunkSize) - 1
  const z0 = Math.floor(bounds.minZ / chunkSize)
  const z1 = Math.ceil(bounds.maxZ / chunkSize) - 1
  for (let iz = z0; iz <= z1; iz += 1) {
    for (let ix = x0; ix <= x1; ix += 1) out.push({ ix, iz, minX: ix * chunkSize, minZ: iz * chunkSize })
  }
  return out
}

/**
 * Distance from the camera to the chunk's box. Height counts, so a camera
 * high over the map sees everything at a coarse level.
 */
export function chunkDistance(
  chunk: ChunkSpec,
  camera: { x: number; y: number; z: number },
  minY = 0,
  maxY = 0,
): number {
  const dx = Math.max(chunk.minX - camera.x, 0, camera.x - (chunk.minX + chunkSize))
  const dz = Math.max(chunk.minZ - camera.z, 0, camera.z - (chunk.minZ + chunkSize))
  const dy = Math.max(minY - camera.y, 0, camera.y - maxY)
  return Math.hypot(dx, dy, dz)
}

/** Level for a distance. Pass the current level to hold it near a boundary. */
export function pickLod(distance: number, current = -1, lods: readonly ChunkLod[] = chunkLods): number {
  let level = lods.length - 1
  for (let index = 0; index < lods.length; index += 1) {
    if (distance < lods[index].until) {
      level = index
      break
    }
  }
  if (current < 0 || current === level) return level
  // Stay on the current level until the camera is clearly past its edge.
  if (level > current && distance < lods[current].until * (1 + hysteresis)) return current
  if (level < current && current > 0 && distance > lods[current - 1].until * (1 - hysteresis)) return current
  return level
}

/**
 * The levels for a chunk whose errorLod triangles miss the ground by `error`
 * metres. Cells that straddle a cliff turn its edge into saw teeth, so each
 * finer level is held until the next one's error is too small to see. The
 * error about halves with the cells. Level 0 is for the collider, not looks.
 */
export function lodsFor(error: number): readonly ChunkLod[] {
  if (error <= 0) return chunkLods
  return chunkLods.map((lod, level) =>
    level === 0 ? lod : { ...lod, until: Math.max(lod.until, (error * 2 ** (level + 1 - errorLod)) / errorTolerance) },
  )
}

/** Whether to cut a cell (x0, z0)–(x1, z1) instead of (x0, z1)–(x1, z0): along the contour, so a slope does not zigzag. */
function cutsAcross(h00: number, h10: number, h01: number, h11: number): boolean {
  return Math.abs(h00 - h11) < Math.abs(h10 - h01)
}

/** The most errorLod's triangles miss the ground by. `height` takes metres from the chunk's corner. */
function coarseError(height: (x: number, z: number) => number): number {
  const points = chunkSize / errorStep + 1
  const h = new Float32Array(points * points)
  for (let i = 0; i < points; i += 1) {
    for (let j = 0; j < points; j += 1) h[i * points + j] = height(i * errorStep, j * errorStep)
  }
  let worst = 0
  // Every sample between the coarse ones is the middle of a cell edge or of its cut.
  for (let i = 0; i < points; i += 1) {
    for (let j = 0; j < points; j += 1) {
      const v = i * points + j
      let drawn: number
      if (i % 2 && j % 2) {
        const h00 = h[v - points - 1]
        const h10 = h[v + points - 1]
        const h01 = h[v - points + 1]
        const h11 = h[v + points + 1]
        drawn = cutsAcross(h00, h10, h01, h11) ? (h00 + h11) / 2 : (h10 + h01) / 2
      } else if (i % 2) drawn = (h[v - points] + h[v + points]) / 2
      else if (j % 2) drawn = (h[v - 1] + h[v + 1]) / 2
      else continue
      worst = Math.max(worst, Math.abs(drawn - h[v]))
    }
  }
  return worst
}

export function skirtDepth(spacing: number): number {
  return Math.max(2, spacing * 3)
}

/** Keep both sides of each lip on the metre grid when viewed from nearby. */
export function hasOpening(config: TerrainConfig, minX: number, minZ: number): boolean {
  if (!config.map) return false
  const map = compileMap(config.map)
  const touches = (p: { x: number; z: number }, reach: number) =>
    p.x + reach >= minX && p.x - reach <= minX + chunkSize &&
    p.z + reach >= minZ && p.z - reach <= minZ + chunkSize
  return touches(map.tube.points[1], 18) || map.skylights.some(({ p, radius }) => touches(p, radius + 10)) || touches(map.volcano.p, map.volcano.ventRadius + 10)
}

/**
 * Positions, normals, colours and indices for one chunk. Pure: runs in a
 * worker or in tests. Normals come from a ring of samples one cell outside the
 * chunk, so they agree with the neighbour's along the shared edge.
 */
export function buildChunk(config: TerrainConfig, ix: number, iz: number, lod: number): ChunkArrays {
  // Keep several samples across the rounded shoulder in the second
  // level too. Two-metre cells can turn an oblique cliff into teeth.
  const cells = lod <= 1
    ? chunkSize / (fineSpacing(config, ix, iz) * 2 ** lod)
    : chunkLods[Math.min(lod, chunkLods.length - 1)].cells
  const spacing = chunkSize / cells
  const minX = ix * chunkSize
  const minZ = iz * chunkSize
  const points = cells + 1
  const ring = points + 2

  const map = config.map && compileMap(config.map)
  const edge = hasOpening(config, minX, minZ) ? new Float32Array(points * points) : null

  // Heights with a one-cell border. Index (i + 1, j + 1) is grid point (i, j).
  const field = new Float32Array(ring * ring)
  for (let i = -1; i <= cells + 1; i += 1) {
    const x = minX + i * spacing
    for (let j = -1; j <= cells + 1; j += 1) {
      field[(i + 1) * ring + (j + 1)] = terrainHeight(x, minZ + j * spacing, config, true)
    }
  }
  const at = (i: number, j: number) => field[(i + 1) * ring + (j + 1)]
  const sand = isSandChunk(config, ix, iz)
  const error = sand ? 0 : coarseError((x, z) =>
    spacing <= errorStep ? at(x / spacing, z / spacing) : terrainHeight(minX + x, minZ + z, config, true))

  const edgeCount = cells * 4
  const vertexCount = points * points + edgeCount
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const colors = new Float32Array(vertexCount * 3)
  const tracks = new Float32Array(vertexCount * 3)
  const wheels = new Float32Array(vertexCount * 3)
  const writeWheelFrame = wheelFrames({ minX, maxX: minX + chunkSize, minZ, maxZ: minZ + chunkSize }, spacing)
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const normal = { x: 0, y: 1, z: 0 }

  // Grid vertex (i, j) is index i * points + j: x along i, z along j.
  for (let i = 0; i < points; i += 1) {
    const x = minX + i * spacing
    for (let j = 0; j < points; j += 1) {
      const z = minZ + j * spacing
      const y = at(i, j)
      const v = i * points + j
      if (edge && map) edge[v] = openingEdge(x, z, map)
      positions[v * 3] = x
      positions[v * 3 + 1] = y
      positions[v * 3 + 2] = z
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      const nx = at(i - 1, j) - at(i + 1, j)
      const nz = at(i, j - 1) - at(i, j + 1)
      const ny = 2 * spacing
      const length = Math.hypot(nx, ny, nz)
      normal.x = nx / length
      normal.y = ny / length
      normal.z = nz / length
      normals[v * 3] = normal.x
      normals[v * 3 + 1] = normal.y
      normals[v * 3 + 2] = normal.z
      groundColor(x, z, normal, config, colors, v * 3, y, false)
      writeTrackFrame(x, z, spacing, tracks, v * 3)
      writeWheelFrame(x, z, wheels, v * 3)
    }
  }

  // Walk the rim once, all the way round, and hang a skirt vertex under each rim vertex.
  const rim: number[] = []
  for (let i = 0; i < cells; i += 1) rim.push(i * points) // z = min edge, x rising
  for (let j = 0; j < cells; j += 1) rim.push(cells * points + j) // x = max edge, z rising
  for (let i = cells; i > 0; i -= 1) rim.push(i * points + cells) // z = max edge, x falling
  for (let j = cells; j > 0; j -= 1) rim.push(j) // x = min edge, z falling
  // A coarser neighbour can sit below this edge by its own error.
  const depth = Math.max(skirtDepth(spacing), lod === 0 ? 0 : error)
  const skirtStart = points * points
  rim.forEach((top, k) => {
    const v = skirtStart + k
    positions[v * 3] = positions[top * 3]
    // Beside a skylight the roof is thin, and a deep skirt would hang through it into the light.
    positions[v * 3 + 1] = positions[top * 3 + 1] - (edge ? Math.min(depth, Math.max(0, edge[top]) * 0.35) : depth)
    positions[v * 3 + 2] = positions[top * 3 + 2]
    for (let c = 0; c < 3; c += 1) {
      normals[v * 3 + c] = normals[top * 3 + c]
      colors[v * 3 + c] = colors[top * 3 + c]
      tracks[v * 3 + c] = tracks[top * 3 + c]
      wheels[v * 3 + c] = wheels[top * 3 + c]
    }
  })

  const clip = edge && openingRim(edge, vertexCount)
  const indices = new Uint32Array(cells * cells * 6 + edgeCount * 6)
  let n = 0
  // These are collided with, so they keep Rapier's cut.
  const collided = lod === 0 || sand
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const a = i * points + j
      const b = a + 1
      const c = a + points
      const d = c + 1
      // Split along (x0, z1)–(x1, z0), as Rapier does.
      if (clip && edge && (edge[a] < 0 || edge[b] < 0 || edge[c] < 0 || edge[d] < 0)) {
        clip.triangle(a, b, c)
        clip.triangle(b, d, c)
        continue
      }
      if (!collided && cutsAcross(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1))) {
        indices[n++] = a
        indices[n++] = b
        indices[n++] = d
        indices[n++] = a
        indices[n++] = d
        indices[n++] = c
        continue
      }
      indices[n++] = a
      indices[n++] = b
      indices[n++] = c
      indices[n++] = b
      indices[n++] = d
      indices[n++] = c
    }
  }
  for (let k = 0; k < edgeCount; k += 1) {
    const top0 = rim[k]
    const top1 = rim[(k + 1) % edgeCount]
    if (edge && (edge[top0] < 0 || edge[top1] < 0)) continue
    const low0 = skirtStart + k
    const low1 = skirtStart + ((k + 1) % edgeCount)
    // Wound to face out of the chunk, toward the neighbour whose crack it fills.
    indices[n++] = top0
    indices[n++] = top1
    indices[n++] = low0
    indices[n++] = top1
    indices[n++] = low1
    indices[n++] = low0
  }

  const result: ChunkArrays = { ix, iz, lod, positions, normals, colors, tracks, wheels, indices: indices.subarray(0, n), minY, maxY, error }
  if (clip && map && clip.indices.length) {
    result.positions = clip.extend(positions, 3)
    result.normals = clip.extend(normals, 3)
    result.colors = clip.extend(colors, 3)
    for (let i = vertexCount * 3; i < result.positions.length; i += 3) {
      const x = result.positions[i], z = result.positions[i + 2]
      const rim = rimNormal(x, z, map)
      result.normals.set([rim.x, rim.y, rim.z], i)
      groundColor(x, z, rim, config, result.colors, i, result.positions[i + 1], false)
    }
    result.tracks = clip.extend(tracks, 3)
    result.wheels = clip.extend(wheels, 3)
    result.indices = new Uint32Array(n + clip.indices.length)
    result.indices.set(indices.subarray(0, n))
    result.indices.set(clip.indices, n)
  }
  if (lod === 0) {
    // Keep the buried floor in the height cache, even under the intact plateau.
    result.tiles = sliceTiles((i, j) => {
      const x = minX + i * spacing
      const z = minZ + j * spacing
      if (map && (tubeFloorAt(x, z, map.tube) || (edge && openingEdge(x, z, map) < 5))) {
        return terrainHeight(x, z, config)
      }
      return at(i, j)
    }, ix, iz, cells / tilesPerChunk)
  }
  return result
}

/** The level-0 grid cut into the physics tiles it covers. Same samples, so the collider matches. */
function sliceTiles(at: (i: number, j: number) => number, ix: number, iz: number, tileCells: number): HeightTile[] {
  const tiles: HeightTile[] = []
  const points = tileCells + 1
  for (let a = 0; a < tilesPerChunk; a += 1) {
    for (let b = 0; b < tilesPerChunk; b += 1) {
      const heights = new Float32Array(points * points)
      for (let i = 0; i < points; i += 1) {
        for (let j = 0; j < points; j += 1) heights[i * points + j] = at(a * tileCells + i, b * tileCells + j)
      }
      const tx = ix * tilesPerChunk + a
      const tz = iz * tilesPerChunk + b
      tiles.push({ tx, tz, originX: tx * tileSize, originZ: tz * tileSize, points, heights })
    }
  }
  return tiles
}

/** Buffers to hand to postMessage without copying. */
export function chunkTransfer(chunk: ChunkArrays): ArrayBuffer[] {
  const buffers = [chunk.positions, chunk.normals, chunk.colors, chunk.tracks, chunk.wheels, chunk.indices].map(
    (array) => array.buffer as ArrayBuffer,
  )
  for (const tile of chunk.tiles ?? []) buffers.push(tile.heights.buffer as ArrayBuffer)
  return buffers
}
