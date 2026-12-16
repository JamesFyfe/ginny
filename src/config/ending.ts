/**
 * The ending's timeline (docs/story.md "The ending"), seconds per phase, in
 * order. The end card holds until the player leaves it.
 */

export const endingPhases = [
  /** Down the summit vent after the tone; the sky above shrinks to a coin. */
  { id: 'descent', seconds: 18 },
  /** The battery runs out: readout to zero, the screen dims, "Signal lost". */
  { id: 'power', seconds: 10 },
  /** A short fall, a jolt, black. */
  { id: 'fall', seconds: 5 },
  /** Nothing for a while. */
  { id: 'dark', seconds: 5 },
  /** A soft light comes close and the view lifts, as if carried. */
  { id: 'pickup', seconds: 11 },
  /** The cavern and its city, the camera pulling back. */
  { id: 'city', seconds: 24 },
  /** The end card: holds until the player leaves. */
  { id: 'card', seconds: Infinity },
] as const

export const endingTuning = {
  /** The skip key (Space, Enter) works after this many seconds. */
  skipAfter: 4,
  /** Fall phase: fraction through it when Ginny hits the bottom. */
  impactAt: 0.7,
  /** Battery percent shown as the descent starts. */
  startBattery: 31,
  /** Shaft depth, m, by the end of the power phase; the fall adds a little. */
  shaftDepth: 260,
  fallDepth: 28,
  shaftRadius: 7,
  /** City layout. */
  city: { towers: 900, radius: 520, seed: 7 },
} as const
