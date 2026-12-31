import { mapLayout } from './map.ts'

/** Metres of tunnel under the summit crater, and where the last flight goes wrong in it (src/game/vent.ts). */
export const ventTuning = {
  /**
   * The middle of the tunnel: metres east and south of the vent's mouth, metres down from the
   * crater floor, and how wide it is there from the middle to the wall. Straight down first,
   * then the bends, then the straight drop Ginny falls down.
   */
  path: [
    { east: 0, south: 0, down: 0, radius: 15 },
    { east: 0, south: 0, down: 26, radius: 13.5 },
    { east: 3, south: 1, down: 50, radius: 12 },
    { east: 15, south: 5, down: 75, radius: 11 },
    { east: 39, south: 9, down: 97, radius: 10 },
    { east: 63, south: 1, down: 118, radius: 9.5 },
    { east: 72, south: -22, down: 141, radius: 10.5 },
    { east: 57, south: -44, down: 163, radius: 9.5 },
    { east: 34, south: -48, down: 184, radius: 9 },
    { east: 24, south: -43, down: 208, radius: 10 },
    { east: 23, south: -42, down: 236, radius: 11 },
    { east: 23, south: -42, down: mapLayout.volcano.ventDepth, radius: 11.5 },
  ],
  /** How far the wall wanders in and out, as a share of its radius, and the height of the old lava's ledges, m. */
  rough: 0.17,
  ledge: 0.42,
  /** The hole in the drawn ground is this much wider than the tunnel's mouth. The spatter round the lip covers it, m. */
  clip: 1.4,
  /** Spatter piled round the lip: how far out it reaches, and how high it stands, m. */
  lip: { reach: 8, height: 1.3 },
  /** Below this many metres under the crater floor, Ginny is in the tunnel and the ground is its floor. */
  insideBelow: 9,
  /** Ginny loses power this many metres before the end of the tunnel, measured along it. */
  failBeforeEnd: 74,
  /** The chase camera keeps this far off the wall, m. */
  cameraClear: 1.1,
} as const
