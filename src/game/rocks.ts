import { fbm, hash2 } from './noise.ts'
import { terrainBounds, terrainHeight, terrainNormal, terrainRockiness, type TerrainConfig } from './terrain.ts'
import { clamp } from './vec.ts'

export type ScatterRole = 'pebble' | 'cobble' | 'stone' | 'slab' | 'boulder' | 'paver' | 'flag'

export type ScatterAsset = {
  role: ScatterRole
  radius: number
  file?: string
}

export type RockInstance = {
  asset: number
  x: number
  z: number
  yaw: number
  tilt: number
  roll: number
  scale: number
  sink: number
}

/** World XZ rectangle. Max edges are exclusive so neighbouring chunks do not share a rock. */
export type RockBounds = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Ground the scatter must leave empty. A rock is rejected when its disc enters the zone. */
export type RockKeepOut =
  | { kind: 'circle'; x: number; z: number; radius: number }
  | { kind: 'box'; x: number; z: number; hx: number; hz: number; yaw: number }

type ScatterLayer = {
  role: ScatterRole
  spacing: number
  salt: number
  /** How close neighbours may sit. Lower packs them into a pavement. */
  pack: number
  /** Fraction of the cell used to jitter the rock off the grid point. */
  jitter: number
  tilt: number
}

const layers: readonly ScatterLayer[] = [
  { role: 'boulder', spacing: 11, salt: 97, pack: 0.82, jitter: 1.05, tilt: 0.05 },
  { role: 'paver', spacing: 1.35, salt: 83, pack: 0.72, jitter: 0.92, tilt: 0.012 },
  { role: 'slab', spacing: 8, salt: 71, pack: 0.82, jitter: 1.05, tilt: 0.03 },
  { role: 'stone', spacing: 3, salt: 47, pack: 0.86, jitter: 1.05, tilt: 0.07 },
  { role: 'flag', spacing: 1.05, salt: 59, pack: 0.74, jitter: 0.95, tilt: 0.02 },
  { role: 'cobble', spacing: 2.05, salt: 29, pack: 0.9, jitter: 1.08, tilt: 0.1 },
  { role: 'pebble', spacing: 0.6, salt: 11, pack: 0.92, jitter: 0.98, tilt: 0.16 },
]

const roundBoulders = new Set(['models/rocks/boulder_b.glb', 'models/rocks/boulder_pale.glb'])

/** Largest rock the scatter can emit, used only to size the overlap margin. */
const maxDiameter = 5.6
const maxRadius = maxDiameter / 2

/** Fraction of the horizontal radius that is mesh height, before burial. */
export const rockHeightRatio: Record<ScatterRole, number> = {
  pebble: 0.5,
  cobble: 0.55,
  stone: 0.7,
  slab: 0.32,
  boulder: 0.68,
  paver: 0.27,
  flag: 0.25,
}

/**
 * Pebbles drop out first. Only lod 0 is drawn today; a loader can pass a coarser level later.
 */
export function rockVisibleAtLod(role: ScatterRole, lod: number): boolean {
  if (lod <= 0) return true
  if (lod === 1) return role !== 'pebble'
  return role === 'slab' || role === 'boulder' || role === 'paver'
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const span = edge1 - edge0
  if (span <= 0) return value >= edge1 ? 1 : 0
  const t = Math.min(1, Math.max(0, (value - edge0) / span))
  return t * t * (3 - 2 * t)
}

/**
 * Basins stay near 0. Rises and steeper ground climb toward 1, without a hard
 * height cutoff, so a gently undulating map still prefers its own high side.
 */
function groundBias(height: number, slope: number): { rise: number; steep: number } {
  return {
    rise: smoothstep(0.2, 2.2, height),
    steep: smoothstep(0.08, 0.28, slope),
  }
}

/** Tight patches, so stones sit together instead of on a lattice. */
function clusterAt(x: number, z: number, config: TerrainConfig): number {
  const field = fbm(x, z, 15, 2, config.seed + 220) * 0.5 + 0.5
  return smoothstep(0.52, 0.76, field)
}

/** Flat bedrock shows up as patches, the way Jezero's pavers do. */
function pavementAt(x: number, z: number, config: TerrainConfig): number {
  const field = fbm(x, z, 9, 2, config.seed + 80) * 0.5 + 0.5
  return smoothstep(0.58, 0.8, field)
}

function chance(
  role: ScatterRole,
  rockiness: number,
  rise: number,
  steep: number,
  grouped: number,
  pavement: number,
): number {
  if (role === 'pebble') {
    return Math.min(0.4, 0.09 + rockiness * 0.05 + rise * 0.12 + steep * 0.04)
  }
  if (role === 'cobble') {
    return Math.min(1, 0.02 + grouped * 0.16 + rise * 0.12 + pavement * 0.08)
  }
  const onHill = Math.min(1, rise * 0.7 + steep * 0.4)
  // Pavers and flags come in patches. Outside a patch almost nothing is placed.
  if (role === 'paver') return Math.min(0.82, 0.015 + pavement * 0.78)
  if (role === 'flag') return Math.min(0.7, 0.02 + pavement * 0.62)
  if (role === 'stone') return Math.min(0.72, onHill * (0.48 + grouped * 0.35))
  if (role === 'slab') return Math.min(0.3, onHill * grouped * 0.28)
  // A few angular blocks on the ridges. The big round boulders are not placed.
  return Math.min(0.2, onHill * (0.06 + grouped * 0.16))
}

/** Upper bound used to skip terrain samples. Must stay above every chance() for that role. */
function chanceCeiling(role: ScatterRole): number {
  if (role === 'pebble') return 0.62
  if (role === 'cobble') return 0.7
  return 1
}

function scaleFor(role: ScatterRole, radius: number, unit: number): number {
  if (role === 'pebble' || role === 'cobble' || role === 'flag') return 0.7 + unit * 0.65
  if (role === 'paver') {
    // Most plates stay under about a metre. A long tail keeps a few large ones.
    const t = Math.pow(unit, 9)
    const diameter = 0.32 + (4.4 - 0.32) * t
    return diameter / (2 * radius)
  }
  const t = Math.pow(unit, 2.4)
  const diameter = 0.4 + (1.45 - 0.4) * t
  return diameter / (2 * radius)
}

function sinkFor(role: ScatterRole, radius: number, scale: number, unit: number): number {
  const height = radius * scale * rockHeightRatio[role]
  let buried = 0.12 + unit * 0.16
  if (role === 'paver') buried = 0.6 + unit * 0.3
  else if (role === 'flag') buried = 0.48 + unit * 0.36
  else if (role === 'slab') buried = 0.38 + unit * 0.32
  return height * buried
}

const binSize = 1.2

function overlaps(
  x: number,
  z: number,
  radius: number,
  pack: number,
  bins: ReadonlyMap<string, { x: number; z: number; radius: number }[]>,
): boolean {
  const ix = Math.floor(x / binSize)
  const iz = Math.floor(z / binSize)
  const span = Math.ceil((radius + maxRadius) / binSize)
  for (let dz = -span; dz <= span; dz += 1) {
    for (let dx = -span; dx <= span; dx += 1) {
      const bin = bins.get(`${ix + dx},${iz + dz}`)
      if (!bin) continue
      for (let index = 0; index < bin.length; index += 1) {
        const other = bin[index]
        const limit = (radius + other.radius) * pack
        const ox = x - other.x
        if (Math.abs(ox) >= limit) continue
        const oz = z - other.z
        if (ox * ox + oz * oz < limit * limit) return true
      }
    }
  }
  return false
}

const maxPack = 0.92
const overlapReach = (maxRadius + maxRadius) * maxPack
const jitterReach = Math.max(...layers.map((layer) => 0.5 * layer.spacing * layer.jitter))
// Jitter can walk a rock out of its cell, and a kept rock just outside the
// rectangle still rejects one inside it. Cover both, plus a second overlap hop
// so the edge decision matches a full-map scatter.
const reach = jitterReach + overlapReach * 2 + 2

/** Loose stones that can cross the landing pad. Plates and blocks stay off it. */
const padRoles = new Set<ScatterRole>(['pebble', 'cobble'])

function rockHitsKeepOut(x: number, z: number, radius: number, keepOuts: readonly RockKeepOut[]): boolean {
  for (let index = 0; index < keepOuts.length; index += 1) {
    const zone = keepOuts[index]
    if (zone.kind === 'circle') {
      if (Math.hypot(x - zone.x, z - zone.z) < zone.radius + radius) return true
      continue
    }
    const dx = x - zone.x
    const dz = z - zone.z
    const cos = Math.cos(zone.yaw)
    const sin = Math.sin(zone.yaw)
    const lx = dx * cos - dz * sin
    const lz = dx * sin + dz * cos
    if (Math.abs(lx) < zone.hx + radius && Math.abs(lz) < zone.hz + radius) return true
  }
  return false
}

/**
 * One rock per grid cell, large roles first. The grid is in world metres, so a later
 * chunk can pass its rectangle and get the same rocks the full map would.
 */
export function scatterRocks(
  config: TerrainConfig,
  assets: readonly ScatterAsset[],
  bounds: RockBounds = terrainBounds(config),
  keepOuts: readonly RockKeepOut[] = [],
): RockInstance[] {
  const byRole = new Map<ScatterRole, number[]>()
  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index]
    if (asset.file !== undefined && roundBoulders.has(asset.file)) continue
    const list = byRole.get(asset.role)
    if (list) list.push(index)
    else byRole.set(asset.role, [index])
  }

  const rocks: RockInstance[] = []
  const bins = new Map<string, { x: number; z: number; radius: number }[]>()
  const padClear = config.padRadius + 0.6
  const field = {
    minX: bounds.minX - reach,
    maxX: bounds.maxX + reach,
    minZ: bounds.minZ - reach,
    maxZ: bounds.maxZ + reach,
  }

  for (const layer of layers) {
    const choices = byRole.get(layer.role)
    if (!choices || choices.length === 0) continue
    const cellPad = Math.ceil(0.5 * layer.jitter + 1.5)
    const i0 = Math.floor(field.minX / layer.spacing) - cellPad
    const i1 = Math.floor(field.maxX / layer.spacing) + cellPad
    const k0 = Math.floor(field.minZ / layer.spacing) - cellPad
    const k1 = Math.floor(field.maxZ / layer.spacing) + cellPad
    const ceiling = chanceCeiling(layer.role)

    for (let iz = k0; iz <= k1; iz += 1) {
      for (let ix = i0; ix <= i1; ix += 1) {
        const x = (ix + 0.5) * layer.spacing + (hash2(ix, iz, layer.salt + 3) - 0.5) * layer.spacing * layer.jitter
        const z = (iz + 0.5) * layer.spacing + (hash2(ix, iz, layer.salt + 5) - 0.5) * layer.spacing * layer.jitter
        if (x < field.minX || x >= field.maxX || z < field.minZ || z >= field.maxZ) continue
        if (Math.hypot(x, z) < padClear && !padRoles.has(layer.role)) continue

        const roll = hash2(ix, iz, layer.salt + 1)
        if (roll > ceiling) continue

        const rockiness = terrainRockiness(x, z, config)
        const height = terrainHeight(x, z, config)
        const normal = terrainNormal(x, z, config)
        const slope = Math.acos(clamp(normal.y, -1, 1))
        const { rise, steep } = groundBias(height, slope)
        const grouped = clusterAt(x, z, config)
        const pavement = pavementAt(x, z, config)
        if (roll > chance(layer.role, rockiness, rise, steep, grouped, pavement)) continue

        const asset = choices[Math.floor(hash2(ix, iz, layer.salt + 9) * choices.length)]
        const spec = asset === undefined ? undefined : assets[asset]
        if (asset === undefined || !spec || spec.radius <= 0) continue
        const scale = scaleFor(layer.role, spec.radius, hash2(ix, iz, layer.salt + 13))
        const radius = spec.radius * scale
        if (rockHitsKeepOut(x, z, radius, keepOuts)) continue
        if (overlaps(x, z, radius, layer.pack, bins)) continue

        const inside = x >= bounds.minX && x < bounds.maxX && z >= bounds.minZ && z < bounds.maxZ
        if (inside) {
          rocks.push({
            asset,
            x,
            z,
            yaw: hash2(ix, iz, layer.salt + 17) * Math.PI * 2,
            tilt: (hash2(ix, iz, layer.salt + 21) - 0.5) * layer.tilt,
            roll: (hash2(ix, iz, layer.salt + 23) - 0.5) * layer.tilt,
            scale,
            sink: sinkFor(layer.role, spec.radius, scale, hash2(ix, iz, layer.salt + 27)),
          })
        }
        const placed = { x, z, radius }
        const key = `${Math.floor(x / binSize)},${Math.floor(z / binSize)}`
        const bin = bins.get(key)
        if (bin) bin.push(placed)
        else bins.set(key, [placed])
      }
    }
  }

  return rocks
}
