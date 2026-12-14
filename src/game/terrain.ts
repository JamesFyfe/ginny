import { normalize, type Vec3 } from './vec.ts'

/** Grey placeholder ground. Phase 3 replaces this with a painted heightmap. */
export type TerrainConfig = {
  /** Width and depth of the rendered mesh, metres. */
  size: number
  segments: number
  /** Peak dune height, metres. */
  amplitude: number
  /** Dune wavelength, metres. */
  wavelength: number
  padRadius: number
  padFeather: number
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

export function terrainHeight(x: number, z: number, config: TerrainConfig): number {
  const distance = Math.hypot(x, z)
  const fade = smoothstep(config.padRadius, config.padRadius + config.padFeather, distance)
  if (fade === 0) return 0
  const wave = (Math.PI * 2) / config.wavelength
  const dunes = Math.sin(x * wave) * Math.sin(z * wave) * config.amplitude
  return dunes * fade
}

export function terrainNormal(x: number, z: number, config: TerrainConfig): Vec3 {
  const step = 0.5
  const dhdx = (terrainHeight(x + step, z, config) - terrainHeight(x - step, z, config)) / (2 * step)
  const dhdz = (terrainHeight(x, z + step, config) - terrainHeight(x, z - step, config)) / (2 * step)
  return normalize({ x: -dhdx, y: 1, z: -dhdz })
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
