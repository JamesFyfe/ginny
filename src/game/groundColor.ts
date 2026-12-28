/**
 * Vertex colour of the ground. Two looks meet here: fine sand mottling on the
 * detailed patch at the pad, and the blocked-out map's region tints with a
 * baked hillshade everywhere else. They blend across the patch edge.
 */
import { Color } from 'three'
import { boulderTrack, siteStains, sites, type SiteStain } from '../config/sites.ts'
import type { MapLayout } from '../config/map.ts'
import { channelGravel, compileMap, hillCover, oldRiverShade, polygonDistance, quarryInset, regionWeight, rippleShade, sinterShade, mapHeight, type HillCover } from './map.ts'
import { fbm } from './noise.ts'
import { bedrockTintAt } from './outcrops.ts'
import { furrowShade, mineralShade, trackShade } from './siteGround.ts'
import type { TerrainConfig } from './terrain.ts'
import type { Vec3 } from './vec.ts'
import { lavaAt, lavaSample } from './lava.ts'
import { volcanoFoot, volcanoHeight, volcanoTone } from './volcano.ts'

/** Baked hillshade so relief reads from the survey camera under a high sun. */
const shadeLight = { x: -0.55, y: 0.6, z: -0.58 }
const shadeStrength = 0.36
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
  bedrock: new Color('#6b4a3b'),
  talus: new Color('#a97959'),
  shale: new Color('#7f6453'),
  impact: new Color('#c39a6e'),
  /** Megaripples: pale dust on the crests, dark grit between them. */
  crests: new Color('#bd9670'),
  troughs: new Color('#503b2d'),
  /** Bare lake bed between the sand: only a little paler than the sand, or it reads as a stain. */
  lakebed: new Color('#b8916d'),
  basalt: new Color('#584c45'),
  /** The volcano: grey scree in the gullies, rusty dust on the ridges, baked rock in the crater, dark flows round the foot. */
  cinder: new Color('#4f5255'),
  rust: new Color('#846851'),
  baked: new Color('#4d4442'),
  flow: new Color('#36383b'),
  /** The frozen flows, and the dust lying in them. */
  lava: new Color('#2c2e32'),
  /** The old river's cemented bed, and the hot springs' silica. */
  gravel: new Color('#6a5344'),
  sinter: new Color('#cdbb9f'),
  silted: new Color('#665850'),
  /** Dust-devil tracks and the boulder's furrow: darker ground where the dust is gone. */
  scoured: new Color('#4a3427'),
  furrow: new Color(boulderTrack.color),
}

type Palette = {
  layout: MapLayout | undefined
  mounds: { p: { x: number; z: number }; rx: number; ry: number; color: Color }[]
  regions: { index: number; color: Color; strength: number; wander: number }[]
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
          region.tint ? [{ index, color: new Color(region.tint), strength: region.tintStrength ?? 0.4, wander: region.tintWander ?? 0 }] : [],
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
const hill: HillCover = { cover: 0, dip: 0, from: 0, to: 0 }
const mapColor = new Color()
const mons = volcanoTone()
const monsColor = new Color()
const lava = lavaSample()

/** Linear RGB written into `out` at `offset`. `drawnNormal` must be unit length. `tracks`: dust-devil tracks too (the ground's shader draws its own). */
export function groundColor(
  x: number,
  z: number,
  drawnNormal: Vec3,
  config: TerrainConfig,
  out: Float32Array,
  offset: number,
  height = 0,
  tracks = true,
): void {
  const normal = config.map ? colourNormal(x, z, drawnNormal, config.map) : drawnNormal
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
    // Weathered rock shows through in patches, with dust retained on benches.
    const lake = 1 - smoothstep(570, 730, Math.max(Math.abs(x + 310), Math.abs(z + 420)))
    if (lake > 0 && slope > 0.07) {
      const ledge = fbm(x, z, 10, 3, 139)
      const bare = smoothstep(0.16, 0.53, slope + ledge * 0.21)
      const beds = hillCover(x, z, compileMap(config.map), hill).cover
      patchColor.lerp(tints.bedrock, lake * bare * (0.63 + 0.21 * ledge) * (1 - 0.8 * beds))
    }
    const track = tracks ? trackShade(x, z) : 0
    if (track > 0) patchColor.lerp(tints.scoured, track)
    const furrow = furrowShade(x, z)
    if (furrow > 0) patchColor.lerp(tints.furrow, furrow)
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

type Lean = { x: number; z: number; radius: number; normal: Vec3 }
const leans = new WeakMap<MapLayout, Lean[]>()

/** The lie of the hillside each volcano ledge is cut into, measured past the ledge's ends. */
function hillsides(layout: MapLayout): Lean[] {
  const hit = leans.get(layout)
  if (hit) return hit
  // The last one is on the level rim.
  const next = layout.volcano.ledges.slice(0, -1).map(({ at: [east, north], radius }): Lean => {
    const reach = radius * 1.6
    const dx = (mapHeight(east + reach, -north, layout) - mapHeight(east - reach, -north, layout)) / (2 * reach)
    const dz = (mapHeight(east, -north + reach, layout) - mapHeight(east, -north - reach, layout)) / (2 * reach)
    const length = Math.hypot(dx, dz, 1)
    return { x: east, z: -north, radius, normal: { x: -dx / length, y: 1 / length, z: -dz / length } }
  })
  leans.set(layout, next)
  return next
}

/** On a volcano ledge, mostly the hillside's own normal: coloured as level ground it would be a bright patch on a dark slope. */
function colourNormal(x: number, z: number, normal: Vec3, layout: MapLayout): Vec3 {
  for (const lean of hillsides(layout)) {
    const d = Math.hypot(x - lean.x, z - lean.z)
    if (d >= lean.radius * 1.6) continue
    const w = 0.8 * (1 - smoothstep(lean.radius * 0.6, lean.radius * 1.6, d))
    const nx = normal.x + (lean.normal.x - normal.x) * w
    const ny = normal.y + (lean.normal.y - normal.y) * w
    const nz = normal.z + (lean.normal.z - normal.z) * w
    const length = Math.hypot(nx, ny, nz)
    return { x: nx / length, y: ny / length, z: nz / length }
  }
  return normal
}

/** A tint whose edge drifts in tongues and thins out, instead of following the outline. */
function wanderingWeight(x: number, z: number, poly: Parameters<typeof regionWeight>[2], wander: number): number {
  if (x < poly.minX - wander * 2 || x > poly.maxX + wander * 2 || z < poly.minZ - wander * 2 || z > poly.maxZ + wander * 2) return 0
  const wave = wander * 2.6
  const dx = wander * 1.5 * fbm(x, z, wave, 3, 991)
  const dz = wander * 1.5 * fbm(x, z, wave, 3, 992)
  const patch = wander * 0.7 * fbm(x, z, wave * 0.3, 3, 993)
  return 1 - smoothstep(-wander, wander * 0.8, polygonDistance(x + dx, z + dz, poly.points) + patch)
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
      : tint.wander > 0
        ? wanderingWeight(x, z, region.poly, tint.wander)
        : regionWeight(x, z, region.poly, Math.min(region.feather, 30))
    if (region.scarp) plateau = weight
    if (region.rough) volcanic = regionWeight(x, z, region.poly, region.feather)
    if (weight > 0) vertex.lerp(tint.color, weight * tint.strength)
  }

  const quarry = map.quarry
  const quarryReach = Math.hypot(x - quarry.p.x, z - quarry.p.z) / quarry.radius
  if (quarryReach < 1.6) vertex.lerp(tints.impact, (1 - Math.max(0, quarryReach - 1) / 0.6) * 0.35)

  // At a distance a single triangle spans the face and its talus.
  // Keep the exposed rock visible even when the averaged normal flattens.
  if (quarryReach > 0.71 && quarryReach < 1.27) {
    const inset = quarryInset(x, z, layout)
    if (inset > -4 && inset < 44) {
      const outcrop = smoothstep(-0.36, 0.18, fbm(x, z, 37, 3, 239))
      const face = smoothstep(1, 8, inset) * (1 - smoothstep(17, 44, inset))
      const crest = 1 - smoothstep(0, 4, Math.abs(inset))
      vertex.multiplyScalar(1 + 0.13 * crest - face * (0.1 + 0.28 * outcrop))
    }
  }

  const dx = x - map.volcano.p.x
  const dz = z - map.volcano.p.z
  const radius = Math.hypot(dx, dz)
  const volcanoReach = radius / volcanoFoot(dx / (radius || 1), dz / (radius || 1), map.volcano)
  volcanic = Math.max(volcanic, 1 - smoothstep(0.94, 1.3, volcanoReach + 0.2 * fbm(x, z, 260, 3, 990)))
  const onLava = lavaAt(x, z, map.volcano.lava, lava)
  const buried = onLava ? lava.cover : 0
  volcanic = Math.max(volcanic, buried)
  // Tongues of scree and dust overlap where the cone meets the plain.
  const cone = volcanoReach > 1.25 ? 0 : 1 - smoothstep(0.74, 1.06, volcanoReach + 0.3 * fbm(x, z, 210, 3, 988) + 0.12 * fbm(x, z, 48, 2, 991))
  if (volcanic > 0) {
    // Rusty fines collect on gentler ground. Fractured basalt shows on
    // steep slopes, with patchy exposure instead of horizontal bedding.
    const stone = fbm(x, z, 34, 3, 980)
    const bare = smoothstep(0.12, 0.86, slope + stone * 0.17)
    vertex.lerp(tints.basalt, volcanic * (0.12 + 0.62 * bare + 0.14 * smoothstep(400, 950, height)))
    if (cone > 0) {
      volcanoHeight(dx, dz, radius, 0, map.volcano, mons)
      // Loose grey scree fills the gullies. Dust holds on the ridges, thickest
      // on the blunt toes round the foot, and thins out toward the windy top.
      const patch = fbm(x, z, 230, 3, 985)
      const streak = fbm(dx / (radius + 60), dz / (radius + 60), 0.05, 3, 986)
      const low = smoothstep(0.15, 0.85, mons.down)
      const dust = smoothstep(-0.35, 0.75, mons.ridge * 0.7 + patch * 1.1 + streak * 0.7 + low * 0.45 - 0.28)
      monsColor.copy(tints.cinder).lerp(tints.rust, dust * (0.5 + 0.4 * low))
      monsColor.lerp(tints.baked, Math.max(0.8 * mons.crag * (1 - mons.bowl), mons.bowl * (0.35 + 0.5 * mons.wall)))
      // Old flows run dark out of the gullies and across the foot.
      const flow = smoothstep(0.02, 0.3, streak * 0.8 - mons.ridge * 0.35 + 0.8 * fbm(x, z, 310, 2, 987) - 0.06) * smoothstep(0.35, 0.7, mons.down)
      monsColor.lerp(tints.flow, 0.8 * flow)
      // Gully beds see less of the sky.
      monsColor.multiplyScalar(1 + 0.26 * mons.ridge * (1 - mons.bowl) - 0.42 * mons.crag * (1 - mons.bowl) - 0.24 * mons.bowl + 0.3 * streak)
      vertex.lerp(monsColor, cone)
    }
    vertex.multiplyScalar(1 + volcanic * (0.28 * stone + 0.2 * fbm(x, z, 7, 3, 984)))
    // Grey ash dulls the orange of the plain round the foot and through the foothills.
    const ash = volcanic * (1 - cone)
    vertex.r *= 1 - 0.1 * ash
    vertex.g *= 1 + 0.1 * ash
    vertex.b *= 1 + 0.28 * ash
  }

  // volcanoHeight has read other flows since.
  if (onLava && lavaAt(x, z, map.volcano.lava, lava) && lava.cover > 0) {
    // Bare dark rock on the crests, with blown dust caught between the bands.
    // Out on the level sheet it has buried most of the rock. The broken edges stay bare.
    const sheet = lava.sheet > 0 && lava.height === 0 ? smoothstep(0.75, 1, lava.sheet / layout.lavaSheet.thickness) * (1 - smoothstep(0.1, 0.35, slope)) : 0
    const caught = smoothstep(0.1, 0.8, 0.3 + 0.38 * sheet - (0.5 - 0.3 * sheet) * lava.band + 1.1 * fbm(x, z, 75, 3, 989))
    monsColor.copy(tints.lava).lerp(tints.silted, (0.66 + 0.2 * sheet) * caught).multiplyScalar(1 + 0.16 * lava.band)
    // Thin and dusty where a flow leaves its vent, so its margins don't stand out as two dark lines.
    const grown = lava.sheet > 0 && lava.height === 0 ? 1 : smoothstep(30, 120, lava.along)
    vertex.lerp(monsColor, lava.cover * 0.94 * grown)
  }

  for (const mound of tone.mounds) {
    const t = Math.hypot((x - mound.p.x) / mound.rx, (z - mound.p.z) / mound.ry)
    if (t >= 1.5) continue
    // The crust has worn through in places and thins out unevenly round the foot.
    const wear = fbm(x, z, 38, 3, 915)
    const crust = 1 - smoothstep(0.3, 1.15, t + 0.45 * wear + 0.2 * fbm(x, z, 9, 2, 916))
    vertex.lerp(mound.color, crust * (1 - smoothstep(1.1, 1.5, t)) * 0.5)
  }

  for (const crater of map.craters) {
    const reach = Math.hypot(x - crater.p.x, z - crater.p.z) / crater.radius
    if (reach > 1.05 && reach < 2.3) vertex.lerp(tints.impact, (1 - (reach - 1.05) / 1.25) * 0.28)
  }

  if (slope < 0.3) {
    const bed = bedrockTintAt(x, z)
    if (bed > 0) vertex.lerp(tints.lakebed, bed * (1 - smoothstep(0.16, 0.3, slope)))
  }
  const ripple = rippleShade(x, z, map)
  if (ripple.cover > 0) {
    vertex.lerp(tints.troughs, 0.38 * ripple.cover * (1 - ripple.crest))
    vertex.lerp(tints.crests, 0.7 * ripple.cover * smoothstep(0.25, 0.8, ripple.crest))
  }
  const oldBed = oldRiverShade(x, z, map)
  // Cemented gravel, darker than the dust round it, with a stony strip where the ridge is gone.
  if (oldBed.cover > 0) vertex.lerp(tints.gravel, oldBed.cover * (0.2 + 0.42 * oldBed.stands) * (0.75 + 0.5 * fbm(x, z, 21, 3, 768)))
  const silica = sinterShade(x, z, map)
  if (silica > 0) vertex.lerp(tints.sinter, silica * (0.36 + 0.5 * fbm(x, z, 12, 3, 794)))
  if (slope < 0.28) vertex.lerp(tints.scoured, 0.68 * channelGravel(x, z, height, map))

  // The sedimentary layers disappear under the volcanic table east of the canyon head.
  const head = map.canyons[0]?.stations.at(-1)
  plateau *= head ? 1 - smoothstep(head.p.x, head.p.x + 230, x) : 0
  plateau *= 1 - buried
  // The layered hills are the same beds, left standing out on the plain.
  plateau = Math.max(plateau, hillCover(x, z, map, hill).cover * (1 - 0.65 * volcanic))
  // Dust settles on rubble and tilted benches, with bare rock showing through
  // on steeper faces. Keep the scree a value between sandy flats and cliffs.
  const cliff = Math.min(1, Math.max(0, (slope - 0.28 - plateau * 0.37) / 0.42))
  const scree = plateau * smoothstep(0.09, 0.32, slope) * (1 - cliff)
  if (scree > 0) {
    vertex.lerp(tints.talus, scree * 0.83)
    vertex.multiplyScalar(1 + scree * (0.24 * fbm(x, z, 13, 3, 968) + 0.13 * fbm(x, z, 3, 2, 969)))
  }
  if (cliff > 0 && plateau < 1 && volcanic < 1) {
    // Outside the canyon, exposure varies with weathering across the face.
    const weathering = fbm(x, z, 27, 3, 973)
    vertex.lerp(tints.bedrock, cliff * (1 - plateau) * (1 - volcanic) * (0.68 + 0.2 * weathering))
  }
  if (plateau > 0 && cliff > 0) {
    // Dark shale under a patchy coating of pale dust.
    const wear = smoothstep(0.04, 0.62, fbm(x, z, 46, 3, 974) + 0.32 * fbm(x, z, 9, 2, 977))
    vertex.lerp(tints.shale, (0.95 - 0.43 * wear) * plateau * cliff)
  }
  const lit = normal.x * shadeLight.x + normal.y * shadeLight.y + normal.z * shadeLight.z
  // Flat ground lands at 1; slopes facing the light brighten, slopes away darken.
  vertex.multiplyScalar(Math.max(0.5, 1 + ((lit - shadeLight.y) / shadeLength) * shadeStrength * (3 - plateau - 1.7 * volcanic + 1.7 * cone)))
}
