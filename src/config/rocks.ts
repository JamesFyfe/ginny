/** Original dusty rocks for the Jezero ground, in metres. */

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
