import { fbm } from './noise.ts'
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
}

export type TerrainSampler = {
  height(x: number, z: number): number
  normal(x: number, z: number): Vec3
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
    const dome = 0.5 * (1 + Math.cos(Math.PI * frame.t))
    const lump = fbm(x, z, Math.max(8, hill.radius * 0.45), 2, hill.seed ?? 1) * 0.5 + 0.5
    const flank = 0.82 + 0.28 * Math.max(-1, Math.min(1, frame.across / hill.radius))
    const saddle = 0.8 + 0.2 * Math.sin((frame.along / Math.max(hill.radius, 1)) * 2.4)
    height += hill.height * dome * (0.64 + 0.36 * lump) * flank * saddle
  }
  return height
}

export function terrainHeight(x: number, z: number, config: TerrainConfig): number {
  const fade = padFade(x, z, config)
  if (fade === 0) return 0
  return (relief(x, z, config) + mounds(x, z, config)) * fade
}

export function terrainNormal(x: number, z: number, config: TerrainConfig): Vec3 {
  const step = 0.5
  const dhdx = (terrainHeight(x + step, z, config) - terrainHeight(x - step, z, config)) / (2 * step)
  const dhdz = (terrainHeight(x, z + step, config) - terrainHeight(x, z - step, config)) / (2 * step)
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
  return Math.min(1, Math.max(shaped, hillRock * 0.95) * fade)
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

export function createTerrain(config: TerrainConfig): TerrainSampler {
  return {
    height(x, z) {
      return terrainHeight(x, z, config)
    },
    normal(x, z) {
      return terrainNormal(x, z, config)
    },
  }
}
