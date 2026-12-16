/**
 * Named mission sites, in world metres from the pad: x east, z south (north is -z).
 * Missions in src/content/missions.json point at these by id. Hero features
 * (ventifacts, spherules, the float rock) are drawn at the same points.
 * See docs/missions.md for what each one is for.
 */
import type { RockInstance, RockKeepOut } from '../game/rocks.ts'
import { rockAssets } from './rocks.ts'

export type SiteKind = 'landing' | 'ventifacts' | 'tracks' | 'spherules' | 'crater' | 'float-rock'

export type Site = {
  id: string
  label: string
  kind: SiteKind
  x: number
  z: number
}

export const sites = {
  'first-hop': { id: 'first-hop', label: 'First hop', kind: 'landing', x: -14, z: -44 },
  ventifacts: { id: 'ventifacts', label: 'Ventifacts', kind: 'ventifacts', x: 58, z: -62 },
  'tracks-1': { id: 'tracks-1', label: 'Tracks 1', kind: 'tracks', x: -45, z: -15 },
  'tracks-2': { id: 'tracks-2', label: 'Tracks 2', kind: 'tracks', x: -85, z: -40 },
  'tracks-3': { id: 'tracks-3', label: 'Tracks 3', kind: 'tracks', x: -125, z: -55 },
  spherules: { id: 'spherules', label: 'Spherule patch', kind: 'spherules', x: 206, z: 150 },
  'pedestal-crater': { id: 'pedestal-crater', label: 'Pedestal crater', kind: 'crater', x: 297.4, z: 40.2 },
  'float-rock': { id: 'float-rock', label: 'Float rock', kind: 'float-rock', x: 112, z: 282 },
  'chain-1': { id: 'chain-1', label: 'Chain crater 1', kind: 'crater', x: -162.4, z: -19.3 },
  'chain-2': { id: 'chain-2', label: 'Chain crater 2', kind: 'crater', x: -302.2, z: -99.7 },
} as const satisfies Record<string, Site>

export type SiteId = keyof typeof sites

export function siteById(id: string): Site | undefined {
  return (sites as Record<string, Site>)[id]
}

/**
 * Sites the craft sets down on, with the radius the mission allows (see
 * missions.json) and the rock-free circle kept around it, metres.
 */
export const landingSites: readonly { id: SiteId; radius: number; clear: number }[] = [
  { id: 'first-hop', radius: 5, clear: 7 },
  { id: 'spherules', radius: 4, clear: 6 },
  { id: 'float-rock', radius: 6, clear: 9 },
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
export const siteRocks: readonly RockInstance[] = [...ventifactRocks, floatRockInstance]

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
  ...ventifactRocks.map((rock): RockKeepOut => ({
    kind: 'circle',
    x: rock.x,
    z: rock.z,
    radius: siteRockRadius(rock) + 0.7,
  })),
]
