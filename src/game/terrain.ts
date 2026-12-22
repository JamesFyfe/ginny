import type { MapLayout } from '../config/map.ts'
import type { PlayAreaLayout } from '../config/playArea.ts'
import { compileMap, erodedHill, openingEdge, mapBroadHeight, mapHeight, mapRockiness, quarryInset } from './map.ts'
import { sandTileSpacing, tileSize, tileSpacing } from './heightTiles.ts'
import { fbm } from './noise.ts'
import { playCoverage, playDetail } from './playArea.ts'
import { clamp, normalize, type Vec3 } from './vec.ts'

export type TerrainHill = {
  x: number
  z: number
  /** Half-width of the short axis, metres. */
  radius: number
  height: number
  /** Long-axis direction, radians. */
  yaw?: number
  /** Length divided by width. 1 is round. */
  stretch?: number
  seed?: number
  /** Fraction of the radius that is a level top, 0–1. 0 is a dome. */
  flat?: number
}

export type TerrainConfig = {
  size: number
  segments: number
  padRadius: number
  padFeather: number
  seed: number
  layers: readonly { wavelength: number; amplitude: number; octaves: number }[]
  rockWavelength: number
  rockOctaves: number
  rockThreshold: number
  /** Isolated mounds. Empty on configs that are only a noise field. */
  hills?: readonly TerrainHill[]
  /** Whole-map layout beyond the detailed patch. Adds nothing near the pad. */
  map?: MapLayout
  /** Where full terrain is drawn. Past it the ground is the map's broad level only. */
  playArea?: PlayAreaLayout
}

export type TerrainSampler = {
  height(x: number, z: number): number
  surfaceHeight?(x: number, z: number): number
  normal(x: number, z: number): Vec3
  /** Metres between collider samples for the height tile at (tx, tz). Plain sand is sampled coarsely. */
  tileSpacing?(tx: number, tz: number): number
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const span = edge1 - edge0
  if (span <= 0) return value >= edge1 ? 1 : 0
  const t = Math.min(1, Math.max(0, (value - edge0) / span))
  return t * t * (3 - 2 * t)
}

function padFade(x: number, z: number, config: TerrainConfig): number {
  return smoothstep(config.padRadius, config.padRadius + config.padFeather, Math.hypot(x, z))
}

function relief(x: number, z: number, config: TerrainConfig): number {
  let height = 0
  for (const layer of config.layers) {
    height += fbm(x, z, layer.wavelength, layer.octaves, config.seed) * layer.amplitude
  }
  return height
}

/**
 * Ellipse coordinate. `t` is 0 at the middle and 1 at the rim.
 * `across` is the signed short-axis offset, used to steepen one side.
 */
function hillFrame(
  x: number,
  z: number,
  hill: TerrainHill,
): { t: number; across: number; along: number } | undefined {
  if (hill.radius <= 0) return undefined
  const dx = x - hill.x
  const dz = z - hill.z
  const yaw = hill.yaw ?? 0
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const along = dx * c + dz * s
  const across = -dx * s + dz * c
  const stretch = Math.max(1, hill.stretch ?? 1)
  const t = Math.hypot(along / stretch, across) / hill.radius
  if (t >= 1) return undefined
  return { t, across, along }
}

/**
 * Low, lopsided ridge. Real Jezero rises near the landing site are short
 * hummocks, not round domes, so the crest is lumpy and one flank is steeper.
 */
function mounds(x: number, z: number, config: TerrainConfig): number {
  let height = 0
  for (const hill of config.hills ?? []) {
    const frame = hillFrame(x, z, hill)
    if (!frame) continue
    const flat = Math.min(0.95, Math.max(0, hill.flat ?? 0))
    const seed = hill.seed ?? 1
    const profile = erodedHill(x, z, frame.t, flat, hill.radius, seed)
    const tilt = 0.16 * frame.across / hill.radius + 0.1 * Math.sin(frame.along / hill.radius * 2.4)
    height += hill.height * profile * (1 + tilt * smoothstep(flat, flat + 0.36, frame.t))
  }
  return height
}

/** Share of the full terrain at a point: 1 in the play area, 0 on the plain sand past it. */
export function terrainDetail(x: number, z: number, config: TerrainConfig): number {
  return config.playArea ? playDetail(x, z, config.playArea) : 1
}

function fullHeight(x: number, z: number, config: TerrainConfig, surface: boolean): number {
  const fade = padFade(x, z, config)
  if (fade === 0) return 0
  const map = config.map ? mapHeight(x, z, config.map, surface) : 0
  return (relief(x, z, config) + mounds(x, z, config)) * fade + map
}

export function terrainHeight(x: number, z: number, config: TerrainConfig, surface = false): number {
  const detail = terrainDetail(x, z, config)
  if (detail >= 1) return fullHeight(x, z, config, surface)
  const soften = config.playArea ? (1 - detail) * config.playArea.sandSoften : 0
  const broad = config.map ? mapBroadHeight(x, z, config.map, soften) : 0
  if (detail <= 0) return broad
  return broad + (fullHeight(x, z, config, surface) - broad) * detail
}

/** Height visible from orbit, including the floor through open skylights. */
export function surfaceHeight(x: number, z: number, config: TerrainConfig): number {
  const open = config.map && openingEdge(x, z, compileMap(config.map)) < 0
  return terrainHeight(x, z, config, !open)
}

/**
 * Height from the local relief and hummocks only, without the map's broad
 * regions. Rock scatter reads this so a high plateau is not one big hillside.
 */
export function terrainLocalHeight(x: number, z: number, config: TerrainConfig): number {
  const fade = padFade(x, z, config)
  if (fade === 0) return 0
  const detail = terrainDetail(x, z, config)
  if (detail <= 0) return 0
  return (relief(x, z, config) + mounds(x, z, config)) * fade * detail
}

export function terrainNormal(x: number, z: number, config: TerrainConfig, height = terrainHeight): Vec3 {
  const step = 0.5
  const dhdx = (height(x + step, z, config) - height(x - step, z, config)) / (2 * step)
  const dhdz = (height(x, z + step, config) - height(x, z - step, config)) / (2 * step)
  return normalize({ x: -dhdx, y: 1, z: -dhdz })
}

export function terrainRockiness(x: number, z: number, config: TerrainConfig): number {
  const fade = padFade(x, z, config)
  if (fade === 0) return 0
  const field = fbm(x, z, config.rockWavelength, config.rockOctaves, config.seed) * 0.5 + 0.5
  const shaped = smoothstep(config.rockThreshold - 0.08, config.rockThreshold + 0.12, field)
  let hillRock = 0
  for (const hill of config.hills ?? []) {
    const frame = hillFrame(x, z, hill)
    if (!frame) continue
    const dome = 0.5 * (1 + Math.cos(Math.PI * frame.t))
    hillRock = Math.max(hillRock, dome)
  }
  const patch = config.map ? mapRockiness(x, z, config.map) : 0
  return Math.min(1, Math.max(shaped, hillRock * 0.95, patch) * fade * terrainDetail(x, z, config))
}

export function sampleSurface(
  x: number,
  z: number,
  config: TerrainConfig,
): { height: number; rockiness: number; slope: number } {
  const normal = terrainNormal(x, z, config)
  return {
    height: terrainHeight(x, z, config),
    rockiness: terrainRockiness(x, z, config),
    slope: Math.acos(clamp(normal.y, -1, 1)),
  }
}

export function terrainBounds(config: TerrainConfig): {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
} {
  const half = config.size / 2
  return { minX: -half, maxX: half, minZ: -half, maxZ: half }
}

/** Terrain chunk edge, metres: two height tiles. terrainChunks.ts meshes the ground in these. */
export const terrainChunkSize = tileSize * 2

/**
 * True when the whole chunk is plain sand: no full terrain and no rocks touch
 * it. Such chunks are meshed and collided coarsely.
 */
export function isSandChunk(config: TerrainConfig, ix: number, iz: number): boolean {
  if (!config.playArea) return false
  const minX = ix * terrainChunkSize
  const minZ = iz * terrainChunkSize
  return (
    playCoverage({ minX, maxX: minX + terrainChunkSize, minZ, maxZ: minZ + terrainChunkSize }, config.playArea) ===
    'sand'
  )
}

/** A height tile is sand when its chunk is, so the collider always matches the drawn mesh. */
export function isSandTile(config: TerrainConfig, tx: number, tz: number): boolean {
  const perChunk = terrainChunkSize / tileSize
  return isSandChunk(config, Math.floor(tx / perChunk), Math.floor(tz / perChunk))
}

/** Half-metre cells resolve the rounded shoulder of the crater. Check
 * across the chunk, including a margin for bends between sample points. */
export function fineSpacing(config: TerrainConfig, ix: number, iz: number): number {
  if (!config.map) return tileSpacing
  const { at, radius } = config.map.quarry
  const cx = (ix + 0.5) * terrainChunkSize, cz = (iz + 0.5) * terrainChunkSize
  const distance = Math.hypot(cx - at[0], cz + at[1])
  if (Math.abs(distance - radius) > terrainChunkSize + 116) return tileSpacing
  for (let i = 0; i <= terrainChunkSize; i += 16) {
    for (let j = 0; j <= terrainChunkSize; j += 16) {
      const inset = quarryInset(ix * terrainChunkSize + i, iz * terrainChunkSize + j, config.map)
      if (Math.abs(inset - 8) < 30) return 0.5
    }
  }
  return tileSpacing
}

const samplers = new WeakMap<TerrainConfig, TerrainSampler>()

/** One sampler per config, so height caches keyed on it are shared by the scene and the physics. */
export function createTerrain(config: TerrainConfig): TerrainSampler {
  const known = samplers.get(config)
  if (known) return known
  const sampler: TerrainSampler = {
    height(x, z) {
      return terrainHeight(x, z, config)
    },
    surfaceHeight: (x, z) => surfaceHeight(x, z, config),
    normal(x, z) {
      return terrainNormal(x, z, config)
    },
    tileSpacing(tx, tz) {
      if (isSandTile(config, tx, tz)) return sandTileSpacing
      const perChunk = terrainChunkSize / tileSize
      return fineSpacing(config, Math.floor(tx / perChunk), Math.floor(tz / perChunk))
    },
  }
  samplers.set(config, sampler)
  return sampler
}
