import { beddedRocks, groundRocks, type RockGround } from '../config/rocks.ts'
import { cliffRubble, compileMap, groundKind, openingEdge, rippleShade, type GroundKind } from './map.ts'
import { fbm, hash2 } from './noise.ts'
import { bedrockAt, boulderField, lakeShare } from './outcrops.ts'
import { playCoverage, playDetail } from './playArea.ts'
import { eulerXYZToQuat, quatMul, quatNormalize, type Quat } from './quat.ts'
import { surfaceHeight, terrainBounds, terrainLocalHeight, terrainNormal, terrainRockiness, type TerrainConfig } from './terrain.ts'
import { clamp } from './vec.ts'

export type ScatterRole = 'pebble' | 'cobble' | 'stone' | 'slab' | 'boulder' | 'paver' | 'flag' | 'block' | 'ledge'

export type ScatterAsset = {
  role: ScatterRole
  radius: number
  file?: string
  ground?: RockGround
  across?: readonly [number, number]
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
  /**
   * Capsule around the segment a→b, for corridors such as the rover's track.
   * `loose` lets pebbles and cobbles lie inside, the way they do on the pad.
   */
  | { kind: 'segment'; ax: number; az: number; bx: number; bz: number; radius: number; loose?: boolean }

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
  { role: 'block', spacing: 10, salt: 131, pack: 0.8, jitter: 1.05, tilt: 0.34 },
  { role: 'ledge', spacing: 6.5, salt: 137, pack: 0.62, jitter: 1.05, tilt: 0.09 },
  { role: 'boulder', spacing: 11, salt: 97, pack: 0.82, jitter: 1.05, tilt: 0.05 },
  { role: 'paver', spacing: 1.35, salt: 83, pack: 0.72, jitter: 0.92, tilt: 0.012 },
  { role: 'slab', spacing: 8, salt: 71, pack: 0.82, jitter: 1.05, tilt: 0.03 },
  { role: 'stone', spacing: 3, salt: 47, pack: 0.86, jitter: 1.05, tilt: 0.07 },
  { role: 'flag', spacing: 1.05, salt: 59, pack: 0.74, jitter: 0.95, tilt: 0.02 },
  { role: 'cobble', spacing: 2.05, salt: 29, pack: 0.9, jitter: 1.08, tilt: 0.1 },
  { role: 'pebble', spacing: 0.6, salt: 11, pack: 0.92, jitter: 0.98, tilt: 0.16 },
]

// Loose material collects on benches and slides off the steeper faces.
export const maxRockSlopeDegrees = 38
const minRockNormalY = Math.cos(maxRockSlopeDegrees * Math.PI / 180)

// Extra fallen blocks share the usual collision, spacing and landing exclusions.
const talusChance: Partial<Record<ScatterRole, number>> = {
  boulder: 0.52, slab: 0.68, stone: 0.89, cobble: 0.66, block: 0.16,
}

/** Boulder fields take rocks of every size, many small and a few large, as impacts leave them. */
const fieldChance: Partial<Record<ScatterRole, number>> = {
  block: 0.3, boulder: 0.6, stone: 0.62, cobble: 0.55, slab: 0.1,
}

/** Bare lake bed: ledges standing out of it, and the plates that come off them. */
const bedrockChance: Partial<Record<ScatterRole, number>> = {
  ledge: 0.5, slab: 0.4, paver: 0.5, flag: 0.5, stone: 0.12,
}

type Compiled = ReturnType<typeof compileMap>

/** The ground kinds read so far, on a coarse grid: three numbers a point, by grid cell. */
const kindGrids = new WeakMap<Compiled, Map<number, Float32Array>>()
const kindLimit = 20000
const blended: GroundKind = { lava: 0, sinter: 0, breccia: 0 }

function kindPoint(ix: number, iz: number, map: Compiled): Float32Array {
  let grid = kindGrids.get(map)
  if (!grid) kindGrids.set(map, (grid = new Map()))
  const key = binKey(ix, iz)
  const hit = grid.get(key)
  if (hit) return hit
  const { lava, sinter, breccia } = groundKind(ix * groundRocks.grid, iz * groundRocks.grid, map, { lava: 0, sinter: 0, breccia: 0 })
  const point = new Float32Array([lava, sinter, breccia])
  if (grid.size >= kindLimit) grid.clear()
  grid.set(key, point)
  return point
}

/**
 * groundKind, blended between points a few metres apart: a chunk asks thousands of times and it
 * is slow. The points are fixed in the world, so the answer depends on the place alone.
 * The object returned is reused by the next call.
 */
export function rockGroundKind(x: number, z: number, map: Compiled): GroundKind {
  const gx = x / groundRocks.grid
  const gz = z / groundRocks.grid
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const tx = gx - ix
  const tz = gz - iz
  const a = kindPoint(ix, iz, map)
  const b = kindPoint(ix + 1, iz, map)
  const c = kindPoint(ix, iz + 1, map)
  const d = kindPoint(ix + 1, iz + 1, map)
  const mix = (k: number) => (a[k] * (1 - tx) + b[k] * tx) * (1 - tz) + (c[k] * (1 - tx) + d[k] * tx) * tz
  blended.lava = mix(0)
  blended.sinter = mix(1)
  blended.breccia = mix(2)
  return blended
}

/** What the rock lying at a point is made of, or null for ordinary stones. Kinds mingle where grounds meet. */
export function rockGround(x: number, z: number, map: Compiled): RockGround | null {
  const { lava, sinter, breccia } = rockGroundKind(x, z, map)
  if (lava === 0 && sinter === 0 && breccia === 0) return null
  const pick = hash2(Math.round(x * 50), Math.round(z * 50), 305)
  if (pick < sinter * 1.3) return 'sinter'
  if (pick < lava / groundRocks.lavaFull) return 'lava'
  return pick < breccia ? 'breccia' : null
}

/** Extra chance the ground itself brings: broken crust along a flow's edges, scraps of silica by the springs. */
function groundChance(role: ScatterRole, kind: GroundKind): number {
  const { margin, crust } = groundRocks
  const edge = (margin.chance as Partial<Record<ScatterRole, number>>)[role] ?? 0
  const scraps = (crust as Partial<Record<ScatterRole, number>>)[role] ?? 0
  return Math.max(
    edge > 0 ? edge * smoothstep(margin.from, margin.to, kind.lava) : 0,
    scraps > 0 ? scraps * smoothstep(0.2, 0.7, kind.sinter) : 0,
  )
}

/** Every kind at once, for the most a role's chance can be. */
const everyGround: GroundKind = { lava: 1, sinter: 1, breccia: 1 }

type Choices = Record<RockGround | 'plain', readonly number[]>

/** The shapes each role takes on each ground, as asset indices. A repeat makes one likelier. */
function choicesByRole(assets: readonly ScatterAsset[]): Map<ScatterRole, Choices> {
  const out = new Map<ScatterRole, Choices>()
  for (const role of new Set(assets.map((asset) => asset.role))) {
    const having = (test: (asset: ScatterAsset) => boolean) =>
      assets.flatMap((asset, index) => (asset.role === role && test(asset) ? [index] : []))
    const plain = having((asset) => !asset.ground)
    const withOwn = (ground: RockGround, others: readonly number[]) => {
      const own = having((asset) => asset.ground === ground)
      return [...Array.from({ length: groundRocks.weight[ground] }, () => own).flat(), ...others]
    }
    // No bedded blocks or lake bed slabs lie on lava, and nothing but crust among the flat pieces on silica.
    const lava = withOwn('lava', having((asset) => !asset.ground && role !== 'slab' && !beddedRocks.has(asset.file ?? '')))
    const crust = withOwn('sinter', [])
    out.set(role, { plain, lava, breccia: withOwn('breccia', plain), sinter: crust.length > 0 ? crust : plain })
  }
  return out
}

/** Roles that belong to those places, and to the feet of cliffs. Elsewhere only the odd one lies about. */
const strays: Partial<Record<ScatterRole, number>> = { block: 0.006, ledge: 0.002 }

/** Wide enough to reach over a cliff's edge from sound ground. */
const wideRoles: ReadonlySet<ScatterRole> = new Set<ScatterRole>(['block', 'ledge'])

/** Whether the ground under a wide rock is near enough to one level, all the way out. */
export function supported(x: number, z: number, radius: number, config: TerrainConfig): boolean {
  const centre = surfaceHeight(x, z, config)
  for (let k = 0; k < 8; k += 1) {
    const angle = (k * Math.PI) / 4
    const drop = surfaceHeight(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius, config) - centre
    if (Math.abs(drop) > radius * 0.5) return false
  }
  return true
}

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
  block: 1.1,
  ledge: 0.27,
}

/**
 * Pebbles drop out first. Only lod 0 is drawn today; a loader can pass a coarser level later.
 */
export function rockVisibleAtLod(role: ScatterRole, lod: number): boolean {
  if (lod <= 0) return true
  if (lod === 1) return role !== 'pebble'
  return role === 'slab' || role === 'boulder' || role === 'paver' || role === 'block' || role === 'ledge'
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

/**
 * Inputs to chance(), each in 0..1, sampled only as far as needed. chance()
 * rises with every input, so with the unknown ones at 0 and at 1 it brackets
 * the answer, and most rolls are settled before the terrain is touched.
 */
type Site = {
  x: number
  z: number
  config: TerrainConfig
  pavement: number
  grouped: number
  rockiness: number
  rise: number
  steep: number
  normalY: number
  /** How many of the inputs above are known, in that order. */
  known: number
}

const siteInputs = 5

function sampleNext(site: Site): void {
  const { x, z, config } = site
  if (site.known === 0) site.pavement = pavementAt(x, z, config)
  else if (site.known === 1) site.grouped = clusterAt(x, z, config)
  else if (site.known === 2) site.rockiness = terrainRockiness(x, z, config)
  else if (site.known === 3) site.rise = groundBias(terrainLocalHeight(x, z, config), 0).rise
  else {
    const normal = terrainNormal(x, z, config, surfaceHeight)
    site.normalY = normal.y
    site.steep = groundBias(0, Math.acos(clamp(normal.y, -1, 1))).steep
  }
  site.known += 1
}

function chanceBound(role: ScatterRole, site: Site, unknown: number): number {
  const k = site.known
  return chance(
    role,
    k > 2 ? site.rockiness : unknown,
    k > 3 ? site.rise : unknown,
    k > 4 ? site.steep : unknown,
    k > 1 ? site.grouped : unknown,
    k > 0 ? site.pavement : unknown,
  )
}

/** Same answer as `roll <= chance(...)` on fully sampled ground. */
function rollPasses(role: ScatterRole, roll: number, site: Site): boolean {
  for (;;) {
    if (roll > chanceBound(role, site, 1)) return false
    if (roll <= chanceBound(role, site, 0)) return true
    if (site.known >= siteInputs) return roll <= chanceBound(role, site, 0)
    sampleNext(site)
  }
}

function scaleFor(role: ScatterRole, { radius, across }: ScatterAsset, unit: number): number {
  if (across) return (across[0] + (across[1] - across[0]) * Math.pow(unit, 2.4)) / (2 * radius)
  // Few large ones, many just big enough to count: the way boulder sizes fall off on Mars.
  if (role === 'block') return (1.7 + 3.5 * Math.pow(unit, 2.8)) / (2 * radius)
  if (role === 'ledge') return (2 + 3.4 * Math.pow(unit, 1.6)) / (2 * radius)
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

function sinkFor(role: ScatterRole, { radius, ground }: ScatterAsset, scale: number, unit: number): number {
  const height = radius * scale * rockHeightRatio[role]
  let buried = 0.2 + unit * 0.22
  // Silica grew where it lies: a crust on the ground, not a stone settled into it.
  if (ground === 'sinter') buried = 0.12 + unit * 0.3
  else if (role === 'paver') buried = 0.6 + unit * 0.3
  else if (role === 'flag') buried = 0.48 + unit * 0.36
  else if (role === 'slab') buried = 0.38 + unit * 0.32
  else if (role === 'block') buried = 0.2 + unit * 0.3
  else if (role === 'ledge') buried = 0.2 + unit * 0.42
  return height * buried
}

const binSize = 1.2

/** Packs a bin index into one number. Exact for maps within about 39 km of the origin. */
function binKey(ix: number, iz: number): number {
  return (ix + 32768) * 65536 + (iz + 32768)
}

/** A rock the scatter would like to place. Whether it really lies there is only worked out when something asks. */
type Candidate = {
  x: number
  z: number
  radius: number
  pack: number
  /** Place in the scatter's order. A rock gives way only to the ones before it. */
  order: number
  /** Needs level ground all the way out. */
  wide: boolean
  /** The slope, when the density roll already sampled it. */
  normalY: number | null
  /** Unset until settled. */
  lies?: boolean
}

type Bins = ReadonlyMap<number, Candidate[]>

/**
 * Whether the candidate lies there: on ground that holds it, clear of every earlier rock that does.
 * The ground is slow to sample, and most candidates are never drawn: they stand in the margin
 * round a chunk, or in a layer its tier leaves out, and matter only where a drawn rock touches them.
 */
function settle(rock: Candidate, bins: Bins, config: TerrainConfig, map: Compiled | null): boolean {
  rock.lies ??= !overlaps(rock, bins, config, map) && holds(rock, config, map)
  return rock.lies
}

function holds({ x, z, radius, wide, normalY }: Candidate, config: TerrainConfig, map: Compiled | null): boolean {
  // Even a guaranteed roll or a cliff rubble override needs support.
  if ((normalY ?? terrainNormal(x, z, config, surfaceHeight).y) < minRockNormalY) return false
  if (wide && !supported(x, z, radius, config)) return false
  if (!map) return true
  // Nothing hangs out over a skylight or the lava tube's mouth.
  if (openingEdge(x, z, map) < radius * 1.3) return false
  // The sand of a ripple train has drifted over whatever lay there.
  return rippleShade(x, z, map).cover <= 0.3
}

function overlaps(rock: Candidate, bins: Bins, config: TerrainConfig, map: Compiled | null): boolean {
  const { x, z, radius, pack, order } = rock
  const ix = Math.floor(x / binSize)
  const iz = Math.floor(z / binSize)
  const span = Math.ceil((radius + maxRadius) / binSize)
  for (let dz = -span; dz <= span; dz += 1) {
    for (let dx = -span; dx <= span; dx += 1) {
      const bin = bins.get(binKey(ix + dx, iz + dz))
      if (!bin) continue
      for (let index = 0; index < bin.length; index += 1) {
        const other = bin[index]
        if (other.order >= order || other.lies === false) continue
        const limit = (radius + other.radius) * pack
        const ox = x - other.x
        if (Math.abs(ox) >= limit) continue
        const oz = z - other.z
        if (ox * ox + oz * oz < limit * limit && settle(other, bins, config, map)) return true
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

/** The keep-outs that could touch a rock inside `field`. Percy's track alone is hundreds of segments. */
function nearbyKeepOuts(keepOuts: readonly RockKeepOut[], field: RockBounds): readonly RockKeepOut[] {
  // Wider than any scattered rock.
  const margin = 20
  return keepOuts.filter((zone) => {
    const reach = margin + (zone.kind === 'box' ? Math.hypot(zone.hx, zone.hz) : zone.radius)
    const [ax, bx, az, bz] = zone.kind === 'segment' ? [zone.ax, zone.bx, zone.az, zone.bz] : [zone.x, zone.x, zone.z, zone.z]
    return Math.max(ax, bx) > field.minX - reach && Math.min(ax, bx) < field.maxX + reach
      && Math.max(az, bz) > field.minZ - reach && Math.min(az, bz) < field.maxZ + reach
  })
}

function rockHitsKeepOut(
  x: number,
  z: number,
  radius: number,
  keepOuts: readonly RockKeepOut[],
  loose: boolean,
): boolean {
  for (let index = 0; index < keepOuts.length; index += 1) {
    const zone = keepOuts[index]
    if (zone.kind === 'segment') {
      if (loose && zone.loose) continue
      if (segmentHit(x, z, radius, zone)) return true
      continue
    }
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

/** Bounding-box reject first: a scatter checks every rock against every corridor segment. */
function segmentHit(
  x: number,
  z: number,
  radius: number,
  zone: { ax: number; az: number; bx: number; bz: number; radius: number },
): boolean {
  const reach = zone.radius + radius
  if (x < Math.min(zone.ax, zone.bx) - reach || x > Math.max(zone.ax, zone.bx) + reach) return false
  if (z < Math.min(zone.az, zone.bz) - reach || z > Math.max(zone.az, zone.bz) + reach) return false
  const dx = zone.bx - zone.ax
  const dz = zone.bz - zone.az
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - zone.ax) * dx + (z - zone.az) * dz) / lengthSq)) : 0
  const px = zone.ax + dx * t - x
  const pz = zone.az + dz * t - z
  return px * px + pz * pz < reach * reach
}

/**
 * One rock per grid cell, large roles first. The grid is in world metres, so a later
 * chunk can pass its rectangle and get the same rocks the full map would.
 *
 * `roles` keeps only those roles. Larger layers still run when a kept role comes
 * after them, since they decide where it fits; smaller layers after the last kept
 * one are skipped, so the result matches the full scatter filtered to `roles`.
 */
export function scatterRocks(
  config: TerrainConfig,
  assets: readonly ScatterAsset[],
  bounds: RockBounds = terrainBounds(config),
  keepOuts: readonly RockKeepOut[] = [],
  roles?: ReadonlySet<ScatterRole>,
): RockInstance[] {
  const byRole = choicesByRole(assets)
  const map = config.map ? compileMap(config.map) : null
  const rocks: RockInstance[] = []
  const bins = new Map<number, Candidate[]>()
  let order = 0
  const padClear = config.padRadius + 0.6
  const field = {
    minX: bounds.minX - reach,
    maxX: bounds.maxX + reach,
    minZ: bounds.minZ - reach,
    maxZ: bounds.maxZ + reach,
  }

  const zones = nearbyKeepOuts(keepOuts, field)

  // Plain sand past the play area has no rocks. Near its edge they thin out with the terrain.
  const area = config.playArea
  const coverage = area ? playCoverage(field, area) : 'full'
  if (coverage === 'sand') return []
  const thin = area && coverage === 'edge' ? area : null

  const site: Site = { x: 0, z: 0, config, pavement: 0, grouped: 0, rockiness: 0, rise: 0, steep: 0, normalY: 1, known: 0 }

  let lastLayer = layers.length - 1
  if (roles) while (lastLayer >= 0 && !roles.has(layers[lastLayer].role)) lastLayer -= 1

  for (let layerIndex = 0; layerIndex <= lastLayer; layerIndex += 1) {
    const layer = layers[layerIndex]
    const rubble = talusChance[layer.role] ?? 0
    const strewn = fieldChance[layer.role] ?? 0
    const bare = bedrockChance[layer.role] ?? 0
    const extra = groundChance(layer.role, everyGround)
    const keep = !roles || roles.has(layer.role)
    const choices = byRole.get(layer.role)
    if (!choices || choices.plain.length === 0) continue
    const cellPad = Math.ceil(0.5 * layer.jitter + 1.5)
    const i0 = Math.floor(field.minX / layer.spacing) - cellPad
    const i1 = Math.floor(field.maxX / layer.spacing) + cellPad
    const k0 = Math.floor(field.minZ / layer.spacing) - cellPad
    const k1 = Math.floor(field.maxZ / layer.spacing) + cellPad

    for (let iz = k0; iz <= k1; iz += 1) {
      for (let ix = i0; ix <= i1; ix += 1) {
        const x = (ix + 0.5) * layer.spacing + (hash2(ix, iz, layer.salt + 3) - 0.5) * layer.spacing * layer.jitter
        const z = (iz + 0.5) * layer.spacing + (hash2(ix, iz, layer.salt + 5) - 0.5) * layer.spacing * layer.jitter
        if (x < field.minX || x >= field.maxX || z < field.minZ || z >= field.maxZ) continue
        if (Math.hypot(x, z) < padClear && !padRoles.has(layer.role)) continue
        if (thin && hash2(ix, iz, layer.salt + 31) >= playDetail(x, z, thin)) continue

        const roll = hash2(ix, iz, layer.salt + 1)
        site.x = x
        site.z = z
        site.known = 0
        const stray = strays[layer.role]
        if (stray !== undefined ? roll >= stray : !rollPasses(layer.role, roll, site)) {
          if (!map || !config.map) continue
          if (!(roll < rubble && roll < rubble * cliffRubble(x, z, config.map))
            && !(roll < strewn && roll < strewn * boulderField(x, z))
            && !(roll < bare && roll < bare * bedrockAt(x, z) * lakeShare(rockGroundKind(x, z, map)))
            && !(roll < extra && roll < groundChance(layer.role, rockGroundKind(x, z, map)))) continue
        }

        const ground = map && rockGround(x, z, map)
        // Lava and the springs' crust both cover the lake bed. Lava breaks into plates of its own.
        if (layer.role === 'ledge' && (ground === 'lava' || ground === 'sinter')) continue
        if (layer.role === 'paver' && ground === 'sinter') continue
        const shapes = choices[ground ?? 'plain']
        if (shapes.length === 0) continue
        const asset = shapes[Math.floor(hash2(ix, iz, layer.salt + 9) * shapes.length)]
        const spec = asset === undefined ? undefined : assets[asset]
        if (asset === undefined || !spec || spec.radius <= 0) continue
        const scale = scaleFor(layer.role, spec, hash2(ix, iz, layer.salt + 13))
        const radius = spec.radius * scale
        if (rockHitsKeepOut(x, z, radius, zones, padRoles.has(layer.role))) continue
        const candidate: Candidate = {
          x,
          z,
          radius,
          pack: layer.pack,
          order: order++,
          wide: wideRoles.has(layer.role) || (spec.ground !== undefined && radius > 0.8),
          normalY: site.known === siteInputs ? site.normalY : null,
        }
        const inside = x >= bounds.minX && x < bounds.maxX && z >= bounds.minZ && z < bounds.maxZ
        if (inside && keep) {
          if (!settle(candidate, bins, config, map)) continue
          rocks.push({
            asset,
            x,
            z,
            yaw: hash2(ix, iz, layer.salt + 17) * Math.PI * 2,
            tilt: (hash2(ix, iz, layer.salt + 21) - 0.5) * layer.tilt,
            roll: (hash2(ix, iz, layer.salt + 23) - 0.5) * layer.tilt,
            scale,
            sink: sinkFor(layer.role, spec, scale, hash2(ix, iz, layer.salt + 27)),
          })
        }
        const key = binKey(Math.floor(x / binSize), Math.floor(z / binSize))
        const bin = bins.get(key)
        if (bin) bin.push(candidate)
        else bins.set(key, [candidate])
      }
    }
  }

  return rocks
}

/**
 * A rock's orientation on the ground: its scattered tilt, yaw and roll, then
 * turned so its base lies along the slope under it. `height` is the terrain;
 * the slope is read across the rock's footprint, so big rocks follow the
 * hillside rather than a bump under their middle. The scene and the physics
 * both place rocks with this.
 */
export function rockOrientation(
  rock: Pick<RockInstance, 'x' | 'z' | 'tilt' | 'yaw' | 'roll'>,
  height: (x: number, z: number) => number,
  footprint: number,
  centre = height(rock.x, rock.z),
): Quat {
  const step = Math.max(0.35, footprint * 0.7)
  const hx = height(rock.x + step, rock.z)
  const hz = height(rock.x, rock.z + step)
  // Normal of the plane through the three samples: (-dh/dx, 1, -dh/dz), not yet normalised.
  const nx = -(hx - centre) / step
  const nz = -(hz - centre) / step
  const length = Math.hypot(nx, 1, nz)
  // Shortest turn from straight up to the normal.
  const slope = quatNormalize({ x: nz / length, y: 0, z: -nx / length, w: 1 + 1 / length })
  return quatMul(slope, eulerXYZToQuat(rock.tilt, rock.yaw, rock.roll))
}
