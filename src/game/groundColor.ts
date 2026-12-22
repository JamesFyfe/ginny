/**
 * Vertex colour of the ground. Two looks meet here: fine sand mottling on the
 * detailed patch at the pad, and the blocked-out map's region tints with a
 * baked hillshade everywhere else. They blend across the patch edge.
 */
import { Color } from 'three'
import { siteStains, sites, type SiteStain } from '../config/sites.ts'
import type { MapLayout } from '../config/map.ts'
import { channelGravel, compileMap, regionWeight } from './map.ts'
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
  talus: new Color('#926044'),
  ferric: new Color('#873f2b'),
  shale: new Color('#503736'),
  impact: new Color('#c39a6e'),
  basalt: new Color('#504039'),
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
        if (height > config.map.tube.ceiling && (patch.stain.site === 'the-choke' || patch.stain.site === 'dim-eye')) continue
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

  let volcanic = 0
  let plateau = 0
  for (const tint of tone.regions) {
    const region = map.regions[tint.index]
    const weight = region.scarp
      ? regionWeight(x, z, region.poly, region.feather, true)
      : regionWeight(x, z, region.poly, Math.min(region.feather, 30))
    if (region.scarp) plateau = weight
    if (region.rough) volcanic = regionWeight(x, z, region.poly, region.feather)
    if (weight > 0) vertex.lerp(tint.color, weight * tint.strength)
  }

  const quarry = map.quarry
  const quarryReach = Math.hypot(x - quarry.p.x, z - quarry.p.z) / quarry.radius
  if (quarryReach < 1.6) vertex.lerp(tints.impact, (1 - Math.max(0, quarryReach - 1) / 0.6) * 0.35)

  const volcanoReach = Math.hypot(x - map.volcano.p.x, z - map.volcano.p.z) / map.volcano.baseRadius
  volcanic = Math.max(volcanic, 1 - smoothstep(1, 1.22, volcanoReach))
  if (volcanic > 0) {
    // Rusty fines collect on gentler ground. Fractured basalt shows on
    // steep slopes, with patchy exposure instead of horizontal bedding.
    const stone = fbm(x, z, 34, 3, 980)
    const bare = smoothstep(0.12, 0.86, slope + stone * 0.17)
    vertex.lerp(tints.basalt, volcanic * (0.12 + 0.62 * bare + 0.14 * smoothstep(400, 950, height)))
    vertex.multiplyScalar(1 + volcanic * (0.28 * stone + 0.2 * fbm(x, z, 7, 3, 984)))
  }

  for (const mound of tone.mounds) {
    const t = Math.hypot((x - mound.p.x) / mound.rx, (z - mound.p.z) / mound.ry)
    if (t < 1.2) vertex.lerp(mound.color, Math.min(1, (1.2 - t) * 2) * 0.7)
  }

  for (const crater of map.craters) {
    const reach = Math.hypot(x - crater.p.x, z - crater.p.z) / crater.radius
    if (reach > 1.05 && reach < 2.3) vertex.lerp(tints.impact, (1 - (reach - 1.05) / 1.25) * 0.28)
  }

  if (slope < 0.28) vertex.lerp(tints.scoured, 0.46 * channelGravel(x, z, height, map))

  // The sedimentary layers disappear under the volcanic table east of the wash.
  const head = map.canyons[0]?.stations.at(-1)
  plateau *= head ? 1 - smoothstep(head.p.x, head.p.x + 230, x) : 0
  // Dust settles on rubble and tilted benches, with bare rock showing through
  // on steeper faces. Keep the scree a value between sandy flats and cliffs.
  const cliff = Math.min(1, Math.max(0, (slope - 0.28 - plateau * 0.37) / 0.42))
  const scree = plateau * smoothstep(0.09, 0.32, slope) * (1 - cliff)
  if (scree > 0) {
    vertex.lerp(tints.talus, scree * 0.83)
    vertex.multiplyScalar(1 + scree * (0.24 * fbm(x, z, 13, 3, 968) + 0.13 * fbm(x, z, 3, 2, 969)))
  }
  if (cliff > 0 && plateau < 1 && volcanic < 1) {
    // Quarry and outlying cliffs.
    const bed = 0.5 + 0.5 * Math.sin(height * 0.28 + x * 0.012)
    vertex.lerp(bed > 0.62 ? tints.pale : tints.cliff, cliff * (1 - plateau) * (1 - volcanic) * (bed > 0.62 ? 0.5 : 0.72))
  }
  if (plateau > 0 && cliff > 0) {
    // Gently dipping strata continue through isolated buttes and both banks.
    // The shader adds the thinner beds per pixel to avoid aliasing on tall triangles.
    const level = height - 0.028 * x + 4 * fbm(x, z, 260, 2, 974)
    const red = smoothstep(16, 48, level) * (1 - 0.52 * smoothstep(138, 172, level))
    const exposure = plateau * cliff
    vertex.lerp(tints.shale, 0.74 * exposure)
    vertex.lerp(tints.ferric, 0.78 * red * exposure)
  }
  const lit = normal.x * shadeLight.x + normal.y * shadeLight.y + normal.z * shadeLight.z
  // Flat ground lands at 1; slopes facing the light brighten, slopes away darken.
  vertex.multiplyScalar(Math.max(0.25, 1 + ((lit - shadeLight.y) / shadeLength) * shadeStrength * (3 - plateau - 1.7 * volcanic)))
}
