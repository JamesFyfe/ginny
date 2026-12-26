/**
 * The explored mask (docs/map.md, "The map"): a bit per exploreTuning.cellMetres
 * cell over the meshed world, set round Ginny as she flies (wider the higher she
 * is) and round the start. The pop-up map shows explored ground sharp and the rest
 * as blurred, muted imagery. Saved in the campaign as base64.
 *
 * Masks are treated as immutable: revealing returns the same array when nothing
 * new is seen, and a copy otherwise, so campaign snapshots can share them.
 */
import { exploreTuning } from '../config/exploration.ts'

export type ExploreGrid = {
  minX: number
  minZ: number
  cell: number
  cols: number
  rows: number
}

const { bounds, cellMetres } = exploreTuning

/** The grid the campaign's mask uses. */
export const exploreGrid: ExploreGrid = {
  minX: bounds.minX,
  minZ: bounds.minZ,
  cell: cellMetres,
  cols: Math.ceil((bounds.maxX - bounds.minX) / cellMetres),
  rows: Math.ceil((bounds.maxZ - bounds.minZ) / cellMetres),
}

/** Bytes a mask on `grid` takes. */
export function maskBytes(grid: ExploreGrid = exploreGrid): number {
  return Math.ceil((grid.cols * grid.rows) / 8)
}

/** Nothing explored. */
export function emptyMask(grid: ExploreGrid = exploreGrid): Uint8Array {
  return new Uint8Array(maskBytes(grid))
}

/** Whether cell (col, row) is explored. Off the grid is not. */
export function cellExplored(mask: Uint8Array, col: number, row: number, grid: ExploreGrid = exploreGrid): boolean {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return false
  const index = row * grid.cols + col
  return (mask[index >> 3] & (1 << (index & 7))) !== 0
}

/** Whether the world point (x, z) is explored. */
export function isExplored(mask: Uint8Array, x: number, z: number, grid: ExploreGrid = exploreGrid): boolean {
  return cellExplored(mask, Math.floor((x - grid.minX) / grid.cell), Math.floor((z - grid.minZ) / grid.cell), grid)
}

/** Share of the grid explored, 0..1. */
export function exploredShare(mask: Uint8Array, grid: ExploreGrid = exploreGrid): number {
  let count = 0
  for (const byte of mask) {
    let b = byte
    while (b) {
      count += b & 1
      b >>= 1
    }
  }
  return count / (grid.cols * grid.rows)
}

/** How far round Ginny she sees, m, at `agl` metres above the ground. */
export function revealRadius(agl: number): number {
  const { groundRadius, perMetreAgl, maxRadius } = exploreTuning
  return Math.min(maxRadius, groundRadius + perMetreAgl * Math.max(0, agl))
}

/**
 * The mask with every cell whose centre lies within `radius` of (x, z) explored.
 * Returns `mask` itself when nothing new was revealed.
 */
export function revealCircle(mask: Uint8Array, x: number, z: number, radius: number, grid: ExploreGrid = exploreGrid): Uint8Array {
  if (!(radius > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return mask
  const c0 = Math.max(0, Math.floor((x - radius - grid.minX) / grid.cell))
  const c1 = Math.min(grid.cols - 1, Math.floor((x + radius - grid.minX) / grid.cell))
  const r0 = Math.max(0, Math.floor((z - radius - grid.minZ) / grid.cell))
  const r1 = Math.min(grid.rows - 1, Math.floor((z + radius - grid.minZ) / grid.cell))
  const r2 = radius * radius
  let out: Uint8Array | null = null
  for (let row = r0; row <= r1; row += 1) {
    const dz = grid.minZ + (row + 0.5) * grid.cell - z
    for (let col = c0; col <= c1; col += 1) {
      const dx = grid.minX + (col + 0.5) * grid.cell - x
      if (dx * dx + dz * dz > r2) continue
      const index = row * grid.cols + col
      const bit = 1 << (index & 7)
      const byte = index >> 3
      if ((out ?? mask)[byte] & bit) continue
      if (!out) out = mask.slice()
      out[byte] |= bit
    }
  }
  return out ?? mask
}

/** Reveal round Ginny at (x, z), `agl` metres up (revealRadius). */
export function revealAround(mask: Uint8Array, x: number, z: number, agl: number, grid: ExploreGrid = exploreGrid): Uint8Array {
  return revealCircle(mask, x, z, revealRadius(agl), grid)
}

/** A new game's mask: the ground round the pad. */
export function startMask(grid: ExploreGrid = exploreGrid): Uint8Array {
  return revealCircle(emptyMask(grid), 0, 0, exploreTuning.startRadius, grid)
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** The mask as base64, for the save. */
export function encodeMask(mask: Uint8Array): string {
  let out = ''
  for (let i = 0; i < mask.length; i += 3) {
    const a = mask[i]
    const b = i + 1 < mask.length ? mask[i + 1] : 0
    const c = i + 2 < mask.length ? mask[i + 2] : 0
    const n = (a << 16) | (b << 8) | c
    out += alphabet[(n >> 18) & 63] + alphabet[(n >> 12) & 63]
    out += i + 1 < mask.length ? alphabet[(n >> 6) & 63] : '='
    out += i + 2 < mask.length ? alphabet[n & 63] : '='
  }
  return out
}

const lookup = new Map([...alphabet].map((char, index) => [char, index]))

/** The grid before the map grew east, 500 m narrower. */
const narrowerGrid: ExploreGrid = { ...exploreGrid, cols: exploreGrid.cols - 500 / cellMetres }

/**
 * A saved mask back from base64, moved onto the grid if it is from before the map grew.
 * Anything else that does not fit (a corrupt save) gives null, and the caller starts afresh.
 */
export function decodeMask(text: unknown, grid: ExploreGrid = exploreGrid): Uint8Array | null {
  const mask = readMask(text, grid)
  if (mask || grid !== exploreGrid) return mask
  const older = readMask(text, narrowerGrid)
  if (!older) return null
  const out = emptyMask()
  for (let row = 0; row < narrowerGrid.rows; row += 1) {
    for (let col = 0; col < narrowerGrid.cols; col += 1) {
      if (!cellExplored(older, col, row, narrowerGrid)) continue
      const index = row * grid.cols + col
      out[index >> 3] |= 1 << (index & 7)
    }
  }
  return out
}

function readMask(text: unknown, grid: ExploreGrid): Uint8Array | null {
  if (typeof text !== 'string') return null
  const bytes = maskBytes(grid)
  if (text.length !== Math.ceil(bytes / 3) * 4) return null
  const out = new Uint8Array(bytes)
  let at = 0
  for (let i = 0; i < text.length; i += 4) {
    const values = [0, 1, 2, 3].map((k) => (text[i + k] === '=' ? 0 : lookup.get(text[i + k])))
    if (values.some((value) => value === undefined)) return null
    const n = ((values[0] as number) << 18) | ((values[1] as number) << 12) | ((values[2] as number) << 6) | (values[3] as number)
    for (const shift of [16, 8, 0]) {
      if (at < bytes) out[at] = (n >> shift) & 255
      at += 1
    }
  }
  return out
}
