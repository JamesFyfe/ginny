import type { SiteId } from './sites.ts'

/**
 * Dust cleared by hovering low ("clear" steps, src/game/rotorWash.ts). Heights are Ginny's
 * feet above the ground, m. The wash dirties her own panel as well, below dustTuning.height.
 */
export const washTuning = {
  /** The height band for a step that sets none of its own. */
  minAgl: 1.5,
  maxAgl: 4.5,
  /** Share of the full pace at the top of the band; full pace at the bottom, and even between. */
  topRate: 0.4,
} as const

/** Sand or dust lying over a site until a mission's clear step has blown it away (src/scene/SiteDust.tsx). */
export type SiteDustDef = {
  mission: string
  /** The clear step's place in the mission's shots. */
  step: number
  site: SiteId
  /** How far it reaches from the middle, m. Its edge wanders either side of this. */
  radius: number
  /** How deep it lies, m: over the middle, or against whatever stands inside `inner`. */
  depth: number
  /** Radius of what it is banked against, m. Left out, it lies flat, thinning toward its edge. */
  inner?: number
  /** Metres from the middle where the ground's own colour is taken for the sand: clear of a dark stain, or in its fading edge so the sand does not shine out of it. */
  colorFrom: number
}

export const siteDust: readonly SiteDustDef[] = [
  { mission: 'the-black-boulder', step: 0, site: 'float-rock', radius: 3.1, depth: 0.6, inner: 1.1, colorFrom: 7 },
  { mission: 'the-oldest-mud', step: 0, site: 'quarry-floor', radius: 8.5, depth: 0.07, colorFrom: 10 },
]

/** How the lying dust and the clearing look. */
export const siteDustLook = {
  /** Over the ground's own colour, red, green and blue: loose sand is a little lighter than the gravel round it, not redder. */
  tint: [0.84, 0.92, 0.98],
  /** The north wind draws a tail of sand out behind what it is banked against: this much farther, as a share of the radius. */
  tail: 0.45,
  /** Turns and rings of the mesh. */
  spokes: 44,
  rings: 12,
  /** Not drawn from farther than this, m: it is a few pixels. */
  seenWithin: 500,
  /** Seconds the drawn dust takes to catch up with the rules, so it never jumps. */
  settleSeconds: 0.5,
  /** The least the drawn wash shows while it clears, 0..1, at the top of the band and at the bottom. */
  wash: { least: 0.45, most: 0.95 },
  /** Puffs a second multiply by up to this while it clears. */
  puffs: 1.7,
} as const

/** Dust on Percy's mast head until the Dusty cameras rescue has blown it off (src/scene/dustyMast.ts). */
export const dustyMastTuning = {
  mission: 'dusty-cameras',
  step: 0,
  /** The coat over paint and metal, and over the lenses. sRGB. */
  color: '#a8714a',
  /** How much of the paint's own colour a full coat hides, and how solid it makes the glass. */
  hides: 0.85,
  glass: 0.9,
  /** Puffs a second off the head while it is blown clean, how far round it they start, m, and how fast they leave, m/s. */
  puffs: 26,
  spread: 0.28,
  speed: 2.2,
} as const
