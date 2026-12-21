/**
 * Vertex colour of the ground. Two looks meet here: fine sand mottling on the
 * detailed patch at the pad, and the blocked-out map's region tints with a
 * baked hillshade everywhere else. They blend across the patch edge.
 */
import { Color } from 'three'
import { siteStains, sites, type SiteStain } from '../config/sites.ts'
import type { MapLayout } from '../config/map.ts'
import { compileMap, regionWeight } from './map.ts'
import { fbm } from './noise.ts'
import { mineralShade, spheruleShade, trackShade } from './siteGround.ts'
import type { TerrainConfig } from './terrain.ts'
import type { Vec3 } from './vec.ts'

/** Baked hillshade so relief reads from the survey camera under a high sun. */
const shadeLight = { x: -0.55, y: 0.6, z: -0.58 }
const shadeStrength = 0.55
const shadeLength = Math.hypot(shadeLight.x, shadeLight.y, shadeLight.z)
/** Metres inside the patch edge over which the map look takes over. */
const patchBlend = 24
const patchSlopeFull = (4 * Math.PI) / 180

const tints = {
  sand: new Color('#8f6848'),
  dust: new Color('#a07858'),
  pale: new Color('#b48c68'),
  deeper: new Color('#6e4e38'),
  soil: new Color('#624432'),
  cliff: new Color('#5a3e2c'),
  impact: new Color('#c39a6e'),
  basalt: new Color('#3b2c24'),
  dark: new Color('#141010'),
  /** Dust-devil tracks and the spherule stain: darker ground where the dust is gone. */
  scoured: new Color('#4a3427'),
  spherules: new Color('#2e2420'),
}

type Palette = {
  layout: MapLayout | undefined
  mounds: { p: { x: number; z: number }; rx: number; ry: number; color: Color }[]
  regions: { index: number; color: Color; strength: number }[]
}

const palettes = new WeakMap<TerrainConfig, Palette>()

function palette(config: TerrainConfig): Palette {
  const hit = palettes.get(config)
  if (hit) return hit
  const layout = config.map
  const map = layout ? compileMap(layout) : undefined
  const next: Palette = {
    layout,
    mounds: map
      ? map.mounds.flatMap((mound) => (mound.tint ? [{ p: mound.p, rx: mound.rx, ry: mound.ry, color: new Color(mound.tint) }] : []))
      : [],
    regions: layout
      ? layout.regions.flatMap((region, index) =>
          region.tint ? [{ index, color: new Color(region.tint), strength: region.tintStrength ?? 0.4 }] : [],
        )
      : [],
  }
  palettes.set(config, next)
  return next
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

// Most terrain vertices are far from a named patch. Restrict the per-vertex
// work to patches in the same east-west strip.
const stripWidth = 64
const minerals = new Map<number, { stain: SiteStain; tint: Color }[]>()
for (const stain of siteStains) {
  const x = sites[stain.site].x
  const tint = new Color(stain.color)
  for (let i = Math.floor((x - stain.radius) / stripWidth); i <= Math.floor((x + stain.radius) / stripWidth); i += 1) {
    const strip = minerals.get(i) ?? []
    strip.push({ stain, tint })
    minerals.set(i, strip)
  }
}

const patchColor = new Color()
const mapColor = new Color()

/** Linear RGB written into `out` at `offset`. `normal` must be unit length. */
export function groundColor(
  x: number,
  z: number,
  normal: Vec3,
  config: TerrainConfig,
  out: Float32Array,
  offset: number,
  height = 0,
): void {
  const slope = Math.acos(Math.min(1, Math.max(-1, normal.y)))
  const edge = Math.max(Math.abs(x), Math.abs(z))
  const half = config.size / 2
  const mapWeight = config.map ? smoothstep(half - patchBlend, half, edge) : 0

  if (mapWeight < 1) {
    const mottling = fbm(x, z, 7, 3, config.seed + 40) * 0.5 + 0.5
    const drift = fbm(x, z, 24, 3, config.seed + 90) * 0.5 + 0.5
    patchColor.copy(tints.sand)
    patchColor.lerp(tints.dust, mottling * 0.45)
    patchColor.lerp(tints.pale, drift * 0.4)
    patchColor.lerp(tints.deeper, (1 - drift) * 0.22)
    patchColor.lerp(tints.soil, Math.min(1, slope / patchSlopeFull) * 0.35)
  }
  if (mapWeight > 0) {
    writeMapColor(x, z, normal, slope, config, height)
    if (mapWeight < 1) patchColor.lerp(mapColor, mapWeight)
    else patchColor.copy(mapColor)
  }
  if (config.map) {
    const track = trackShade(x, z)
    if (track > 0) patchColor.lerp(tints.scoured, track)
    const stain = spheruleShade(x, z)
    if (stain > 0) patchColor.lerp(tints.spherules, stain)
    const patches = minerals.get(Math.floor(x / stripWidth))
    if (patches) {
      for (const patch of patches) {
        const strength = mineralShade(patch.stain, x, z)
        if (strength > 0) patchColor.lerp(patch.tint, strength)
      }
    }
  }
  out[offset] = patchColor.r
  out[offset + 1] = patchColor.g
  out[offset + 2] = patchColor.b
}

function writeMapColor(x: number, z: number, normal: Vec3, slope: number, config: TerrainConfig, height: number): void {
  const tone = palette(config)
  const layout = tone.layout
  const vertex = mapColor
  const mottling = fbm(x, z, 60, 3, config.seed + 40) * 0.5 + 0.5
  const drift = fbm(x, z, 180, 3, config.seed + 90) * 0.5 + 0.5
  vertex.copy(tints.sand)
  vertex.lerp(tints.dust, mottling * 0.45)
  vertex.lerp(tints.pale, drift * 0.4)
  vertex.lerp(tints.deeper, (1 - drift) * 0.22)
  if (!layout) return
  const map = compileMap(layout)

  for (const tint of tone.regions) {
    const region = map.regions[tint.index]
    const weight = region.scarp
      ? regionWeight(x, z, region.poly, region.feather, true)
      : regionWeight(x, z, region.poly, Math.min(region.feather, 30))
    if (weight > 0) vertex.lerp(tint.color, weight * tint.strength)
  }

  const quarry = map.quarry
  const quarryReach = Math.hypot(x - quarry.p.x, z - quarry.p.z) / quarry.radius
  if (quarryReach < 1.6) vertex.lerp(tints.impact, (1 - Math.max(0, quarryReach - 1) / 0.6) * 0.35)

  const volcanoReach = Math.hypot(x - map.volcano.p.x, z - map.volcano.p.z) / map.volcano.baseRadius
  if (volcanoReach < 1) vertex.lerp(tints.basalt, (1 - volcanoReach) * 0.7)

  for (const mound of tone.mounds) {
    const t = Math.hypot((x - mound.p.x) / mound.rx, (z - mound.p.z) / mound.ry)
    if (t < 1.2) vertex.lerp(mound.color, Math.min(1, (1.2 - t) * 2) * 0.7)
  }

  for (const light of map.skylights) {
    const r = Math.hypot(x - light.p.x, z - light.p.z) / light.radius
    if (r < 1.1) vertex.lerp(tints.dark, Math.min(1, (1.1 - r) * 3))
  }

  for (const crater of map.craters) {
    const reach = Math.hypot(x - crater.p.x, z - crater.p.z) / crater.radius
    if (reach > 1.05 && reach < 2.3) vertex.lerp(tints.impact, (1 - (reach - 1.05) / 1.25) * 0.28)
  }

  const cliff = Math.min(1, Math.max(0, (slope - 0.28) / 0.42))
  if (cliff > 0) {
    // Beds in the cliff face: pale layers between darker rock, like the canyon and Quarry walls.
    const bed = 0.5 + 0.5 * Math.sin(height * 0.28 + x * 0.012)
    vertex.lerp(bed > 0.62 ? tints.pale : tints.cliff, cliff * (bed > 0.62 ? 0.5 : 0.72))
  }
  const lit = normal.x * shadeLight.x + normal.y * shadeLight.y + normal.z * shadeLight.z
  // Flat ground lands at 1; slopes facing the light brighten, slopes away darken.
  vertex.multiplyScalar(Math.max(0.25, 1 + ((lit - shadeLight.y) / shadeLength) * shadeStrength * 3))
}
