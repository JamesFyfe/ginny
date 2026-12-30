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
  'first-hop': { id: 'first-hop', label: 'The first hill', kind: 'hill', x: -78, z: -34 },
  // Beside Percy's first drive, so each pad-leg mission sits ahead of where Percy is heading.
  ventifacts: { id: 'ventifacts', label: 'Ventifacts', kind: 'ventifacts', x: -15, z: -118 },
  'tracks-1': { id: 'tracks-1', label: 'First dark line', kind: 'tracks', x: 15, z: -119 },
  'tracks-2': { id: 'tracks-2', label: 'Second dark line', kind: 'tracks', x: -92.5, z: -167 },
  'basalt-sand': { id: 'basalt-sand', label: 'Basalt sand drift', kind: 'stain', x: -202, z: -211 },
  spherules: { id: 'spherules', label: 'Spherule patch', kind: 'spherules', x: -150, z: -285 },
  'pedestal-crater': { id: 'pedestal-crater', label: 'Pedestal crater', kind: 'crater', x: -95, z: -510 },
  'float-rock': { id: 'float-rock', label: 'Float rock', kind: 'float-rock', x: -130, z: -400 },
  // The hills through the volcano. Terrain features use the relief from config/map.ts.
  // The way out for the river, seen from the top of the butte.
  'butte-summit': { id: 'butte-summit', label: 'Butte summit', kind: 'feature', x: -598, z: -688 },
  'canyon-mouth': { id: 'canyon-mouth', label: 'Canyon mouth', kind: 'feature', x: -100, z: -1615 },
  // At the foot of the hill, 14 m from Percy's track.
  'knoll-top': { id: 'knoll-top', label: 'Pebble patch', kind: 'feature', x: -430, z: -720 },
  // Scout Percy's path (route-bend): Percy stops short of the butte, on the drive from stop 1,
  // where it can still go either way; the two ways round it.
  'butte-east': { id: 'butte-east', label: 'Where the route splits', kind: 'feature', x: -254, z: -354 },
  'route-south': { id: 'route-south', label: 'South way round', kind: 'feature', x: -574, z: -366 },
  'route-north': { id: 'route-north', label: 'North way round', kind: 'feature', x: -540, z: -930 },
  'knoll-summit-1': { id: 'knoll-summit-1', label: 'North hill', kind: 'feature', x: -457, z: -978 },
  'knoll-summit-2': { id: 'knoll-summit-2', label: 'South-west hill', kind: 'feature', x: -724, z: -603 },
  'knoll-summit-3': { id: 'knoll-summit-3', label: 'East hill', kind: 'feature', x: -102.9, z: -638.3 },
  // Halfway down the steep north side of the south-west hill (boulderTrack).
  'boulder-track-1': { id: 'boulder-track-1', label: 'Boulder track', kind: 'feature', x: -727, z: -642 },
  // The wall straight below Percy on the lip: stock radio reaches Percy from here.
  'quarry-east-wall': { id: 'quarry-east-wall', label: 'Crater wall', kind: 'feature', x: -975, z: -793 },
  'quarry-floor': { id: 'quarry-floor', label: 'Foot of the crater wall', kind: 'feature', x: -1072, z: -616 },
  // Where Ginny can wait between the crater's jobs: files reach Percy on the lip, and the floor is in view.
  'crater-bench': { id: 'crater-bench', label: 'Crater bench', kind: 'bench', x: -988, z: -750 },
  'hematite-nodules': { id: 'hematite-nodules', label: 'Hematite nodules', kind: 'rocks', x: -1155, z: -620 },
  // The layered hill at the lake's edge (map.ts, "Shore hill"): clay at its foot, a pale cap of carbonate.
  'shore-foot': { id: 'shore-foot', label: 'Foot of the shore hill', kind: 'feature', x: -1106, z: -1347 },
  'shore-cap': { id: 'shore-cap', label: 'Cap of the shore hill', kind: 'stain', x: -1154, z: -1459 },
  // The delta's cut front (map.ts, "Delta hill"): slanting beds in its south side, mudstone at its foot.
  'delta-face': { id: 'delta-face', label: 'Slanting beds', kind: 'feature', x: -728, z: -1693 },
  'delta-foot': { id: 'delta-foot', label: 'Delta mudstone', kind: 'feature', x: -692, z: -1641 },
  'ripples-1': { id: 'ripples-1', label: 'Ripples', kind: 'stain', x: -500, z: -1140 },
  'the-gate': { id: 'the-gate', label: 'Canyon entrance', kind: 'feature', x: 100, z: -1660 },
  'gypsum-veins': { id: 'gypsum-veins', label: 'Gypsum veins', kind: 'vein', x: 157, z: -1696 },
  'stair-1': { id: 'stair-1', label: 'Ramp foot', kind: 'feature', x: -177, z: -1140 },
  'stair-2': { id: 'stair-2', label: 'Ramp middle', kind: 'feature', x: 1, z: -1265 },
  'stair-3': { id: 'stair-3', label: 'Ramp top', kind: 'feature', x: 140, z: -1457 },
  sunbar: { id: 'sunbar', label: 'Sand bar', kind: 'feature', x: 835, z: -1743 },
  'north-wall': { id: 'north-wall', label: 'North wall of the wide bend', kind: 'feature', x: 835, z: -1915 },
  // The canyon's own flat floor at the entrance to the Narrows, in the north wall's shade.
  'shaded-mud': { id: 'shaded-mud', label: 'Foot of the north wall', kind: 'feature', x: 1055, z: -1851 },
  temple: { id: 'temple', label: 'Rock tower', kind: 'feature', x: 480, z: -1910 },
  'temple-foot': { id: 'temple-foot', label: 'Rock tower foot', kind: 'feature', x: 480, z: -1845 },
  'frost-floor': { id: 'frost-floor', label: 'Shaded floor', kind: 'stain', x: 700, z: -1810 },
  'narrows-entrance': { id: 'narrows-entrance', label: 'Narrows entrance', kind: 'feature', x: 1220, z: -1930 },
  'dry-fall': { id: 'dry-fall', label: 'Dry fall', kind: 'feature', x: 1480, z: -1940 },
  'plunge-pool': { id: 'plunge-pool', label: 'Plunge pool', kind: 'feature', x: 1551, z: -1953 },
  sinter: { id: 'sinter', label: 'Hot springs', kind: 'feature', x: 2230, z: -1800 },
  'olivine-sand': { id: 'olivine-sand', label: 'Olivine sand', kind: 'stain', x: 2500, z: -1815 },
  'tone-1': { id: 'tone-1', label: 'Listening spot 1', kind: 'rocks', x: 2175, z: -1695 },
  'tone-2': { id: 'tone-2', label: 'Listening spot 2', kind: 'feature', x: 2320, z: -1660 },
  'tone-3': { id: 'tone-3', label: 'Listening spot 3', kind: 'rocks', x: 2420, z: -1760 },
  polygons: { id: 'polygons', label: 'Polygonal ground', kind: 'stain', x: 2800, z: -1300 },
  'first-light': { id: 'first-light', label: 'First skylight', kind: 'feature', x: 2705, z: -1020 },
  'middle-eye': { id: 'middle-eye', label: 'Second skylight', kind: 'feature', x: 3000, z: -1155 },
  'dim-eye': { id: 'dim-eye', label: 'Ice patch', kind: 'feature', x: 3075, z: -1175 },
  'the-choke': { id: 'the-choke', label: 'Cave-in', kind: 'feature', x: 3110, z: -1200 },
  'ear-1': { id: 'ear-1', label: 'Microphone 1', kind: 'feature', x: 3035, z: -1369 },
  'ear-2': { id: 'ear-2', label: 'Microphone 2', kind: 'feature', x: 3053, z: -1089 },
  'ear-3': { id: 'ear-3', label: 'Microphone 3', kind: 'feature', x: 3230, z: -1080 },
  'aa-1': { id: 'aa-1', label: 'A\'a track 1', kind: 'feature', x: 2908.5, z: -1518.7 },
  'aa-2': { id: 'aa-2', label: 'A\'a track 2', kind: 'feature', x: 3158.6, z: -1658.6 },
  'aa-3': { id: 'aa-3', label: 'A\'a track 3', kind: 'feature', x: 3414.6, z: -1705.2 },
  'lava-bench': { id: 'lava-bench', label: 'First ledge', kind: 'feature', x: 3906, z: -1507 },
  'spatter-rim': { id: 'spatter-rim', label: 'Second ledge', kind: 'feature', x: 4300, z: -1209 },
  'collapse-shelf': { id: 'collapse-shelf', label: 'Third ledge', kind: 'feature', x: 4692, z: -1166 },
  shoulder: { id: 'shoulder', label: 'Fourth ledge', kind: 'feature', x: 4931, z: -1308 },
  'summit-rim': { id: 'summit-rim', label: 'Summit rim', kind: 'feature', x: 5000, z: -1545 },
  'summit-vent': { id: 'summit-vent', label: 'Summit vent', kind: 'feature', x: 5000, z: -1700 },
  'side-cone': { id: 'side-cone', label: 'Side cone rim', kind: 'feature', x: 3461, z: -1439 },
  // Where the meteorite lands (src/config/meteorite.ts): bare ground until it does.
  impact: { id: 'impact', label: 'New crater', kind: 'crater', x: 3240, z: -1518 },
  'impact-piece': { id: 'impact-piece', label: 'The meteorite', kind: 'rocks', x: 3224, z: -1502 },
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
  tracks: 3,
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
  'knoll-top': 14,
  'route-south': 60,
  'route-north': 50,
  'boulder-track-1': 36,
  'ripples-1': 15,
  'canyon-mouth': 130,
  'delta-face': 34,
  'stair-1': 30,
  'stair-2': 30,
  'stair-3': 30,
  temple: 15,
  'temple-foot': 15,
  'frost-floor': 15,
  'first-light': 16,
  'middle-eye': 14,
  'aa-1': 30,
  'aa-2': 30,
  'aa-3': 30,
  impact: 7,
}

/** Metres across of a site as a picture's subject. */
export function siteSize(site: Site): number {
  return siteSizes[site.id as SiteId] ?? kindSizes[site.kind]
}

/**
 * Sites the craft sets down on (arrive, landed, sample and instrument shots in
 * docs/missions.md), with the radius the mission allows (see missions.json) and
 * the rock-free circle kept around it, metres: barely wider, or it shows as a bare ring. The ground is level across each
 * radius (sites.test.ts). Sites past stop 1 use 4 m until their missions are built.
 * The first hill (`first-hop`) has rocks on top like the ground round it, with a
 * small bare spot in the middle so there is always somewhere to set down. Its mission
 * takes the whole top (`top`), out to where it slopes off; the radius here is the level middle.
 */
export const landingSites: readonly { id: SiteId; radius: number; clear: number }[] = [
  { id: 'first-hop', radius: 9, clear: 2 },
  { id: 'spherules', radius: 4, clear: 6 },
  { id: 'float-rock', radius: 6, clear: 9 },
  ...(
    [
      'basalt-sand', 'knoll-top', 'knoll-summit-1', 'knoll-summit-2', 'knoll-summit-3',
      'quarry-floor', 'crater-bench', 'hematite-nodules',
      'butte-summit', 'shore-foot', 'shore-cap', 'delta-foot',
      'gypsum-veins', 'sunbar', 'shaded-mud', 'temple', 'temple-foot', 'plunge-pool',
      'sinter', 'olivine-sand', 'tone-1', 'tone-2', 'tone-3',
      'first-light', 'middle-eye', 'dim-eye', 'the-choke', 'ear-1', 'ear-2', 'ear-3',
      'lava-bench', 'spatter-rim', 'collapse-shelf', 'shoulder', 'summit-rim', 'summit-vent', 'side-cone',
      'impact', 'impact-piece',
    ] as const
  ).map((id) => ({ id, radius: 4, clear: 4.6 })),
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

/**
 * Level spots kept smooth on the flats (game/map.ts), the first under the mission's
 * spherules. Nothing is drawn at them: every patch of beads is a deposit
 * (config/deposits.ts), so all of them look alike and all can be sampled.
 */
export type SpheruleStain = { x: number; z: number; stainRadius: number }

export const spheruleStains: readonly SpheruleStain[] = [
  { x: sites.spherules.x, z: sites.spherules.z, stainRadius: 3.4 },
  { x: -105, z: -320, stainRadius: 2.4 },
  { x: -255, z: -300, stainRadius: 2.1 },
  { x: -260, z: -250, stainRadius: 2.7 },
  { x: -125, z: -240, stainRadius: 1.9 },
  { x: -75, z: -270, stainRadius: 2.3 },
  { x: -300, z: -280, stainRadius: 2.6 },
  { x: -60, z: -215, stainRadius: 2 },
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
  /** Keep the cloud outside this radius, m, so a landing top stays clear. */
  inner?: number
}

export const siteScatters: readonly SiteScatter[] = [
  { site: 'tone-1', count: 14, radius: 10, inner: 7.2, minSize: 0.22, maxSize: 0.5, color: '#4a3428' },
  { site: 'tone-3', count: 18, radius: 10.5, inner: 7.2, minSize: 0.18, maxSize: 0.42, color: '#3d4a38' },
  { site: 'the-choke', count: 22, radius: 8, inner: 5, minSize: 0.25, maxSize: 0.65, color: '#48352b' },
  // Clusters of jagged blocks along Percy's track through the a'a: landmarks for Through the lava.
  { site: 'aa-1', count: 34, radius: 9, minSize: 0.28, maxSize: 0.8, color: '#2e241c' },
  { site: 'aa-2', count: 34, radius: 9, minSize: 0.28, maxSize: 0.8, color: '#2e241c' },
  { site: 'aa-3', count: 34, radius: 9, minSize: 0.28, maxSize: 0.8, color: '#2e241c' },
]

/**
 * Mineral patches baked into the terrain colours in groundColor.ts. The patches missions
 * send her to sample are ordinary deposits (config/deposits.ts), with no stain of their own.
 */
export type SiteStain = {
  site: SiteId
  /** The farthest it reaches, m. Its ragged edge mostly falls well short of this. */
  radius: number
  /** Keep it near the ground's own colour: a pale one reads as paint. */
  color: string
  opacity: number
  /** Drawn out along `yaw` (radians from east toward south): this many times as long as it is wide. */
  stretch?: { by: number; yaw: number }
  pattern?: 'ripples' | 'polygons' | 'veins'
}

export const siteStains: readonly SiteStain[] = [
  { site: 'quarry-floor', radius: 24, color: '#7a6b5d', opacity: 0.6 },
  { site: 'shore-foot', radius: 20, color: '#7a6a50', opacity: 0.5 },
  { site: 'shore-cap', radius: 34, color: '#bfa588', opacity: 0.5 },
  { site: 'delta-foot', radius: 20, color: '#665d56', opacity: 0.85 },
  // A bar lies along the channel.
  { site: 'sunbar', radius: 38, color: '#b98f66', opacity: 0.6, stretch: { by: 2.6, yaw: 0.37 } },
  // Lake mud showing along the foot of the wall.
  { site: 'shaded-mud', radius: 20, color: '#665d56', opacity: 0.7, stretch: { by: 1.8, yaw: -0.5 } },
  { site: 'plunge-pool', radius: 16, color: '#625648', opacity: 0.6 },
  { site: 'sinter', radius: 13, color: '#c9b598', opacity: 0.7, pattern: 'ripples' },
  { site: 'dim-eye', radius: 8, color: '#bfd2db', opacity: 0.82 },
  { site: 'the-choke', radius: 9, color: '#3d2926', opacity: 0.95, pattern: 'ripples' },
  { site: 'ripples-1', radius: 13, color: '#261c18', opacity: 0.6, pattern: 'ripples' },
  { site: 'frost-floor', radius: 11, color: '#b4b7ba', opacity: 0.45 },
  { site: 'polygons', radius: 40, color: '#33261f', opacity: 0.85, pattern: 'polygons' },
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
 * The furrow a boulder cut rolling down the south-west hill: a dark trench in the ground
 * colour (game/siteGround.ts), the stones it threw out lying along both sides, and the
 * boulder where it stopped, on the flat at the bottom.
 */
export const boulderTrack = {
  points: [[-733, -624], [-730, -633], [-727, -642], [-724, -651], [-720, -660]] as readonly (readonly [number, number])[],
  /** Trench width, and how strongly it darkens the ground at its middle, 0 to 1. */
  width: 3.4,
  strength: 0.92,
  color: '#2a1d16',
  /** Stones thrown out, lying this far either side of the middle, m. */
  stones: 260,
  stoneSpread: { from: 1.1, to: 2.4 },
  minSize: 0.08,
  maxSize: 0.34,
  stoneColor: '#4a382d',
} as const

export const trackBoulder: RockInstance = placed('models/rocks/boulder_a.glb', -719.2, -661.8, 2.6, 1.1, 0.12, 0.1)

/**
 * Solid site rocks, placed like scatter rocks so the collision world builds
 * them from the same hulls. The scene draws them in SiteFeatures.
 */
export const siteRocks: readonly RockInstance[] = [...allVentifactRocks, floatRockInstance, trackBoulder]

/** Horizontal footprint of a placed rock, metres. */
export function siteRockRadius(rock: RockInstance): number {
  return rockAssets[rock.asset].radius * rock.scale
}

/**
 * Dust-devil tracks: dark lines where the surface dust was lifted. Control points
 * are joined by a smooth curve. The two named tracks straddle Percy's first
 * drive. Their sites anchor the directions and the map search areas.
 */
const missionTracks: readonly DustDevilTrack[] = [
  {
    site: 'tracks-1',
    width: 3,
    strength: 0.58,
    points: [
      [-5, -177], [2, -165], [0, -150], [10, -136], [sites['tracks-1'].x, sites['tracks-1'].z],
      [12, -105], [17, -92], [29, -81], [31, -67], [38, -57],
    ],
  },
  {
    site: 'tracks-2',
    width: 3.2,
    strength: 0.58,
    points: [
      [-116, -238], [-109, -225], [-111, -211], [-103, -198], [-101, -183], [sites['tracks-2'].x, sites['tracks-2'].z],
      [-94, -152], [-86, -139], [-88, -126], [-80, -113],
    ],
  },
]

export type DustDevilTrack = { site?: SiteId; points: readonly (readonly [number, number])[]; width: number; strength: number }

/**
 * Flat, dusty plains (plan [east, north]) where older tracks lie: the lake floor
 * round the flats and the hills, outside the mission search areas.
 */
export const plainTrackAnchors: readonly { at: readonly [number, number]; seed: number }[] = [
  { at: [345, 110], seed: 0 },
  { at: [210, -190], seed: 1 },
  { at: [-550, -75], seed: 2 },
  { at: [635, -200], seed: 4 },
  { at: [200, 700], seed: 5 },
  { at: [-125, 805], seed: 6 },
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

/** Rocks kept off mission landing sites, the boulder track, and out of the ventifact cluster. */
export const siteKeepOuts: readonly RockKeepOut[] = [
  ...landingSites.map((site): RockKeepOut => ({
    kind: 'circle',
    x: sites[site.id].x,
    z: sites[site.id].z,
    radius: site.clear,
  })),
  ...boulderTrack.points.map(([x, z]): RockKeepOut => ({ kind: 'circle', x, z, radius: 5 })),
  ...allVentifactRocks.map((rock): RockKeepOut => ({
    kind: 'circle',
    x: rock.x,
    z: rock.z,
    radius: siteRockRadius(rock) + 0.7,
  })),
]
