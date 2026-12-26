/**
 * The canyon's beds, bottom to top. Differential erosion shapes them: hard beds
 * (sandstone, limestone) stand out as ledges and break into blocks along joints,
 * and the soft ones between (shale, mudstone) wear back and undercut them.
 * The column repeats upward. The shader's relief and the ledges cut into the
 * ground's mesh both read it, so they agree on where each bed is.
 */
import { hash2 } from './noise.ts'

export type Bed = {
  /** Metres above the foot of the column. */
  from: number
  to: number
  /** How far it stands out, 0 the deepest hollow and 1 the boldest ledge. */
  out: number
  /** Metres between its joints, or 0 where it crumbles instead of breaking into blocks. */
  joints: number
}

/** Metres after which the column repeats. */
export const strataHeight = 80
/** Metres between the deepest hollow and the boldest ledge. */
export const strataDepth = 1.15

function column(): Bed[] {
  const beds: Bed[] = []
  let at = 0
  let n = 0
  const random = () => hash2(n++, 17, 4021)
  const between = (a: number, b: number) => a + (b - a) * random()
  const lay = (thickness: number, out: number, joints: number) => {
    beds.push({ from: at, to: at + thickness, out, joints })
    at += thickness
  }
  const packages = [
    // Massive cliff-former: a few thick beds with thin partings.
    () => {
      for (let i = 0; i < 2; i += 1) {
        lay(between(2.2, 4.2), between(0.82, 1), between(4, 8))
        lay(between(0.22, 0.45), between(0.2, 0.45), 0)
      }
    },
    // Ledges: hard and soft beds in turn.
    () => {
      for (let i = 0; i < 4; i += 1) {
        lay(between(0.45, 1.3), between(0.62, 1), between(1.4, 3.6))
        lay(between(0.35, 1), between(0.04, 0.3), 0)
      }
    },
    // Thin plates, as in Gale crater.
    () => {
      for (let i = 0; i < 12; i += 1) lay(between(0.16, 0.42), i % 2 ? between(0.08, 0.4) : between(0.5, 0.92), i % 2 ? 0 : between(1, 2.6))
    },
    // Soft slope-former with a few harder partings.
    () => {
      for (let i = 0; i < 2; i += 1) {
        lay(between(0.9, 2), between(0.02, 0.22), 0)
        lay(between(0.2, 0.4), between(0.35, 0.6), between(1.2, 2.4))
      }
    },
  ]
  for (let turn = 0; at < strataHeight - 6; turn += 1) {
    packages[[0, 1, 3, 2, 1, 2, 0, 3, 1][turn % 9]]()
  }
  // Fit the last package to the height, so the top meets the foot of the next column.
  const scale = strataHeight / at
  for (const bed of beds) {
    bed.from *= scale
    bed.to *= scale
  }
  return beds
}

export const strata: readonly Bed[] = column()
