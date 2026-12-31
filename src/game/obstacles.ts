import type { SolidWorld } from './physics.ts'
import { craterMesh } from './crater.ts'
import { createMeshSolids, createPrimitiveSolids, loadCollisionLibrary } from './physics.ts'
import { rockArea } from '../config/rocks.ts'
import { terrainTuning } from '../config/tuning.ts'
import { rockField, rocksInRect } from './rockChunks.ts'
import type { RockBounds, RockInstance, RockKeepOut, ScatterAsset, ScatterRole } from './rocks.ts'
import { rockHeightRatio } from './rocks.ts'
import { createTerrain, terrainHeight, type TerrainConfig } from './terrain.ts'
import { tubeRoofObstacles } from './tube.ts'
import { ventMesh } from './vent.ts'
import { clamp, type Vec3 } from './vec.ts'

export type ObstacleSurface = 'rock' | 'rover'

export type Obstacle =
  | {
      kind: 'sphere'
      surface: ObstacleSurface
      /** Chunks and the rover break what hits them. Flat plates can be landed on. */
      solid: boolean
      x: number
      y: number
      z: number
      radius: number
    }
  | {
      kind: 'box'
      surface: ObstacleSurface
      solid: boolean
      cx: number
      cy: number
      cz: number
      hx: number
      hy: number
      hz: number
      yaw: number
    }

export type SphereHit = {
  normal: Vec3
  penetration: number
  point: Vec3
  surface: ObstacleSurface
}

export type ObstacleIndex = {
  query(x: number, z: number, radius: number): readonly Obstacle[]
  /** Mesh-accurate rigid world. Null only for the empty index used in open-air tests. */
  solids: SolidWorld | null
}

export const noObstacles: ObstacleIndex = {
  query: () => [],
  solids: null,
}

const flatRoles = new Set<ScatterRole>(['paver', 'flag', 'slab', 'ledge'])

/**
 * Pebbles stay visual. Everything else is the convex hull of its mesh, placed
 * with the same position, tilt and scale as the instance the scene draws.
 * Rocks stream in small cells around the craft, read from the rock chunk
 * cache the scene fills ahead of it. `fixed` rocks, such as the hand-placed
 * ones at mission sites, join the scatter in whichever cell holds them. The
 * rover is a few boxes around the body, belly, RTG and wheels.
 */
export async function createWorldObstacles(
  config: TerrainConfig,
  assets: readonly ScatterAsset[],
  rover: { x: number; z: number; yaw: number },
  keepOuts: readonly RockKeepOut[] = [],
  area: RockBounds = rockArea,
  fixed: readonly RockInstance[] = [],
): Promise<ObstacleIndex> {
  const library = await loadCollisionLibrary()
  const terrain = createTerrain(config)
  const field = rockField(config, assets, keepOuts, area)
  return {
    query: () => [],
    solids: createMeshSolids(
      terrain,
      (bounds) => withFixedRocks(rocksInRect(field, bounds), fixed, bounds),
      assets,
      rover,
      library,
      [...tubeRoofObstacles(config), ...(config === terrainTuning ? [{ ...ventMesh(), kind: 'mesh' as const, surface: 'rock' as const }] : []), { ...craterMesh(), kind: 'mesh', surface: 'ground', crater: true }],
    ),
  }
}

/** Adds the fixed rocks whose centres fall inside the rectangle (max edges exclusive). */
export function withFixedRocks(
  rocks: RockInstance[],
  fixed: readonly RockInstance[],
  bounds: RockBounds,
): RockInstance[] {
  for (const rock of fixed) {
    if (rock.x >= bounds.minX && rock.x < bounds.maxX && rock.z >= bounds.minZ && rock.z < bounds.maxZ) rocks.push(rock)
  }
  return rocks
}

export function indexObstacles(obstacles: readonly Obstacle[]): ObstacleIndex {
  const cell = 4
  const bins = new Map<string, Obstacle[]>()
  for (const obstacle of obstacles) {
    const center = obstacleCenter(obstacle)
    const reach = obstacleReach(obstacle)
    const x0 = Math.floor((center.x - reach) / cell)
    const x1 = Math.floor((center.x + reach) / cell)
    const z0 = Math.floor((center.z - reach) / cell)
    const z1 = Math.floor((center.z + reach) / cell)
    for (let iz = z0; iz <= z1; iz += 1) {
      for (let ix = x0; ix <= x1; ix += 1) {
        const key = `${ix},${iz}`
        const bin = bins.get(key)
        if (bin) bin.push(obstacle)
        else bins.set(key, [obstacle])
      }
    }
  }

  const solids = createPrimitiveSolids(obstacles)
  return {
    solids,
    query(x, z, radius) {
      const x0 = Math.floor((x - radius) / cell)
      const x1 = Math.floor((x + radius) / cell)
      const z0 = Math.floor((z - radius) / cell)
      const z1 = Math.floor((z + radius) / cell)
      const seen = new Set<Obstacle>()
      const found: Obstacle[] = []
      for (let iz = z0; iz <= z1; iz += 1) {
        for (let ix = x0; ix <= x1; ix += 1) {
          const bin = bins.get(`${ix},${iz}`)
          if (!bin) continue
          for (const obstacle of bin) {
            if (seen.has(obstacle)) continue
            seen.add(obstacle)
            found.push(obstacle)
          }
        }
      }
      return found
    },
  }
}

export function sphereHit(center: Vec3, radius: number, obstacle: Obstacle): SphereHit | null {
  if (obstacle.kind === 'sphere') return sphereSphere(center, radius, obstacle)
  return sphereBox(center, radius, obstacle)
}

export function rockCollider(
  rock: { x: number; z: number; yaw: number; scale: number; sink: number },
  asset: ScatterAsset,
  config: TerrainConfig,
): Obstacle | null {
  const ground = terrainHeight(rock.x, rock.z, config)
  const horizontal = asset.radius * rock.scale
  const height = horizontal * rockHeightRatio[asset.role]
  const top = ground - rock.sink + height
  const exposed = top - ground
  if (exposed < 0.03) return null
  const solid = !flatRoles.has(asset.role)
  const hy = Math.max(exposed, 0.025) / 2
  return {
    kind: 'box',
    surface: 'rock',
    solid,
    cx: rock.x,
    cy: ground + hy,
    cz: rock.z,
    hx: horizontal * (solid ? 0.9 : 0.92),
    hy,
    hz: horizontal * (solid ? 0.9 : 0.8),
    yaw: rock.yaw,
  }
}

function sphereSphere(
  center: Vec3,
  radius: number,
  obstacle: Extract<Obstacle, { kind: 'sphere' }>,
): SphereHit | null {
  const dx = center.x - obstacle.x
  const dy = center.y - obstacle.y
  const dz = center.z - obstacle.z
  const dist = Math.hypot(dx, dy, dz)
  const limit = radius + obstacle.radius
  if (dist >= limit) return null
  const normal =
    dist < 1e-5
      ? { x: 0, y: 1, z: 0 }
      : { x: dx / dist, y: dy / dist, z: dz / dist }
  return {
    normal,
    penetration: limit - dist,
    point: {
      x: obstacle.x + normal.x * obstacle.radius,
      y: obstacle.y + normal.y * obstacle.radius,
      z: obstacle.z + normal.z * obstacle.radius,
    },
    surface: obstacle.surface,
  }
}

function sphereBox(
  center: Vec3,
  radius: number,
  box: Extract<Obstacle, { kind: 'box' }>,
): SphereHit | null {
  const dx = center.x - box.cx
  const dy = center.y - box.cy
  const dz = center.z - box.cz
  const cos = Math.cos(box.yaw)
  const sin = Math.sin(box.yaw)
  const lx = dx * cos - dz * sin
  const ly = dy
  const lz = dx * sin + dz * cos
  const clampedX = clamp(lx, -box.hx, box.hx)
  const clampedY = clamp(ly, -box.hy, box.hy)
  const clampedZ = clamp(lz, -box.hz, box.hz)
  let ox = lx - clampedX
  let oy = ly - clampedY
  let oz = lz - clampedZ
  const dist = Math.hypot(ox, oy, oz)
  let lnx = 0
  let lny = 1
  let lnz = 0
  let penetration = 0
  if (dist >= 1e-5) {
    if (dist >= radius) return null
    lnx = ox / dist
    lny = oy / dist
    lnz = oz / dist
    penetration = radius - dist
  } else {
    const faceX = box.hx - Math.abs(lx)
    const faceY = box.hy - Math.abs(ly)
    const faceZ = box.hz - Math.abs(lz)
    penetration = radius + Math.min(faceX, faceY, faceZ)
    lnx = 0
    lny = 0
    lnz = 0
    if (faceX <= faceY && faceX <= faceZ) lnx = lx >= 0 ? 1 : -1
    else if (faceY <= faceZ) lny = ly >= 0 ? 1 : -1
    else lnz = lz >= 0 ? 1 : -1
  }
  const normal = {
    x: lnx * cos + lnz * sin,
    y: lny,
    z: -lnx * sin + lnz * cos,
  }
  return {
    normal,
    penetration,
    point: {
      x: center.x - normal.x * Math.max(0, radius - penetration),
      y: center.y - normal.y * Math.max(0, radius - penetration),
      z: center.z - normal.z * Math.max(0, radius - penetration),
    },
    surface: box.surface,
  }
}

function obstacleCenter(obstacle: Obstacle): Vec3 {
  if (obstacle.kind === 'sphere') return { x: obstacle.x, y: obstacle.y, z: obstacle.z }
  return { x: obstacle.cx, y: obstacle.cy, z: obstacle.cz }
}

function obstacleReach(obstacle: Obstacle): number {
  if (obstacle.kind === 'sphere') return obstacle.radius
  return Math.hypot(obstacle.hx, obstacle.hz)
}
