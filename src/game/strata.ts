/**
 * The beds of the layered cliffs, bottom to top. Several kinds of rock take turns, each with
 * its own thickness, colour and way of breaking, so no stretch of wall looks like the next:
 * massive cross-bedded sandstone, ledges, thin plates, smooth mudstone, pale sulfate and
 * rubbly conglomerate. Differential erosion shapes them: hard beds stand out and break into
 * blocks along joints, soft ones wear back.
 * The column repeats upward. The shader's relief and colours and the ledges cut into the
 * ground's mesh all read it, so they agree on where each bed is.
 */
import { hash2 } from './noise.ts'

/** How a bed's face looks: plain, laid down as sloping dune faces, or full of cobbles. */
export type Grain = 'plain' | 'dunes' | 'cobbles'

export type Bed = {
  /** Metres above the foot of the column. */
  from: number
  to: number
  /** How far it stands out, 0 the deepest hollow and 1 the boldest ledge. */
  out: number
  /** Metres between its joints, or 0 where it crumbles instead of breaking into blocks. */
  joints: number
  grain: Grain
  /** Multiplies the colour of the cliff, linear. */
  tint: readonly [number, number, number]
}

/** Metres after which the column repeats. */
export const strataHeight = 80
/** Metres between the deepest hollow and the boldest ledge. */
export const strataDepth = 1.15

/** The beds rise and fall gently across the country: metres, and turns per metre east and south. */
export const strataWaves = [
  { height: 0.8, east: 0.033, south: 0.021 },
  { height: 2.6, east: 0.0083, south: -0.0117 },
] as const

/** Metres the beds lie below their usual level at a place. */
export function strataWave(x: number, z: number): number {
  let sum = 0
  for (const wave of strataWaves) sum += wave.height * Math.sin(x * wave.east + z * wave.south)
  return sum
}

const tints = {
  sandstone: [1.36, 1.33, 1.24],
  ledges: [1.04, 1, 0.96],
  plates: [1.02, 1.12, 1.2],
  mudstone: [1.16, 0.86, 0.72],
  sulfate: [2.1, 2.2, 2.25],
  conglomerate: [0.86, 0.92, 1],
} as const

function column(): Bed[] {
  const beds: Bed[] = []
  let at = 0
  let n = 0
  const random = () => hash2(n++, 17, 4021)
  const between = (a: number, b: number) => a + (b - a) * random()
  const lay = (thickness: number, out: number, joints: number, tint: Bed['tint'], grain: Grain = 'plain') => {
    beds.push({ from: at, to: at + thickness, out, joints, tint, grain })
    at += thickness
  }
  const rocks = {
    // One thick cliff-former, laid down as dunes. Hardly a line across it.
    sandstone: (thickness: number) => {
      lay(thickness, between(0.78, 0.9), between(8, 14), tints.sandstone, 'dunes')
    },
    // Hard beds of any thickness, mostly thin, with narrow partings. One in four is a real hollow.
    ledges: (count: number) => {
      for (let i = 0; i < count; i += 1) {
        lay(0.35 + 2.3 * random() ** 2.4, between(0.66, 1), between(1.6, 5), tints.ledges)
        const deep = random() < 0.25
        lay(deep ? between(0.35, 0.7) : between(0.08, 0.24), deep ? between(0.08, 0.2) : between(0.4, 0.55), 0, tints.ledges)
      }
    },
    // Thin plates, as in Gale crater: fine lines, all standing about as far out.
    plates: (count: number) => {
      for (let i = 0; i < count; i += 1) {
        lay(between(0.12, 0.5), i % 2 ? between(0.5, 0.6) : between(0.66, 0.84), i % 2 ? 0 : between(1, 3), tints.plates)
      }
    },
    // Soft and smooth, with a harder bed or none.
    mudstone: (thickness: number) => {
      const split = between(0.3, 0.75)
      lay(thickness * split, between(0.4, 0.48), 0, tints.mudstone)
      lay(between(0.16, 0.3), between(0.58, 0.7), between(1.2, 3), tints.mudstone)
      lay(thickness * (1 - split), between(0.36, 0.46), 0, tints.mudstone)
    },
    sulfate: (thickness: number) => {
      lay(thickness, between(0.56, 0.68), between(3, 6), tints.sulfate)
    },
    conglomerate: (thickness: number) => {
      lay(thickness, between(0.62, 0.74), 0, tints.conglomerate, 'cobbles')
    },
  }
  rocks.mudstone(4.2)
  rocks.ledges(3)
  rocks.sandstone(7.5)
  rocks.plates(9)
  rocks.sulfate(1.1)
  rocks.ledges(4)
  rocks.sandstone(4.4)
  rocks.sulfate(0.5)
  rocks.mudstone(2.6)
  rocks.conglomerate(2.4)
  rocks.plates(14)
  rocks.mudstone(6)
  rocks.sulfate(1.7)
  rocks.ledges(2)
  rocks.sandstone(9)
  rocks.conglomerate(1.2)
  rocks.ledges(5)
  rocks.plates(6)
  rocks.sulfate(0.7)
  // Fit the last package to the height, so the top meets the foot of the next column.
  const scale = strataHeight / at
  for (const bed of beds) {
    bed.from *= scale
    bed.to *= scale
  }
  return beds
}

export const strata: readonly Bed[] = column()

/** Steps of strataTints in the column. */
export const strataTintSteps = 160

/** The colour at each half metre of the column, averaged over it: scene/strataRelief.ts tints the cliffs with these. */
export function strataTints(): [number, number, number][] {
  const step = strataHeight / strataTintSteps
  return Array.from({ length: strataTintSteps }, (_, k) => {
    const sum: [number, number, number] = [0, 0, 0]
    for (const bed of strata) {
      const share = Math.max(0, Math.min(bed.to, (k + 1) * step) - Math.max(bed.from, k * step)) / step
      for (let c = 0; c < 3; c += 1) sum[c] += share * bed.tint[c]
    }
    return sum
  })
}
