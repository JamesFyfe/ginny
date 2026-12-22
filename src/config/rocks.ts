/** Original dusty rocks for the Jezero ground, in metres. */

import { playArea } from './playArea.ts'
import { terrainTuning } from './tuning.ts'

export type RockRole = 'pebble' | 'cobble' | 'stone' | 'slab' | 'boulder' | 'paver' | 'flag'

export type RockAsset = {
  file: string // 'models/rocks/pebble_sharp.glb' relative to public/, same style as src/config/models.ts
  role: RockRole
  /** Half of the larger horizontal size, metres. Used to space instances. */
  radius: number
}

export const rockAssets = [
  { file: 'models/rocks/pebble_sharp.glb', role: 'pebble', radius: 0.07 },
  { file: 'models/rocks/pebble_round.glb', role: 'pebble', radius: 0.08 },
  { file: 'models/rocks/pebble_flat.glb', role: 'pebble', radius: 0.09 },
  { file: 'models/rocks/cobble_a.glb', role: 'cobble', radius: 0.15 },
  { file: 'models/rocks/cobble_b.glb', role: 'cobble', radius: 0.18 },
  { file: 'models/rocks/stone_jagged.glb', role: 'stone', radius: 0.31 },
  { file: 'models/rocks/stone_block.glb', role: 'stone', radius: 0.37 },
  { file: 'models/rocks/stone_worn.glb', role: 'stone', radius: 0.29 },
  { file: 'models/rocks/slab_wide.glb', role: 'slab', radius: 0.525 },
  { file: 'models/rocks/slab_broken.glb', role: 'slab', radius: 0.4 },
  { file: 'models/rocks/boulder_a.glb', role: 'boulder', radius: 0.625 },
  { file: 'models/rocks/boulder_b.glb', role: 'boulder', radius: 0.775 },
  { file: 'models/rocks/paver_hex.glb', role: 'paver', radius: 0.425 },
  { file: 'models/rocks/paver_trap.glb', role: 'paver', radius: 0.35 },
  { file: 'models/rocks/paver_split.glb', role: 'paver', radius: 0.525 },
  { file: 'models/rocks/paver_wide.glb', role: 'paver', radius: 0.675 },
  { file: 'models/rocks/paver_long.glb', role: 'paver', radius: 0.575 },
  { file: 'models/rocks/paver_broken.glb', role: 'paver', radius: 0.475 },
  { file: 'models/rocks/flag_a.glb', role: 'flag', radius: 0.21 },
  { file: 'models/rocks/flag_b.glb', role: 'flag', radius: 0.17 },
  { file: 'models/rocks/flag_c.glb', role: 'flag', radius: 0.25 },
  { file: 'models/rocks/flag_d.glb', role: 'flag', radius: 0.19 },
  { file: 'models/rocks/flag_e.glb', role: 'flag', radius: 0.275 },
  { file: 'models/rocks/pebble_chip.glb', role: 'pebble', radius: 0.055 },
  { file: 'models/rocks/pebble_grit.glb', role: 'pebble', radius: 0.035 },
  { file: 'models/rocks/pebble_nub.glb', role: 'pebble', radius: 0.065 },
  { file: 'models/rocks/stone_rust.glb', role: 'stone', radius: 0.49 },
  { file: 'models/rocks/stone_basalt.glb', role: 'stone', radius: 0.34 },
  { file: 'models/rocks/boulder_pale.glb', role: 'boulder', radius: 0.71 },
  { file: 'models/rocks/cobble_rust.glb', role: 'cobble', radius: 0.17 },
] as const

/** Camera distances, metres. Full detail inside `full`, the middle mesh to `mid`, the coarsest to `max`. */
export type RockLodRange = {
  full: number
  mid: number
  max: number
  /** Outer limit for Performance at normal camera zoom. */
  performanceMax: number
}

/** The 200 m detail patch around the pad. Tests scatter this whole area at once. */
export const rockPatch = {
  minX: -terrainTuning.size / 2,
  maxX: terrainTuning.size / 2,
  minZ: -terrainTuning.size / 2,
  maxZ: terrainTuning.size / 2,
}

/**
 * Where rocks may be scattered, metres: everything meshed. Chunks stream in
 * around the camera, so the size costs nothing until a chunk is near, and the
 * plain sand past the play area (playArea.ts) scatters nothing at all.
 */
export const rockArea = { ...playArea.bounds }

/**
 * Draw distance per role. A 7 cm pebble is two or three pixels at 30 m on a 1080p
 * screen, so it can drop out well before the stones that shape the skyline.
 */
export const rockLod: Record<RockRole, RockLodRange> = {
  pebble: { full: 8, mid: 18, max: 70, performanceMax: 40 },
  cobble: { full: 12, mid: 30, max: 120, performanceMax: 80 },
  flag: { full: 15, mid: 45, max: 240, performanceMax: 150 },
  paver: { full: 20, mid: 60, max: 280, performanceMax: 180 },
  stone: { full: 25, mid: 70, max: 440, performanceMax: 300 },
  slab: { full: 30, mid: 90, max: 1200, performanceMax: 900 },
  boulder: { full: 40, mid: 120, max: 1200, performanceMax: 900 },
}

export const rockLodSettings = {
  /** Fraction of the source triangles kept by each simplified level. */
  ratios: [0.35, 0.12],
  /** A simplified level never drops below this many triangles. */
  minTriangles: 24,
  /** Camera travel, metres, before the visible lists are rebuilt. */
  refresh: 1.5,
  /** Spatial grid cell, metres. */
  cell: 12,
} as const

/**
 * Rock chunks load around the camera in tiers, most complete first. A chunk
 * loads at the first tier whose reach covers it and steps down once past that
 * tier's keep distance. Higher tiers hold only `roles`: the small layers after
 * them are skipped, which makes them far cheaper to scatter. Every role must be
 * in each tier that is needed out to its `rockLod` max. Distances are to the
 * chunk's square, metres.
 */
export const rockStream: { tiers: readonly { reach: number; keep: number; roles: readonly RockRole[] | null }[] } = {
  tiers: [
    { reach: 160, keep: 220, roles: null },
    { reach: 500, keep: 580, roles: ['boulder', 'paver', 'slab', 'stone', 'flag'] },
    { reach: 1260, keep: 1350, roles: ['slab', 'boulder'] },
  ],
}
