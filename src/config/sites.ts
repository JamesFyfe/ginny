/**
 * Named mission sites, in world metres from the pad: x east, z south (north is -z).
 * Missions in src/content/missions.json point at these by id. Hero features
 * (ventifacts, spherules, the float rock) are drawn at the same points.
 * See docs/missions.md for what each one is for.
 */
import type { RockInstance, RockKeepOut } from '../game/rocks.ts'
import { rockAssets } from './rocks.ts'

/**
 * `feature` is a plain named spot (a wall, a bench, a ledge) with nothing drawn
 * for it yet; the terrain itself is the subject. Other kinds have hero art.
 */
export type SiteKind = 'landing' | 'ventifacts' | 'tracks' | 'spherules' | 'crater' | 'float-rock' | 'feature'

export type Site = {
  id: string
  label: string
  kind: SiteKind
  x: number
  z: number
}

export const sites = {
  'first-hop': { id: 'first-hop', label: 'The landing mark', kind: 'landing', x: -14, z: -44 },
  ventifacts: { id: 'ventifacts', label: 'Ventifacts', kind: 'ventifacts', x: 58, z: -62 },
  'tracks-1': { id: 'tracks-1', label: 'Tracks 1', kind: 'tracks', x: -45, z: -15 },
  'tracks-2': { id: 'tracks-2', label: 'Tracks 2', kind: 'tracks', x: -85, z: -40 },
  'tracks-3': { id: 'tracks-3', label: 'Tracks 3', kind: 'tracks', x: -125, z: -55 },
  spherules: { id: 'spherules', label: 'Spherule patch', kind: 'spherules', x: -240, z: -425 },
  'pedestal-crater': { id: 'pedestal-crater', label: 'Pedestal crater', kind: 'crater', x: -446, z: -379 },
  'float-rock': { id: 'float-rock', label: 'Float rock', kind: 'float-rock', x: -125, z: -370 },
  'chain-1': { id: 'chain-1', label: 'Chain crater 1', kind: 'crater', x: -500.9, z: -80.9 },
  'chain-2': { id: 'chain-2', label: 'Chain crater 2', kind: 'crater', x: -800, z: -240 },
  // Stops 2–10. Placeholder positions from docs/map.md (Phase A); the world workstream makes each landable.
  'pebble-flank-1': { id: 'pebble-flank-1', label: 'Pebble bed, west flank', kind: 'feature', x: -420, z: -740 },
  'pebble-flank-2': { id: 'pebble-flank-2', label: 'Pebble bed, east flank', kind: 'feature', x: -275, z: -725 },
  'knoll-top': { id: 'knoll-top', label: 'Knoll top', kind: 'feature', x: -342.4, z: -758.8 },
  'fracture-1': { id: 'fracture-1', label: 'Fracture pavement', kind: 'feature', x: -560, z: -638 },
  'fracture-2': { id: 'fracture-2', label: 'Fracture pavement edge', kind: 'feature', x: -665, z: -652 },
  'rim-track': { id: 'rim-track', label: 'Rim track', kind: 'feature', x: -622.2, z: -739.5 },
  'knoll-summit-1': { id: 'knoll-summit-1', label: 'North knoll', kind: 'feature', x: -482.3, z: -918 },
  'knoll-summit-2': { id: 'knoll-summit-2', label: 'South-west knoll', kind: 'feature', x: -561.1, z: -578.8 },
  'knoll-summit-3': { id: 'knoll-summit-3', label: 'East knoll', kind: 'feature', x: -102.9, z: -638.3 },
  'boulder-track-1': { id: 'boulder-track-1', label: 'Boulder track', kind: 'feature', x: -575, z: -610 },
  'boulder-track-2': { id: 'boulder-track-2', label: 'Boulder track, lower', kind: 'feature', x: -545, z: -600 },
  'quarry-east-wall': { id: 'quarry-east-wall', label: 'Quarry east wall', kind: 'feature', x: -1000, z: -590 },
  'quarry-floor': { id: 'quarry-floor', label: 'Quarry floor', kind: 'feature', x: -1180, z: -640 },
  'quarry-pit': { id: 'quarry-pit', label: 'The pit', kind: 'feature', x: -1415, z: -515 },
  'ejecta-1': { id: 'ejecta-1', label: 'Ejecta lobe', kind: 'feature', x: -960, z: -140 },
  'ejecta-2': { id: 'ejecta-2', label: 'Outer ejecta lobe', kind: 'feature', x: -1200, z: -40 },
  'bench-lower': { id: 'bench-lower', label: 'Lower bench', kind: 'feature', x: -850, z: -1490 },
  'bench-upper': { id: 'bench-upper', label: 'Upper bench', kind: 'feature', x: -1180, z: -1460 },
  'vein-1': { id: 'vein-1', label: 'Vein start', kind: 'feature', x: -1040, z: -1330 },
  'vein-2': { id: 'vein-2', label: 'Vein middle', kind: 'feature', x: -1080, z: -1345 },
  'vein-3': { id: 'vein-3', label: 'Vein end', kind: 'feature', x: -1120, z: -1360 },
  'ripples-1': { id: 'ripples-1', label: 'Ripples', kind: 'feature', x: -500, z: -1140 },
  'ripples-2': { id: 'ripples-2', label: 'Ripples, east', kind: 'feature', x: -385, z: -1160 },
  'inverted-channel': { id: 'inverted-channel', label: 'Inverted channel', kind: 'feature', x: -546.6, z: -1463 },
  foresets: { id: 'foresets', label: 'Foresets viewpoint', kind: 'feature', x: -643, z: -1495 },
  'butte-top': { id: 'butte-top', label: 'Kite Butte top', kind: 'feature', x: -643.1, z: -1562.7 },
  'the-gate': { id: 'the-gate', label: 'The Gate', kind: 'feature', x: 100, z: -1660 },
  'stair-1': { id: 'stair-1', label: 'Stair foot', kind: 'feature', x: 330, z: -1265 },
  'stair-2': { id: 'stair-2', label: 'Stair middle', kind: 'feature', x: 180, z: -1375 },
  'stair-3': { id: 'stair-3', label: 'Stair top', kind: 'feature', x: 60, z: -1460 },
  sunbar: { id: 'sunbar', label: 'The Sunbar', kind: 'feature', x: 835, z: -1880 },
  'north-wall': { id: 'north-wall', label: 'Amphitheater north wall', kind: 'feature', x: 835, z: -1915 },
  alcove: { id: 'alcove', label: 'The alcove', kind: 'feature', x: 1044.9, z: -1863.1 },
  temple: { id: 'temple', label: 'The Temple', kind: 'feature', x: 480, z: -1840 },
  'temple-foot': { id: 'temple-foot', label: 'Temple foot', kind: 'feature', x: 480, z: -1765 },
  'fin-yard-1': { id: 'fin-yard-1', label: 'Fin Yard', kind: 'feature', x: -370, z: -1440 },
  'fin-yard-2': { id: 'fin-yard-2', label: 'Fin Yard, east', kind: 'feature', x: -260, z: -1440 },
  'frost-floor': { id: 'frost-floor', label: 'Shaded floor', kind: 'feature', x: 700, z: -1810 },
  'narrows-entrance': { id: 'narrows-entrance', label: 'Narrows entrance', kind: 'feature', x: 1220, z: -1930 },
  'dry-fall': { id: 'dry-fall', label: 'Dry fall', kind: 'feature', x: 1480, z: -1940 },
  'plunge-pool': { id: 'plunge-pool', label: 'Plunge pool', kind: 'feature', x: 1515, z: -1932 },
  'meet-percy': { id: 'meet-percy', label: 'Rendezvous', kind: 'feature', x: 1750, z: -1720 },
  sinter: { id: 'sinter', label: 'Sinter Terrace', kind: 'feature', x: 2230, z: -1800 },
  'tone-1': { id: 'tone-1', label: 'Listening spot 1', kind: 'feature', x: 2175, z: -1695 },
  'tone-2': { id: 'tone-2', label: 'Listening spot 2', kind: 'feature', x: 2320, z: -1660 },
  'tone-3': { id: 'tone-3', label: 'Listening spot 3', kind: 'feature', x: 2420, z: -1760 },
  'two-channels': { id: 'two-channels', label: 'Two channels', kind: 'feature', x: 2300, z: -1910 },
  polygons: { id: 'polygons', label: 'Polygonal ground', kind: 'feature', x: 2800, z: -1300 },
  'first-light': { id: 'first-light', label: 'First Light', kind: 'feature', x: 2400, z: -1450 },
  'middle-eye': { id: 'middle-eye', label: 'Middle Eye', kind: 'feature', x: 2650, z: -1500 },
  'dim-eye': { id: 'dim-eye', label: 'Dim Eye', kind: 'feature', x: 2900, z: -1560 },
  'the-choke': { id: 'the-choke', label: 'The choke', kind: 'feature', x: 3246.3, z: -1637.9 },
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
  ventifacts: 8,
  tracks: 12,
  spherules: 7,
  crater: 30,
  'float-rock': 3,
  feature: 20,
}

const siteSizes: Partial<Record<SiteId, number>> = {
  'pedestal-crater': 28,
  'chain-1': 12,
  'chain-2': 12,
  'pebble-flank-1': 10,
  'pebble-flank-2': 10,
  'knoll-top': 6,
  'fracture-1': 30,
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
  'first-light': 15,
  'middle-eye': 15,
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
 * The landing mark (`first-hop`) is left off on purpose: rocks scatter there as
 * anywhere else, and picking a clear spot is part of the test.
 */
export const landingSites: readonly { id: SiteId; radius: number; clear: number }[] = [
  { id: 'spherules', radius: 4, clear: 6 },
  { id: 'float-rock', radius: 6, clear: 9 },
  ...(
    [
      'knoll-top', 'knoll-summit-1', 'knoll-summit-2', 'knoll-summit-3',
      'quarry-floor', 'quarry-pit',
      'bench-lower', 'bench-upper', 'inverted-channel', 'butte-top',
      'sunbar', 'alcove', 'temple', 'temple-foot', 'plunge-pool', 'meet-percy',
      'sinter', 'tone-1', 'tone-2', 'tone-3',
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
  { x: -195, z: -460, radius: 1.8, stainRadius: 2.4, count: 380 },
  { x: -345, z: -440, radius: 1.5, stainRadius: 2.1, count: 300 },
  { x: -350, z: -390, radius: 2, stainRadius: 2.7, count: 420 },
  { x: -215, z: -380, radius: 1.3, stainRadius: 1.9, count: 260 },
  { x: -165, z: -410, radius: 1.7, stainRadius: 2.3, count: 340 },
  { x: -390, z: -420, radius: 1.9, stainRadius: 2.6, count: 400 },
  { x: -200, z: -330, radius: 1.4, stainRadius: 2, count: 280 },
]

/**
 * Placeholder art for the Knolls feature sites, so there is something to find and
 * frame: rounded pale pebbles on the beds and the knoll top, and a line of stones
 * from each boulder track's boulder downslope. Visual only, no collision. Real
 * models can replace these later.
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
}

export const siteScatters: readonly SiteScatter[] = [
  { site: 'pebble-flank-1', count: 260, radius: 5, minSize: 0.03, maxSize: 0.09, color: '#c9b59e' },
  { site: 'pebble-flank-2', count: 260, radius: 5, minSize: 0.03, maxSize: 0.09, color: '#c9b59e' },
  { site: 'knoll-top', count: 120, radius: 3, minSize: 0.03, maxSize: 0.08, color: '#c2ad95' },
  { site: 'boulder-track-1', toward: 'boulder-track-2', count: 90, radius: 0.6, minSize: 0.08, maxSize: 0.22, color: '#5a4436', boulder: 0.9 },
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
 * Dust-devil tracks west of the pad: dark lines where the surface dust was
 * lifted. Control points are joined by a smooth curve, so each passes through
 * its points. The main track runs through tracks-1..3.
 */
export const dustDevilTracks: readonly { points: readonly (readonly [number, number])[]; width: number; strength: number }[] = [
  {
    width: 3.2,
    strength: 0.55,
    points: [
      [-20, -2], [-28, -9], [-36, -8], [sites['tracks-1'].x, sites['tracks-1'].z], [-53, -21], [-60, -19],
      [-68, -27], [-76, -35], [sites['tracks-2'].x, sites['tracks-2'].z], [-93, -41], [-101, -48], [-110, -52],
      [-117, -50], [sites['tracks-3'].x, sites['tracks-3'].z], [-133, -61], [-141, -59], [-150, -65], [-158, -63],
    ],
  },
  {
    width: 2.2,
    strength: 0.42,
    points: [
      [-28, -52], [-36, -46], [-41, -37], [-49, -33], [-55, -24], [-58, -12], [-66, -5], [-71, 6], [-80, 12],
    ],
  },
  {
    width: 2.4,
    strength: 0.38,
    points: [[-98, -88], [-108, -80], [-114, -70], [-122, -66], [-128, -52], [-127, -41], [-134, -30], [-139, -18]],
  },
  {
    width: 1.6,
    strength: 0.25,
    points: [[-62, -70], [-70, -62], [-80, -60], [-88, -52], [-92, -40], [-99, -31], [-104, -18]],
  },
]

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
