/**
 * Named mission sites, in world metres from the pad: x east, z south (north is -z).
 * Missions in src/content/missions.json point at these by id. Hero features
 * (ventifacts, spherules, the float rock) are drawn at the same points.
 * See docs/missions.md for what each one is for.
 */
import type { RockInstance, RockKeepOut } from '../game/rocks.ts'
import { hash2 } from '../game/noise.ts'
import { rockAssets } from './rocks.ts'

/**
 * `feature` is a named spot whose look is the terrain itself: a wall, a ledge, a
 * skylight, a knoll. Other kinds have drawn art so a search can find them.
 */
export type SiteKind =
  | 'landing'
  | 'hill'
  | 'ventifacts'
  | 'tracks'
  | 'spherules'
  | 'crater'
  | 'float-rock'
  | 'stain'
  | 'rocks'
  | 'bench'
  | 'vein'
  | 'feature'

export type Site = {
  id: string
  label: string
  kind: SiteKind
  x: number
  z: number
}

export const sites = {
  'first-hop': { id: 'first-hop', label: 'The west ridge', kind: 'hill', x: -78, z: -34 },
  // Beside Percy's first drive, so each pad-leg mission sits ahead of where Percy is heading.
  ventifacts: { id: 'ventifacts', label: 'Ventifacts', kind: 'ventifacts', x: -42, z: -86 },
  // Two dust-devil tracks either side of the drive, at least 50 m apart.
  'tracks-1': { id: 'tracks-1', label: 'Tracks 1', kind: 'tracks', x: -104, z: -78 },
  'tracks-2': { id: 'tracks-2', label: 'Tracks 2', kind: 'tracks', x: -92.5, z: -167 },
  'basalt-sand': { id: 'basalt-sand', label: 'Basalt sand drift', kind: 'stain', x: -202, z: -211 },
  spherules: { id: 'spherules', label: 'Spherule patch', kind: 'spherules', x: -150, z: -285 },
  'pedestal-crater': { id: 'pedestal-crater', label: 'Pedestal crater', kind: 'crater', x: -405, z: -455 },
  'float-rock': { id: 'float-rock', label: 'Float rock', kind: 'float-rock', x: -270, z: -505 },
  'chain-1': { id: 'chain-1', label: 'Chain crater 1', kind: 'crater', x: -500.9, z: -80.9 },
  'chain-2': { id: 'chain-2', label: 'Chain crater 2', kind: 'crater', x: -800, z: -240 },
  // Knolls through Cinder Mons. Terrain features use the relief from config/map.ts.
  'pebble-flank-1': { id: 'pebble-flank-1', label: 'Pebble bed, west flank', kind: 'feature', x: -420, z: -740 },
  'pebble-flank-2': { id: 'pebble-flank-2', label: 'Pebble bed, east flank', kind: 'feature', x: -275, z: -725 },
  'knoll-top': { id: 'knoll-top', label: 'Knoll top', kind: 'feature', x: -342.4, z: -758.8 },
  // Scout Percy's path (route-bend): Percy waits east of Fork Butte; the two ways round it.
  'butte-east': { id: 'butte-east', label: 'East of Fork Butte', kind: 'feature', x: -510, z: -690 },
  'route-south': { id: 'route-south', label: 'South way round: fracture pavement', kind: 'feature', x: -655, z: -628 },
  'route-north': { id: 'route-north', label: 'North way round', kind: 'feature', x: -605, z: -768 },
  'pavement-east': { id: 'pavement-east', label: 'Fracture pavement, east', kind: 'feature', x: -548, z: -630 },
  'pavement-west': { id: 'pavement-west', label: 'Fracture pavement, west', kind: 'feature', x: -760, z: -625 },
  'knoll-summit-1': { id: 'knoll-summit-1', label: 'North knoll', kind: 'feature', x: -482.3, z: -918 },
  'knoll-summit-2': { id: 'knoll-summit-2', label: 'South-west knoll', kind: 'feature', x: -561.1, z: -518.8 },
  'knoll-summit-3': { id: 'knoll-summit-3', label: 'East knoll', kind: 'feature', x: -102.9, z: -638.3 },
  'boulder-track-1': { id: 'boulder-track-1', label: 'Boulder track', kind: 'feature', x: -575, z: -550 },
  'boulder-track-2': { id: 'boulder-track-2', label: 'Boulder track, lower', kind: 'feature', x: -545, z: -540 },
  'quarry-east-wall': { id: 'quarry-east-wall', label: 'Quarry east wall', kind: 'feature', x: -1000, z: -590 },
  'quarry-floor': { id: 'quarry-floor', label: 'Quarry floor', kind: 'feature', x: -1180, z: -640 },
  'hematite-nodules': { id: 'hematite-nodules', label: 'Hematite nodules', kind: 'rocks', x: -1155, z: -620 },
  'quarry-pit': { id: 'quarry-pit', label: 'The pit', kind: 'feature', x: -1415, z: -515 },
  'ejecta-1': { id: 'ejecta-1', label: 'Ejecta lobe', kind: 'feature', x: -960, z: -140 },
  'ejecta-2': { id: 'ejecta-2', label: 'Outer ejecta lobe', kind: 'feature', x: -1200, z: -40 },
  'bench-lower': { id: 'bench-lower', label: 'Lower bench', kind: 'bench', x: -850, z: -1490 },
  'bench-upper': { id: 'bench-upper', label: 'Upper bench', kind: 'bench', x: -1180, z: -1460 },
  'carbonate-sample': { id: 'carbonate-sample', label: 'Upper-bench carbonate', kind: 'stain', x: -1140, z: -1455 },
  'vein-1': { id: 'vein-1', label: 'Vein start', kind: 'vein', x: -1040, z: -1330 },
  'vein-2': { id: 'vein-2', label: 'Vein middle', kind: 'vein', x: -1080, z: -1345 },
  'vein-3': { id: 'vein-3', label: 'Vein end', kind: 'vein', x: -1120, z: -1360 },
  'ripples-1': { id: 'ripples-1', label: 'Ripples', kind: 'stain', x: -500, z: -1140 },
  'ripples-2': { id: 'ripples-2', label: 'Ripples, east', kind: 'stain', x: -385, z: -1160 },
  'inverted-channel': { id: 'inverted-channel', label: 'Inverted channel', kind: 'feature', x: -546.6, z: -1463 },
  foresets: { id: 'foresets', label: 'Foresets viewpoint', kind: 'feature', x: -643, z: -1495 },
  'butte-top': { id: 'butte-top', label: 'Kite Butte top', kind: 'feature', x: -643.1, z: -1562.7 },
  'the-gate': { id: 'the-gate', label: 'The Gate', kind: 'feature', x: 100, z: -1660 },
  'gypsum-veins': { id: 'gypsum-veins', label: 'Gate gypsum veins', kind: 'vein', x: 157, z: -1696 },
  'stair-1': { id: 'stair-1', label: 'Stair foot', kind: 'feature', x: 330, z: -1265 },
  'stair-2': { id: 'stair-2', label: 'Stair middle', kind: 'feature', x: 180, z: -1375 },
  'stair-3': { id: 'stair-3', label: 'Stair top', kind: 'feature', x: 60, z: -1460 },
  sunbar: { id: 'sunbar', label: 'The Sunbar', kind: 'feature', x: 835, z: -1743 },
  'north-wall': { id: 'north-wall', label: 'Amphitheater north wall', kind: 'feature', x: 835, z: -1915 },
  alcove: { id: 'alcove', label: 'The alcove', kind: 'feature', x: 1044.9, z: -1863.1 },
  temple: { id: 'temple', label: 'The Temple', kind: 'feature', x: 480, z: -1910 },
  'temple-foot': { id: 'temple-foot', label: 'Temple foot', kind: 'feature', x: 480, z: -1845 },
  'fin-yard-1': { id: 'fin-yard-1', label: 'Fin Yard', kind: 'feature', x: -370, z: -1440 },
  'fin-yard-2': { id: 'fin-yard-2', label: 'Fin Yard, east', kind: 'feature', x: -260, z: -1440 },
  'frost-floor': { id: 'frost-floor', label: 'Shaded floor', kind: 'stain', x: 700, z: -1810 },
  'narrows-entrance': { id: 'narrows-entrance', label: 'Narrows entrance', kind: 'feature', x: 1220, z: -1930 },
  'dry-fall': { id: 'dry-fall', label: 'Dry fall', kind: 'feature', x: 1480, z: -1940 },
  'plunge-pool': { id: 'plunge-pool', label: 'Plunge pool', kind: 'feature', x: 1515, z: -1932 },
  'meet-percy': { id: 'meet-percy', label: 'Rendezvous', kind: 'rocks', x: 1750, z: -1720 },
  sinter: { id: 'sinter', label: 'Sinter Terrace', kind: 'feature', x: 2230, z: -1800 },
  'olivine-sand': { id: 'olivine-sand', label: 'Olivine sand', kind: 'stain', x: 2500, z: -1815 },
  'tone-1': { id: 'tone-1', label: 'Listening spot 1', kind: 'rocks', x: 2175, z: -1695 },
  'tone-2': { id: 'tone-2', label: 'Listening spot 2', kind: 'stain', x: 2320, z: -1660 },
  'tone-3': { id: 'tone-3', label: 'Listening spot 3', kind: 'rocks', x: 2420, z: -1760 },
  'two-channels': { id: 'two-channels', label: 'Two channels', kind: 'feature', x: 2300, z: -1910 },
  polygons: { id: 'polygons', label: 'Polygonal ground', kind: 'stain', x: 2800, z: -1300 },
  'first-light': { id: 'first-light', label: 'First Light', kind: 'feature', x: 2705, z: -1020 },
  'middle-eye': { id: 'middle-eye', label: 'Middle Eye', kind: 'feature', x: 3000, z: -1155 },
  'dim-eye': { id: 'dim-eye', label: 'Dim Eye', kind: 'feature', x: 3075, z: -1175 },
  'the-choke': { id: 'the-choke', label: 'The choke', kind: 'feature', x: 3110, z: -1200 },
  'aa-1': { id: 'aa-1', label: 'A\'a track 1', kind: 'feature', x: 2900, z: -1450 },
  'aa-2': { id: 'aa-2', label: 'A\'a track 2', kind: 'feature', x: 3150, z: -1520 },
  'aa-3': { id: 'aa-3', label: 'A\'a track 3', kind: 'feature', x: 3400, z: -1600 },
  'lava-bench': { id: 'lava-bench', label: 'Lava Bench', kind: 'feature', x: 3953, z: -1515 },
  'spatter-rim': { id: 'spatter-rim', label: 'Spatter Cone rim', kind: 'feature', x: 4398, z: -1278 },
  'collapse-shelf': { id: 'collapse-shelf', label: 'Collapse Shelf', kind: 'feature', x: 4752, z: -1270 },
  shoulder: { id: 'shoulder', label: 'Shoulder', kind: 'feature', x: 4944, z: -1383 },
  'summit-rim': { id: 'summit-rim', label: 'Summit rim', kind: 'feature', x: 5000, z: -1545 },
  'summit-vent': { id: 'summit-vent', label: 'Summit vent', kind: 'feature', x: 5000, z: -1700 },
  'side-cone': { id: 'side-cone', label: 'Side cone rim', kind: 'feature', x: 3450, z: -1446 },
} as const satisfies Record<string, Site>

export type SiteId = keyof typeof sites

export function siteById(id: string): Site | undefined {
  return (sites as Record<string, Site>)[id]
}

/**
 * How big each kind of subject is, metres across: a picture counts from close up,
 * or from far enough back to fit all of it in, out to a reach that grows with it
 * (missionTuning.reachMetres). Sites listed in siteSizes override their kind.
 */
const kindSizes: Record<SiteKind, number> = {
  landing: 6,
  hill: 10,
  ventifacts: 8,
  tracks: 12,
  spherules: 7,
  crater: 30,
  'float-rock': 3,
  stain: 10,
  rocks: 8,
  bench: 16,
  vein: 6,
  feature: 20,
}

const siteSizes: Partial<Record<SiteId, number>> = {
  'pedestal-crater': 28,
  'chain-1': 12,
  'chain-2': 12,
  'pebble-flank-1': 10,
  'pebble-flank-2': 10,
  'knoll-top': 8,
  'route-south': 60,
  'route-north': 50,
  'boulder-track-1': 15,
  'boulder-track-2': 15,
  'ejecta-1': 80,
  'ejecta-2': 80,
  'quarry-pit': 30,
  'vein-1': 6,
  'vein-2': 6,
  'vein-3': 6,
  'ripples-1': 15,
  'ripples-2': 15,
  'stair-1': 30,
  'stair-2': 30,
  'stair-3': 30,
  temple: 15,
  'temple-foot': 15,
  'fin-yard-1': 30,
  'fin-yard-2': 30,
  'frost-floor': 15,
  'first-light': 16,
  'middle-eye': 14,
  'aa-1': 30,
  'aa-2': 30,
  'aa-3': 30,
}

/** Metres across of a site as a picture's subject. */
export function siteSize(site: Site): number {
  return siteSizes[site.id as SiteId] ?? kindSizes[site.kind]
}

/**
 * Sites the craft sets down on (arrive, landed, sample and instrument shots in
 * docs/missions.md), with the radius the mission allows (see missions.json) and
 * the rock-free circle kept around it, metres. The ground is level across each
 * radius (sites.test.ts). Sites past stop 1 use 4 m until their missions are built.
 * The west ridge (`first-hop`) keeps a clear top so the first accuracy landing
 * is on the hill, not a hunt through scattered rocks: anywhere inside its ring of
 * stones counts (the ring starts just past `clear`).
 */
export const landingSites: readonly { id: SiteId; radius: number; clear: number }[] = [
  { id: 'first-hop', radius: 9, clear: 10.5 },
  { id: 'spherules', radius: 4, clear: 6 },
  { id: 'float-rock', radius: 6, clear: 9 },
  ...(
    [
      'basalt-sand', 'knoll-top', 'knoll-summit-1', 'knoll-summit-2', 'knoll-summit-3',
      'quarry-floor', 'hematite-nodules', 'quarry-pit',
      'bench-lower', 'bench-upper', 'carbonate-sample', 'inverted-channel', 'butte-top',
      'gypsum-veins', 'sunbar', 'alcove', 'temple', 'temple-foot', 'plunge-pool', 'meet-percy',
      'sinter', 'olivine-sand', 'tone-1', 'tone-2', 'tone-3',
      'first-light', 'middle-eye', 'dim-eye', 'the-choke',
      'lava-bench', 'spatter-rim', 'collapse-shelf', 'shoulder', 'summit-rim', 'summit-vent', 'side-cone',
    ] as const
  ).map((id) => ({ id, radius: 4, clear: 7 })),
]

function assetIndex(file: string): number {
  const index = rockAssets.findIndex((asset) => asset.file === file)
  if (index < 0) throw new Error(`No rock asset ${file}`)
  return index
}

/**
 * Wind-cut rocks, offsets from the ventifacts site. Each asset's long axis is
 * its local z, so a yaw near 0 lays it along the north wind. Scale is uniform
 * so the collision hull is the scatter's own.
 */
const ventifactLayout: readonly { file: string; dx: number; dz: number; scale: number; yaw: number; tilt: number }[] = [
  { file: 'models/rocks/boulder_b.glb', dx: 0, dz: 0, scale: 1, yaw: 0.08, tilt: -0.04 },
  { file: 'models/rocks/stone_worn.glb', dx: -2.6, dz: 1.4, scale: 2.4, yaw: -0.12, tilt: -0.06 },
  { file: 'models/rocks/stone_worn.glb', dx: 2.4, dz: -1.3, scale: 1.9, yaw: 0.15, tilt: -0.03 },
  { file: 'models/rocks/stone_basalt.glb', dx: -0.8, dz: -3.1, scale: 1.7, yaw: 0.05, tilt: -0.05 },
  { file: 'models/rocks/boulder_b.glb', dx: 3.3, dz: 2.6, scale: 0.72, yaw: -0.06, tilt: -0.04 },
  { file: 'models/rocks/stone_worn.glb', dx: -3.7, dz: -1.8, scale: 1.5, yaw: 0.2, tilt: -0.05 },
]

/** How the ventifacts are cut. Lengths are in the asset's own units, before scale. */
export const ventifactShape = {
  /** Flutes around the long axis. */
  flutes: 15,
  fluteDepth: 0.016,
  /** Windward facet: the plane's tilt back from vertical, radians, and how far in it cuts. */
  facetTilt: 0.75,
  facetCut: 0.22,
  /** Triangle subdivisions so the flutes have vertices to bend. */
  subdivisions: 2,
} as const

export const floatRock = {
  file: 'models/rocks/boulder_a.glb',
  scale: 2.3,
  yaw: 0.6,
  sinkFraction: 0.14,
  color: '#221d1b',
} as const

export const spherulePatch = {
  count: 900,
  /** Radius of the grain cloud, metres. */
  radius: 2.6,
  minSize: 0.012,
  maxSize: 0.03,
  color: '#2a2522',
  /** Dark stain on the ground under the grains. */
  stainRadius: 3.4,
  stainStrength: 0.62,
} as const

/**
 * Impact spherules rain down over a wide area, so the mission's patch is one of
 * several dark stains on the Silt Flats; it is the biggest. Grains and stains are
 * visual only.
 */
export type SpheruleStain = { x: number; z: number; radius: number; stainRadius: number; count: number }

export const spheruleStains: readonly SpheruleStain[] = [
  { x: sites.spherules.x, z: sites.spherules.z, radius: spherulePatch.radius, stainRadius: spherulePatch.stainRadius, count: spherulePatch.count },
  { x: -105, z: -320, radius: 1.8, stainRadius: 2.4, count: 380 },
  { x: -255, z: -300, radius: 1.5, stainRadius: 2.1, count: 300 },
  { x: -260, z: -250, radius: 2, stainRadius: 2.7, count: 420 },
  { x: -125, z: -240, radius: 1.3, stainRadius: 1.9, count: 260 },
  { x: -75, z: -270, radius: 1.7, stainRadius: 2.3, count: 340 },
  { x: -300, z: -280, radius: 1.9, stainRadius: 2.6, count: 400 },
  { x: -60, z: -215, radius: 1.4, stainRadius: 2, count: 280 },
]

/**
 * Local stone beds and trails, visual only. The real collision rocks are in siteRocks.
 */
export type SiteScatter = {
  site: SiteId
  /** Stones in the cloud, or along the line. */
  count: number
  /** Cloud radius, or the line's half-width, m. */
  radius: number
  minSize: number
  maxSize: number
  color: string
  /** Lay the stones along a line from `site` to this site instead of in a cloud. */
  toward?: SiteId
  /** A boulder this big (radius, m) at `site`, where the track starts. */
  boulder?: number
  /** Keep the cloud outside this radius, m, so a landing top stays clear. */
  inner?: number
}

export const siteScatters: readonly SiteScatter[] = [
  // One rounded-pebble patch on the knoll top: large enough to see from 10 m, and the scoop site.
  { site: 'knoll-top', count: 220, radius: 4.5, minSize: 0.12, maxSize: 0.28, color: '#d2bea6' },
  { site: 'boulder-track-1', toward: 'boulder-track-2', count: 90, radius: 0.6, minSize: 0.08, maxSize: 0.22, color: '#5a4436', boulder: 0.9 },
  // West ridge: a ring of stones round the landing top. Inside the ring counts.
  { site: 'first-hop', count: 40, radius: 14.5, inner: 10.8, minSize: 0.28, maxSize: 0.7, color: '#6a5344' },
  { site: 'hematite-nodules', count: 80, radius: 3.2, minSize: 0.08, maxSize: 0.18, color: '#6a6560' },
  { site: 'vein-1', toward: 'vein-3', count: 350, radius: 0.38, minSize: 0.1, maxSize: 0.23, color: '#e4d8c4' },
  { site: 'vein-1', count: 42, radius: 2.2, minSize: 0.12, maxSize: 0.28, color: '#e4d8c4' },
  { site: 'vein-2', count: 36, radius: 1.8, minSize: 0.12, maxSize: 0.28, color: '#e4d8c4' },
  { site: 'meet-percy', count: 16, radius: 10, inner: 7.2, minSize: 0.25, maxSize: 0.55, color: '#5c4638' },
  { site: 'tone-1', count: 14, radius: 10, inner: 7.2, minSize: 0.22, maxSize: 0.5, color: '#4a3428' },
  { site: 'tone-3', count: 18, radius: 10.5, inner: 7.2, minSize: 0.18, maxSize: 0.42, color: '#3d4a38' },
  // Fracture pavement: broken blocks all across it, big enough to read from 50 m up.
  { site: 'pavement-east', toward: 'pavement-west', count: 900, radius: 36, minSize: 0.4, maxSize: 1.5, color: '#4b3b31' },
  { site: 'route-south', count: 260, radius: 30, minSize: 0.6, maxSize: 1.9, color: '#3f322a' },
  { site: 'the-choke', count: 22, radius: 8, inner: 5, minSize: 0.25, maxSize: 0.65, color: '#48352b' },
  { site: 'gypsum-veins', count: 36, radius: 3.4, minSize: 0.07, maxSize: 0.16, color: '#efe6d4' },
  // Ejecta lobe: the 4 m swell is too broad to pick from cruise, so blocks mark the photo spot.
  { site: 'ejecta-1', count: 42, radius: 14, minSize: 0.35, maxSize: 1.05, color: '#4a3c32' },
  // A'a photo points sit on the graded track; jagged blocks make each spot readable from above.
  { site: 'aa-1', count: 34, radius: 9, minSize: 0.28, maxSize: 0.8, color: '#2e241c' },
  { site: 'aa-2', count: 34, radius: 9, minSize: 0.28, maxSize: 0.8, color: '#2e241c' },
  { site: 'aa-3', count: 34, radius: 9, minSize: 0.28, maxSize: 0.8, color: '#2e241c' },
]

/**
 * Mineral patches baked into the terrain colours in groundColor.ts.
 */
export type SiteStain = {
  site: SiteId
  radius: number
  color: string
  opacity: number
  pattern?: 'ripples' | 'polygons' | 'veins'
}

export const siteStains: readonly SiteStain[] = [
  { site: 'basalt-sand', radius: 5.5, color: '#2c2826', opacity: 0.62 },
  { site: 'quarry-floor', radius: 12, color: '#807f77', opacity: 0.8 },
  { site: 'hematite-nodules', radius: 4, color: '#534c4a', opacity: 0.62 },
  { site: 'bench-lower', radius: 9, color: '#756346', opacity: 0.8 },
  { site: 'bench-upper', radius: 9, color: '#d8cbb4', opacity: 0.72 },
  { site: 'butte-top', radius: 8, color: '#8e8987', opacity: 0.8 },
  { site: 'gypsum-veins', radius: 8, color: '#faefda', opacity: 0.94, pattern: 'veins' },
  { site: 'sunbar', radius: 18, color: '#e7ba80', opacity: 0.6 },
  { site: 'plunge-pool', radius: 12, color: '#625648', opacity: 0.8 },
  { site: 'sinter', radius: 9, color: '#f4ead1', opacity: 0.9, pattern: 'ripples' },
  { site: 'dim-eye', radius: 8, color: '#bfd2db', opacity: 0.82 },
  { site: 'the-choke', radius: 9, color: '#3d2926', opacity: 0.95, pattern: 'ripples' },
  { site: 'ripples-1', radius: 10, color: '#261c18', opacity: 0.95, pattern: 'ripples' },
  { site: 'ripples-2', radius: 10, color: '#261c18', opacity: 0.95, pattern: 'ripples' },
  { site: 'frost-floor', radius: 7, color: '#d5dde4', opacity: 0.38 },
  { site: 'tone-2', radius: 5, color: '#c4b49a', opacity: 0.5 },
  { site: 'polygons', radius: 27, color: '#b7c0b4', opacity: 0.76, pattern: 'polygons' },
  { site: 'carbonate-sample', radius: 5, color: '#ddd2be', opacity: 0.55 },
  { site: 'olivine-sand', radius: 6, color: '#2f3a28', opacity: 0.55 },
  { site: 'ejecta-1', radius: 22, color: '#5a4638', opacity: 0.34 },
]

/** Mesh height at scale 1, metres, measured from the GLBs. Sets how far each rock is sunk. */
const assetHeights: Record<string, number> = {
  'models/rocks/boulder_b.glb': 0.58,
  'models/rocks/stone_worn.glb': 0.25,
  'models/rocks/stone_basalt.glb': 0.4,
  'models/rocks/boulder_a.glb': 0.97,
}

function placed(
  file: string,
  x: number,
  z: number,
  scale: number,
  yaw: number,
  tilt: number,
  sinkFraction: number,
): RockInstance {
  return {
    asset: assetIndex(file),
    x,
    z,
    yaw,
    tilt,
    roll: 0,
    scale,
    sink: (assetHeights[file] ?? 0.5) * scale * sinkFraction,
  }
}

export const ventifactRocks: readonly RockInstance[] = ventifactLayout.map((rock) =>
  placed(rock.file, sites.ventifacts.x + rock.dx, sites.ventifacts.z + rock.dz, rock.scale, rock.yaw, rock.tilt, 0.08),
)

/**
 * Ventifacts are not one-offs: the same north wind has cut rocks all over the pad
 * area. These smaller clusters reuse the main layout, turned and shrunk (each rock
 * still lies along the wind); the mission's cluster is just the biggest and best.
 * Solid, like the main cluster.
 */
const ventifactOutcrops: readonly { x: number; z: number; rocks: number; scale: number; turn: number }[] = [
  { x: 90, z: -25, rocks: 3, scale: 0.7, turn: 1.1 },
  { x: 25, z: -100, rocks: 2, scale: 0.6, turn: 2.4 },
  { x: 110, z: -100, rocks: 3, scale: 0.65, turn: -0.7 },
  { x: -150, z: -120, rocks: 2, scale: 0.7, turn: 0.4 },
  { x: 130, z: -40, rocks: 2, scale: 0.55, turn: -2 },
  { x: 75, z: -130, rocks: 3, scale: 0.6, turn: 3 },
]

export const outcropVentifactRocks: readonly RockInstance[] = ventifactOutcrops.flatMap((outcrop, index) => {
  const cos = Math.cos(outcrop.turn)
  const sin = Math.sin(outcrop.turn)
  return Array.from({ length: outcrop.rocks }, (_, k) => {
    const rock = ventifactLayout[(index + k) % ventifactLayout.length]
    const dx = rock.dx * outcrop.scale * 1.2
    const dz = rock.dz * outcrop.scale * 1.2
    const x = outcrop.x + dx * cos - dz * sin
    const z = outcrop.z + dx * sin + dz * cos
    return placed(rock.file, x, z, rock.scale * outcrop.scale, rock.yaw, rock.tilt, 0.08)
  })
})

/** Every wind-cut rock: the mission's cluster and the outcrops around the pad. */
export const allVentifactRocks: readonly RockInstance[] = [...ventifactRocks, ...outcropVentifactRocks]

export const floatRockInstance: RockInstance = placed(
  floatRock.file,
  sites['float-rock'].x,
  sites['float-rock'].z,
  floatRock.scale,
  floatRock.yaw,
  0.05,
  floatRock.sinkFraction,
)

/**
 * Solid site rocks, placed like scatter rocks so the collision world builds
 * them from the same hulls. The scene draws them in SiteFeatures.
 */
export const siteRocks: readonly RockInstance[] = [...allVentifactRocks, floatRockInstance]

/** Horizontal footprint of a placed rock, metres. */
export function siteRockRadius(rock: RockInstance): number {
  return rockAssets[rock.asset].radius * rock.scale
}

/**
 * Dust-devil tracks: dark lines where the surface dust was lifted. Control points
 * are joined by a smooth curve, so each passes through its points. The mission's
 * two run either side of Percy's first drive, through tracks-1 (west of it) and
 * tracks-2 (east of it, further on), at least 50 m apart. More lie out on the
 * plains (plainTracks), all well away from those two.
 */
const missionTracks: readonly DustDevilTrack[] = [
  {
    width: 3.2,
    strength: 0.55,
    points: [
      [-170, -50], [-161, -55], [-152, -56], [-143, -61], [-134, -63], [-124, -68], [-115, -70],
      [sites['tracks-1'].x, sites['tracks-1'].z], [-95, -82], [-87, -84],
    ],
  },
  {
    width: 2.8,
    strength: 0.5,
    points: [
      [-122, -185], [-115, -181], [-107, -177], [-100, -171], [sites['tracks-2'].x, sites['tracks-2'].z],
      [-84, -163], [-75, -157], [-67, -154], [-58, -148], [-49, -145], [-40, -140],
    ],
  },
]

export type DustDevilTrack = { points: readonly (readonly [number, number])[]; width: number; strength: number }

/**
 * Flat, dusty plains (plan [east, north]) where older tracks lie: the lake floor
 * round the Silt Flats and the Knoll Grounds. Each is 400 m or more from the
 * mission's tracks (sites.test.ts).
 */
export const plainTrackAnchors: readonly { at: readonly [number, number]; seed: number }[] = [
  { at: [355, 95], seed: 0 },
  { at: [185, -390], seed: 1 },
  { at: [-550, -75], seed: 2 },
  { at: [635, -200], seed: 4 },
  { at: [650, 325], seed: 5 },
  { at: [-125, 730], seed: 6 },
]

/** A track wandering south with the north wind, centred on `at`, its shape from `seed`. */
function plainTrack({ at: [east, north], seed: index }: (typeof plainTrackAnchors)[number]): DustDevilTrack {
  const seed = 517 + index * 31
  const count = 10 + Math.floor(hash2(index, 0, seed) * 6)
  let heading = (hash2(index, 1, seed) - 0.5) * 1.6
  let x = 0
  let z = 0
  const points: [number, number][] = [[0, 0]]
  for (let k = 1; k < count; k += 1) {
    heading += (hash2(index, k + 2, seed) - 0.5) * 0.7
    const step = 9 + hash2(k, index, seed + 1) * 4
    x += Math.sin(heading) * step
    z += Math.cos(heading) * step
    points.push([x, z])
  }
  const midX = points.reduce((sum, p) => sum + p[0], 0) / points.length
  const midZ = points.reduce((sum, p) => sum + p[1], 0) / points.length
  return {
    width: 2 + hash2(index, 90, seed) * 1.2,
    strength: 0.32 + hash2(index, 91, seed) * 0.18,
    points: points.map(([px, pz]): [number, number] => [
      Math.round((east + px - midX) * 10) / 10,
      Math.round((-north + pz - midZ) * 10) / 10,
    ]),
  }
}

export const plainTracks: readonly DustDevilTrack[] = plainTrackAnchors.map((anchor) => plainTrack(anchor))

export const dustDevilTracks: readonly DustDevilTrack[] = [...missionTracks, ...plainTracks]

/** Rocks kept off mission landing sites and out of the ventifact cluster. */
export const siteKeepOuts: readonly RockKeepOut[] = [
  ...landingSites.map((site): RockKeepOut => ({
    kind: 'circle',
    x: sites[site.id].x,
    z: sites[site.id].z,
    radius: site.clear,
  })),
  ...allVentifactRocks.map((rock): RockKeepOut => ({
    kind: 'circle',
    x: rock.x,
    z: rock.z,
    radius: siteRockRadius(rock) + 0.7,
  })),
]
