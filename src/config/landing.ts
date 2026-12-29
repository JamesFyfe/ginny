/**
 * The opening scene of a new game: the skycrane lowers Percy to the ground and flies off
 * (src/game/landing.ts, src/scene/Landing.tsx). Seconds from its start, metres, radians.
 * Points are in the parked rover's frame: x right, y up from the ground, z back.
 */

export const landingTuning = {
  /** Percy starts down its bridles, and is at the end of them. */
  lowerFrom: 1.4,
  lowerTo: 6.2,
  /** Percy's wheels take its weight. */
  touchdown: 10.2,
  /** The bridles are cut. Until then the stage keeps them taut. */
  cut: 11,
  /** The mast stands up, and is up. */
  mastFrom: 13.7,
  mastTo: 15.4,
  /** The picture starts to go dark. */
  end: 16.8,

  /** Steady sink rate for the last of the way down, m/s, reached at `steadyFrom` by braking this hard, m/s² (halved). */
  sink: 1.9,
  steadyFrom: 6.6,
  braking: 0.85,

  /** Bridle from the stage to Percy's deck, tucked up and paid out. */
  bridle: { short: 1.15, long: 6.4 },
  /** Percy's deck above its wheels, where the bridles hold it. */
  deck: 1.13,

  /** After the cut: height gained and distance flown are rate · seconds ^ power, the latter after a moment's straight climb. */
  climb: { rate: 2.4, power: 1.45 },
  flight: { after: 0.35, rate: 3, power: 2.2 },
  /** How far it leans into the flight, and how long it takes to. */
  lean: { angle: 0.72, seconds: 1.4 },
  /** Bearing it leaves on, clockwise from Percy's nose seen from above. */
  leaves: 0.3,

  /** Percy swings on the bridles and turns a little as it goes down, both gone by touchdown. */
  swing: { angle: 0.03, seconds: 3.4 },
  turn: 0.3,

  /** With no weight on them Percy's wheels hang this much lower. */
  hang: 0.075,
  settle: { rate: 9, damping: 4.2 },
} as const

/** Where the bridles hold Percy's deck, and where they leave the stage's underside, in the same order. */
export const bridlePoints = {
  percy: [
    { x: 0.02, y: 1.13, z: 0.62 },
    { x: -0.5, y: 1.13, z: -0.62 },
    { x: 0.5, y: 1.13, z: -0.62 },
  ],
  stage: [
    { x: 0, y: -0.09, z: 0.23 },
    { x: -0.2, y: -0.09, z: -0.115 },
    { x: 0.2, y: -0.09, z: -0.115 },
  ],
  /** The coiled cable for power and data, down the middle of the three. */
  cable: { percy: { x: 0, y: 1.13, z: -0.12 }, stage: { x: 0, y: -0.1, z: 0 } },
} as const

export type LandingShot = {
  until: number
  /** What the camera's place is measured from: the ground where Percy lands, or the stage, moving with it. */
  on: 'ground' | 'stage'
  from: readonly [number, number, number]
  to: readonly [number, number, number]
  /** Looks this share of the way up from Percy to the stage, at the start and the end. Below 0 it looks under Percy, at the ground to come. */
  look: readonly [number, number]
  /** The turn from one to the other is over in 1/pan of the shot. */
  pan: number
  fov: number
}

/** The mid-morning sun is behind Percy, to the right, so that is the side to look from. */
export const landingShots: readonly LandingShot[] = [
  // Far below, as they come down out of the sky.
  { until: 4.1, on: 'ground', from: [17, 1.6, 27], to: [15, 1.6, 24], look: [0.4, -0.3], pan: 1, fov: 27 },
  // From the stage's belly, down the bridles to Percy and the ground.
  { until: 7.3, on: 'stage', from: [0.62, -0.25, 0.42], to: [0.56, -0.3, 0.36], look: [0, 0], pan: 1, fov: 60 },
  // Beside the touchdown.
  { until: 12, on: 'ground', from: [10.5, 1.1, 4.6], to: [8.6, 1.4, 3.2], look: [0.42, 0.4], pan: 1, fov: 54 },
  // Past Percy as the stage leaves and the mast comes up.
  { until: Infinity, on: 'ground', from: [3.9, 1.5, 6.6], to: [4.3, 1.7, 7.4], look: [0.75, 0.01], pan: 1.7, fov: 46 },
]

export const landingLook = {
  /** The camera never comes closer to the ground than this. */
  groundClearance: 0.7,
  /** The first shot's camera shakes with the engines, metres at full thrust right beside them. */
  shake: 0.02,
  /** Seconds the picture takes to go dark, and to come back on Ginny. */
  fade: 0.8,
  /** Skipping works after this long, so the click that began it does not end it. */
  skipAfter: 0.5,
  plume: { length: 2.9, throat: 0.105, mouth: 0.42, colour: '#ffd9b0', core: '#dfe9ff', opacity: 0.5 },
  bridle: { radius: 0.009, colour: '#f1eee6' },
  /** Its own length, so its coils draw in as it is pulled out straight, and a red band every so many pieces. */
  cable: { radius: 0.02, colour: '#eee6df', band: '#a33a2c', bandEvery: 9, metres: 7.3, turns: 13 },
  /** The bridles once cut: how fast their ends spring up, m/s, and the air's hold on them. */
  loose: { recoil: 5.5, aside: 1.6, drag: 0.9 },
  /** Dust off the ground under the engines. */
  dust: {
    /** Metres over the ground where the exhaust starts to lift it. */
    height: 26,
    /** Puffs a second at full strength, their speed outward, m/s, and the rest of a puff (particlePool.ts). */
    rate: 95,
    speed: 11,
    speedSpread: 6,
    lift: 0.7,
    ring: 1.4,
    ringSpread: 2,
    life: 2.2,
    lifeSpread: 2,
    size: 1.1,
    grow: 3.6,
    alpha: 0.34,
    drag: 0.95,
    rise: 0.16,
    flat: 0.6,
  },
  /** The shadow map follows the pair while they are joined: half-width of its box. */
  shadowHalfSize: 6,
} as const
