/**
 * The three microphones round the blocked end of the lava tube (mission three-ears): once all
 * stand, each gives a bearing to the tone, and the lines cross on the volcano. For the map.
 */
import { sites } from '../config/sites.ts'
import type { PlacedCargo } from './winch.ts'

export type BearingLine = { from: { x: number; z: number }; to: { x: number; z: number } }

/** How far past the crossing the lines are drawn, as a share of their length. */
const past = 0.08
const earsNeeded = 3

/** A line from each microphone through the tone's source, or null until all of them stand. */
export function toneBearings(placed: readonly PlacedCargo[] | undefined): BearingLine[] | null {
  const ears = (placed ?? []).filter((item) => item.kind === 'ear')
  if (ears.length < earsNeeded) return null
  const source = sites['summit-vent']
  return ears.map(({ x, z }) => ({
    from: { x, z },
    to: { x: source.x + (source.x - x) * past, z: source.z + (source.z - z) * past },
  }))
}
