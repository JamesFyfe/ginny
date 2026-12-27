/** Original dusty rocks for the Jezero ground, in metres. */

import { playArea } from './playArea.ts'
import { terrainTuning } from './tuning.ts'

export type RockRole = 'pebble' | 'cobble' | 'stone' | 'slab' | 'boulder' | 'paver' | 'flag' | 'block' | 'ledge'

/** Ground with loose rock of its own (groundKind in src/game/map.ts). Everywhere else is lake bed and dust. */
export type RockGround = 'lava' | 'breccia' | 'sinter'

export type RockAsset = {
  file: string // 'models/rocks/pebble_sharp.glb' relative to public/, same style as src/config/models.ts
  role: RockRole
  /** Half of the larger horizontal size, metres. Used to space instances. */
  radius: number
  /** Lies only on this ground. Shapes from scripts/generate-geology-rocks.py. */
  ground?: RockGround
  /** Smallest and largest it comes, metres across, when that is not its role's range. */
  across?: readonly [number, number]
}

export const rockAssets: readonly RockAsset[] = [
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
  { file: 'models/rocks/block_a.glb', role: 'block', radius: 1.45 },
  { file: 'models/rocks/block_b.glb', role: 'block', radius: 1.65 },
  { file: 'models/rocks/block_c.glb', role: 'block', radius: 1.375 },
  { file: 'models/rocks/block_d.glb', role: 'block', radius: 1.8 },
  { file: 'models/rocks/ledge_a.glb', role: 'ledge', radius: 2.3 },
  { file: 'models/rocks/ledge_b.glb', role: 'ledge', radius: 1.9 },
  { file: 'models/rocks/ledge_c.glb', role: 'ledge', radius: 2.6 },
  // Rafts of crust, whole and in stacked plates.
  { file: 'models/rocks/lava_slab_a.glb', role: 'boulder', radius: 1.2, ground: 'lava', across: [1, 3] },
  { file: 'models/rocks/lava_slab_b.glb', role: 'slab', radius: 1.1, ground: 'lava', across: [1, 3] },
  // A shape listed twice is the same mesh at two sizes: big blocks are placed with more care.
  { file: 'models/rocks/lava_block_a.glb', role: 'boulder', radius: 0.95, ground: 'lava', across: [0.5, 1.7] },
  { file: 'models/rocks/lava_block_b.glb', role: 'boulder', radius: 0.975, ground: 'lava', across: [0.6, 1.7] },
  { file: 'models/rocks/lava_block_a.glb', role: 'block', radius: 0.95, ground: 'lava', across: [1.7, 3] },
  { file: 'models/rocks/lava_block_b.glb', role: 'block', radius: 0.975, ground: 'lava', across: [1.7, 3] },
  { file: 'models/rocks/breccia_a.glb', role: 'boulder', radius: 0.95, ground: 'breccia', across: [0.5, 1.7] },
  { file: 'models/rocks/breccia_b.glb', role: 'stone', radius: 0.575, ground: 'breccia' },
  { file: 'models/rocks/breccia_a.glb', role: 'block', radius: 0.95, ground: 'breccia', across: [1.7, 2.5] },
  { file: 'models/rocks/sinter_a.glb', role: 'flag', radius: 0.24, ground: 'sinter', across: [0.2, 0.6] },
  { file: 'models/rocks/sinter_b.glb', role: 'slab', radius: 0.46, ground: 'sinter', across: [0.4, 1] },
]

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
  cobble: { full: 9, mid: 26, max: 120, performanceMax: 80 },
  flag: { full: 15, mid: 45, max: 240, performanceMax: 150 },
  paver: { full: 16, mid: 50, max: 280, performanceMax: 180 },
  stone: { full: 18, mid: 56, max: 440, performanceMax: 300 },
  slab: { full: 24, mid: 75, max: 1200, performanceMax: 900 },
  boulder: { full: 28, mid: 95, max: 1200, performanceMax: 900 },
  ledge: { full: 34, mid: 120, max: 900, performanceMax: 650 },
  block: { full: 45, mid: 150, max: 1200, performanceMax: 1100 },
}

export const rockLodSettings = {
  /** Fraction of the source triangles kept by each simplified level. */
  ratios: [0.2, 0.055],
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
    { reach: 500, keep: 580, roles: ['block', 'ledge', 'boulder', 'paver', 'slab', 'stone', 'flag'] },
    { reach: 1260, keep: 1350, roles: ['block', 'ledge', 'slab', 'boulder'] },
  ],
}

/**
 * Workers that scatter rocks. Behind the loading screen more of them share the work, as long as
 * `spareCores` are left for the page, the graphics and the terrain workers.
 */
export const rockWorkers = { playing: 2, loading: 6, spareCores: 4 } as const

/**
 * What the stones are, after Mastcam-Z's Jezero and Mastcam's Gale: dark grey lava blocks,
 * brown and rusty ones, and pale lake beds. sRGB, before dust.
 */
export const stoneColors = {
  basalt: '#6a6866',
  slate: '#54565a',
  brown: '#85695a',
  rust: '#7d5848',
  tan: '#a38d7a',
  pale: '#b5a18d',
  silica: '#cfc1ab',
} as const

export type StoneColor = keyof typeof stoneColors

/** The stones each shape comes in. A repeat makes one likelier. */
export const roleStones: Record<RockRole, readonly StoneColor[]> = {
  pebble: ['basalt', 'slate', 'brown', 'brown', 'rust', 'tan'],
  cobble: ['basalt', 'basalt', 'slate', 'brown', 'rust', 'tan'],
  stone: ['basalt', 'basalt', 'slate', 'brown', 'tan'],
  boulder: ['basalt', 'basalt', 'slate', 'brown', 'tan'],
  block: ['basalt', 'basalt', 'slate', 'brown', 'tan'],
  slab: ['tan', 'pale', 'pale', 'brown'],
  paver: ['tan', 'pale', 'pale'],
  flag: ['tan', 'pale', 'pale', 'brown'],
  ledge: ['pale', 'pale', 'tan'],
}

/** What loose rock is made of on ground of its own, whatever its shape. */
export const groundStones: Record<RockGround, readonly StoneColor[]> = {
  lava: ['basalt', 'basalt', 'slate', 'slate', 'brown'],
  breccia: ['brown', 'brown', 'basalt', 'rust', 'tan'],
  sinter: ['silica', 'silica', 'silica', 'pale'],
}

/** How loose rock changes with the ground under it (src/game/rocks.ts). */
export const groundRocks = {
  /** Metres between the points where the ground is read. It is blended between them. */
  grid: 6,
  /** How likely a shape of that ground is, against each ordinary one of its size. */
  weight: { lava: 3, breccia: 2, sinter: 1 },
  /** Lava this strong is all lava rock. Only its broken edges are stronger, up to 1. */
  lavaFull: 0.4,
  /** Where along that range the blocks crowd in, and the chance of each size there. */
  margin: { from: 0.55, to: 0.95, chance: { block: 0.12, boulder: 0.42, slab: 0.42, stone: 0.3, cobble: 0.2 } },
  /** Bits of crust on the silica, in place of lake bed plates. */
  crust: { flag: 0.24, slab: 0.16 },
} as const

/** Bedded shapes are lake rock whatever their size. */
export const beddedRocks: ReadonlySet<string> = new Set(['models/rocks/boulder_pale.glb', 'models/rocks/block_c.glb', 'models/rocks/stone_block.glb'])

export const rockLook = {
  /** Metres one tile of the stone texture covers, and how deep it looks. */
  coarseTile: 1.7,
  fineTile: 0.41,
  coarseBump: 1.5,
  fineBump: 0.95,
  /** Most of a rock's top the dust can hide, 0..1. */
  dustCover: 0.78,
  /** The dust on rocks is a little brighter than the ground it came from. */
  dustLight: 1.12,
  /** Sand banked against a rock, as a share of the height that shows, and its limits in metres. */
  skirt: { share: 0.24, min: 0.006, max: 0.22 },
} as const

/** Boulder fields and bare lake bed (src/game/outcrops.ts). `from` and `to` are the noise levels, about -1..1, where each starts and is full. */
export const outcropTuning = {
  boulders: { seed: 5310, wavelength: 170, from: 0.14, to: 0.42 },
  bedrock: { seed: 5320, wavelength: 95, from: 0.12, to: 0.34 },
  /** The ground's paler colour there: it fades in over a wider band than the flat rocks, so the patch has no outline. */
  bedrockTint: { from: -0.12, to: 0.62, strength: 0.42 },
  /** Metres from the pad where boulder fields may begin, and may be full. */
  padClear: { from: 110, to: 190 },
} as const
