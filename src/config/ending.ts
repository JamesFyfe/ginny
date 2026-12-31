/**
 * The ending (docs/story.md "The ending"): Ginny loses power in the vent, and what follows is seen
 * through Ginny's own camera, coming and going. Lengths in seconds.
 */
export const endingTuning = {
  /** In the vent, still in play: how long it sparks and stutters before the power goes for good. */
  stutter: 1.5,
  /** The film starts when Ginny hits the floor of the vent, or this long after the power went, if something caught the fall. */
  longestFall: 11,
  /** After waking on the summit: how long the screen takes to clear. */
  clearing: 4.5,
  /** Sols that have passed by then, and hours after sunrise when Ginny comes back. */
  solsAway: 3,
  hoursAfterSunrise: 1.1,
} as const

export type FilmScene = 'crash' | 'ground' | 'cave' | 'hallway' | 'bed' | 'probe' | 'apart' | 'together' | 'gone'

/**
 * What Ginny sees, in order. `open` and `shut`: how long the picture takes to come up and to go.
 * `blinks`: moments it nearly goes, as shares of the scene. The first and last are black.
 */
export const film: readonly { scene: FilmScene; seconds: number; open: number; shut: number; blinks: readonly number[] }[] = [
  { scene: 'crash', seconds: 3.4, open: 0, shut: 0, blinks: [] },
  { scene: 'ground', seconds: 12, open: 3, shut: 0.7, blinks: [0.36] },
  { scene: 'cave', seconds: 10.5, open: 1.6, shut: 1.4, blinks: [0.45] },
  { scene: 'hallway', seconds: 11, open: 1.4, shut: 1.3, blinks: [0.4, 0.72] },
  { scene: 'bed', seconds: 10, open: 1.6, shut: 1.2, blinks: [0.62] },
  { scene: 'probe', seconds: 9.5, open: 1.2, shut: 0.35, blinks: [] },
  { scene: 'apart', seconds: 15, open: 1.4, shut: 1.4, blinks: [0.5] },
  { scene: 'together', seconds: 15, open: 1.5, shut: 2.2, blinks: [0.42] },
  { scene: 'gone', seconds: 8, open: 0, shut: 0, blinks: [] },
]

/** Moments within the scenes that are seen and heard, seconds in: `steps` is how many a second. */
export const filmTiming = { lifted: 7.4, steps: 0.62, doorOpens: 7, laid: 5.8, lampsOn: 7 } as const

/** What the probes do to one of Ginny's parts, seconds into the scene, and which of the five arms does it. */
export type FilmJob = {
  part: 'solar_panel' | 'rotor_upper' | 'rotor_lower' | 'leg_01' | 'leg_02' | 'leg_03' | 'leg_04' | 'body'
  arm: number
  reach: number
  hold: number
  away: number
}

/** Off one by one, and back again glowing. */
export const filmJobs: Record<'taking' | 'giving', readonly FilmJob[]> = {
  taking: [
    { part: 'solar_panel', arm: 0, reach: 0.8, hold: 2.1, away: 4.6 },
    { part: 'rotor_upper', arm: 1, reach: 2.2, hold: 3.7, away: 6.2 },
    { part: 'rotor_lower', arm: 2, reach: 3.8, hold: 5.3, away: 7.8 },
    { part: 'leg_01', arm: 3, reach: 5.2, hold: 6.6, away: 9 },
    { part: 'leg_03', arm: 4, reach: 5.7, hold: 7.2, away: 9.6 },
    { part: 'leg_02', arm: 0, reach: 6.9, hold: 8.3, away: 10.6 },
    { part: 'leg_04', arm: 1, reach: 7.6, hold: 9, away: 11.3 },
    { part: 'body', arm: 2, reach: 10, hold: 11.4, away: 14.4 },
  ],
  giving: [
    { part: 'body', arm: 2, reach: 0.4, hold: 3, away: 4.4 },
    { part: 'leg_01', arm: 3, reach: 2.4, hold: 4.6, away: 6 },
    { part: 'leg_03', arm: 4, reach: 2.9, hold: 5.1, away: 6.5 },
    { part: 'leg_02', arm: 0, reach: 4, hold: 6.1, away: 7.4 },
    { part: 'leg_04', arm: 1, reach: 4.5, hold: 6.6, away: 7.9 },
    { part: 'rotor_lower', arm: 2, reach: 5.6, hold: 7.7, away: 9.2 },
    { part: 'rotor_upper', arm: 3, reach: 6.9, hold: 8.9, away: 10.4 },
    { part: 'solar_panel', arm: 0, reach: 8.2, hold: 10.1, away: 11.6 },
  ],
}
