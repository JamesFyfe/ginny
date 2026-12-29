import { roverPlacement } from './tuning.ts'

/**
 * The opening scene of a new game: the skycrane lowers Percy to the ground and flies off,
 * then Percy sets Ginny down and backs away to where the game starts (src/game/landing.ts, src/scene/Landing.tsx). Seconds from its start, metres, radians.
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
  mastFrom: 13.6,
  mastTo: 15.1,
  /** The view cuts to Ginny under Percy (deployTuning). */
  deploy: 15.7,
  /** The game takes over. */
  end: 23.5,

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
  cable: { percy: { x: 0, y: 1.13, z: -0.3 }, stage: { x: 0, y: -0.1, z: 0 } },
} as const

/** Ginny under Percy's belly: carried on her side, swung upright on an arm, dropped, and left clear. Points are in Percy's frame. */
export const deployTuning = {
  /** The arm turns her upright, and has. Her legs unfold on the way. */
  swingFrom: 16,
  swingTo: 17.6,
  legsFrom: 16.55,
  legsTo: 17.75,
  /** She is let go, and the arm goes back up. */
  drop: 18.3,
  armFrom: 18.6,
  armTo: 19.8,
  /** Its fingers open this long after they let her go. Its wrist folds in on the way up. */
  fingersOpen: 0.22,
  wristFrom: 18.95,
  wristTo: 20.1,
  /** Percy backs away to its parked spot. */
  driveFrom: 18.9,
  driveTo: 23.1,
  /** The camera leaves the shot below for the game's own place behind Ginny. */
  cameraFrom: 18.7,
  cameraTo: 23.2,
  /** Her blades turn from lying along Percy to their resting place. */
  bladesFrom: 20.1,
  bladesTo: 22,

  /** Where the arm hinges on the belly, right of where she is set down and above the ground. */
  hinge: { x: 0.23, y: 0.64 },
  /** How far back along Percy she is set down. */
  back: -0.25,
  /** Her feet are this far off the ground when she is let go. */
  gap: 0.065,
  gravity: 3.71,
  /** Percy lands this far ahead of its parked spot, over the place Ginny starts from. */
  ahead: Math.hypot(roverPlacement.x, roverPlacement.z) - 0.25,
  /** How far her legs fold up, radians. */
  fold: 1.85,
  /** Her legs give as they take her weight, m/s. */
  knock: 0.35,
  /** Percy's head finds her once it is within this of its parked spot, metres. */
  watchWithin: 2.6,
  /** The arm, reaching down from the hinge and in to her side (src/scene/deployArm.ts). Metres, from the hinge. */
  arm: {
    down: 0.38,
    across: 0.14,
    /** The wrist turns this far in from the middle of the arm, so it can fold flat along it. */
    wristOut: 0.036,
    /** Half the arm's width at each end. */
    width: { hinge: 0.024, wrist: 0.017 },
    /** The belly above the hinge. */
    belly: 0.034,
    /** Where along the arm its cradle holds it, inside the belly's edge. */
    cradle: 0.29,
    fingers: { length: 0.036, open: 0.75 },
    /** The gas strut: its foot, left of the hinge, and its pin, down the arm. */
    strut: { from: 0.16, pin: 0.13, z: -0.037, sleeve: 0.165, rod: 0.17 },
    paint: { metal: '#cfcac0', bright: '#efece6', dark: '#3a3836', cable: '#1d1c1c', tape: '#c4772a', latch: '#b5382a' },
  },
  puffs: { count: 34, speed: 0.6, life: 1.3, size: 0.09, grow: 1.1, alpha: 0.07 },
  /** The camera's place and what it looks at, from where Ginny stands, in Percy's directions. */
  shot: { from: [0.75, 0.36, -2.75], to: [0.4, 0.34, -2.45], look: [0.06, 0.34, 0], fov: 32 },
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
  // From the stage's belly, down the bridles to Percy and the ground. From here none hides another, and the cable runs between them.
  { until: 7.3, on: 'stage', from: [0.77, -0.08, 0.17], to: [0.72, -0.13, 0.12], look: [0, 0], pan: 1, fov: 60 },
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
  /** Skipped: seconds the picture takes to go dark, and to come back on Ginny. */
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

/** The video of the scene up to `landingTuning.deploy`, which a new game plays while it loads (scripts/record-landing.mjs). */
export const landingVideo = {
  width: 1920,
  height: 1080,
  fps: 30,
  /**
   * How hard each frame is squeezed, 0 (not at all) .. 51. Rather than a bit rate, which left the first shot
   * in blocks: it is nearly all sky, whose soft shades show squeezing most and cost least to keep.
   */
  quantizer: { firstShot: 14, rest: 20 },
  /** A grain too faint to see, or the sky's shades part in steps. Most it lightens or darkens by, of 255. */
  grain: 1.5,
  /** After the cut's place in it, the last view stands still. Not ready yet, it goes round from `holdTo` to `holdFrom`, whose join takes `join` seconds. */
  holdFrom: 16.3,
  holdTo: 21.3,
  join: 0.5,
  /** The scene behind it is drawn again this long before the cut, seconds. */
  drawBefore: 1,
} as const
