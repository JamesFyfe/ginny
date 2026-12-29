import { timeTuning } from './time.ts'

/**
 * Dust storms (src/game/storm.ts): rare, one to three in a playthrough. A bank of dust
 * shows on the horizon with word of higher winds and rolls in over two minutes of rising
 * gusts, blows for a minute and a half, then moves off downwind in plain sight.
 * Seconds here are real seconds unless they say otherwise.
 */
export const stormTuning = {
  /** No storm until Percy has reached this stop: the pad (0) and the flats (1) stay clear. */
  minStop: 2,
  /** Most storms in one playthrough. */
  maxCount: 3,
  /** Waking play from reaching minStop to the first storm. Sleep does not count. */
  firstWait: { min: 25 * 60, max: 45 * 60 },
  /** Waking play from the end of one storm to the next. */
  gap: { min: 100 * 60, max: 130 * 60 },
  /** Local hours a storm may come up in, so it is seen coming in daylight and is over before dusk. */
  startHours: { from: 7.5, to: 15 },

  /** From when it can be seen, with word of higher winds, until the front reaches Ginny. */
  leadSeconds: 120,
  /** Ginny counts as in it this long before the foot of its front reaches her: its dust is all round by then. */
  arriveSeconds: 7,
  /** The storm warning proper (the card, the klaxon) goes up this long before she is in it. */
  warnSeconds: 60,
  /** How long it blows once it has hit, the clearing included. */
  blowSeconds: 90,
  /** Percy stops driving this long before it is in the storm, and goes on once the air is clear. */
  percyStops: 60,
  /** How long it stays in sight after that, moving off downwind. The air is clear and Ginny can fly. */
  leaveSeconds: 100,
  /** The wind builds from this long before the front arrives to this long after, and dies down over the last clearSeconds. */
  buildSeconds: { before: 12, after: 16 },
  clearSeconds: 26,
  /** The dust in the air thickens earlier than the wind builds, and hangs about for a while after the wind has died. */
  hazeSeconds: { before: 42, after: 16, linger: 34 },

  /**
   * Wind speed at full strength, m/s, and how far its gusts swing it either way. Faster than it
   * can carry Ginny (about 23 m/s, a little more with full stick downwind), so it always overtakes her.
   */
  speed: 36,
  gustSpeed: 7,
  /**
   * Push on Ginny in the air at full strength, m/s², before gusts. Full stick with no
   * power leans her into about 1.5 and full power into about 2.8, so she cannot hold against it.
   */
  push: 4,
  /** Gusts swing the push by this share, and lift or drop her by this much, m/s². */
  gustShare: 0.45,
  lift: 0.9,
  /** Gusts swing the wind's direction this far either way, degrees. */
  swingDeg: 35,
  /** Typical length of a gust. */
  gustSeconds: 1.8,
  /** How hard it throws her about: the most it adds to the stick, 0..1, and how quickly that changes. */
  buffet: 0.8,
  buffetSeconds: 0.7,
  /** Share of the storm felt right at the ground; all of it from windTuning.boundaryHeight up. */
  surfaceFraction: 0.25,
  /** The Gust damper still helps, but never cut a storm below this share. */
  leastWindScale: 0.8,

  /** Share of the sunlight a storm at full strength takes from the panel. */
  sunLoss: 0.9,
  /** Dust a storm at full strength lays on an open panel, per second: about 0.35 over a whole storm. */
  panelDustPerSecond: 0.0056,

  /**
   * The dust seen on Ginny and Percy: thick this long after the front, all there for `hold` after the air
   * clears, then worn off by the breeze over `wear`. Only for the eye: the panel's own dust stays until cleaned.
   */
  coat: { full: 40, hold: 120, wear: 480 },

  /** Behind shelter: the share of the wind and of the panel dust that full shelter keeps off. */
  shelterWind: 0.75,
  shelterDust: 0.85,
  /** Upwind distances looked at for ground that rises above Ginny, m. */
  shelterReach: [2, 4, 7, 11, 17, 26, 40, 60],
  /** Rise over distance that starts to shelter her, and that shelters her fully. */
  shelterSlope: { from: 0.05, full: 0.28 },
  /** Boulders count this many of their heights downwind. */
  rockLee: 5,
  /** From this share the HUD calls her sheltered. */
  shelteredFrom: 0.5,

  seed: 409,
} as const

/** Metres a second the bank of dust itself comes on at, slower than the wind inside it. */
export const stormFrontSpeed = 22

/** Game seconds from when it is sighted until the air is clear. */
export const stormGameSeconds = (stormTuning.leadSeconds + stormTuning.blowSeconds) * timeTuning.clockRate

/** How a storm looks (src/scene/stormCloud.ts, src/scene/blownDust.ts, src/scene/stormSky.ts). Colours are sRGB. */
export const stormLook = {
  /** The bank of dust: its height, m, and how far it leans back from its foot to its top. */
  height: 640,
  lean: 460,
  /** Thin dust along the ground that runs ahead of it and trails behind, m. */
  skirt: 750,
  /** Metres of its thickest dust that hide what is behind. */
  clearPath: 60,
  /** How fast its billows roll upward and forward, m/s. */
  roll: 9,
  churn: 13,
  /** Steps through it for each direction in the sky. */
  steps: 40,
  /** Share of each new frame in the running average that smooths it. */
  blend: 0.14,
  /** Lit crests, body and creases of the billows. */
  crest: '#bd8558',
  body: '#84532f',
  crease: '#452818',
  /** Inside it: the air near the ground and overhead. The dust hides the sun, with no glow where it is. */
  horizon: '#5f3d26',
  zenith: '#3f2818',
  /** Share of the direct sun and of the sky's light left. */
  sun: 0.02,
  skyLight: 1,
  /** A floor of light from the dust all round. */
  ambient: '#a06f4b',
  ambientIntensity: 1.7,
  /** Brightness left on the dust near the camera, on its puffs, and on the cloud from inside. */
  dustLight: 0.5,
  puffLight: 0.28,
  cloudLight: 0.4,
  /** Haze inside it, m, and how far through it things are mostly lost. Thick and thin patches blow through it. */
  fogNear: 1,
  fogFar: 74,
  hazePath: 13,
  /** Ragged clouds of dust streaming past the camera: how many, and the box they fill, m. */
  clouds: 150,
  cloudBox: { across: 76, up: 26 },
  /** Grains of sand in the box round the camera, the box's size, m, and how long each smears, s. */
  grit: 7000,
  gritBox: 20,
  gritSmear: 0.004,
  /** How high a gust, with no storm, lifts the clouds and the sand, m. */
  gustUp: { clouds: 14, sand: 6 },
  /** Its clouds are thin and the sun is on them. */
  gustDust: '#e2b58a',
  /** The veil a full gust hangs in the air: how far through it things fade, m, and the most it hides. */
  gustPath: 70,
  gustVeil: 0.5,
  /** Moving dust shows on the ground only near the camera: it thins out between these distances, m. */
  groundReach: { from: 25, to: 80 },
  /** The dust always overtakes Ginny by at least this much, m/s, however fast she is carried. */
  overtake: 15,
  /** Puffs of dust along the ground, a second. */
  wisps: 34,
  /**
   * The coat of dust on Ginny and Percy: its colour, how much it hides of what faces down and up, and of the solar
   * cells, how much thinner its thin patches are, and the metres its patches repeat over: finer on Ginny's thin parts.
   */
  coat: { color: '#a67852', under: 0.3, top: 0.92, cells: 0.6, uneven: 0.55, ginny: 0.42, percy: 1.1 },
  /** Panel dust from which the cells show the whole coat: behind shelter, or once cleaned, they show less. */
  coatPanel: 0.25,
} as const
