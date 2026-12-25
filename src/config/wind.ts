import { timeTuning } from './time.ts'

/** Wind is a function of the game clock; its periods are given in real seconds and stretched by this. */
const realSecond = timeTuning.clockRate

/**
 * A light Jezero breeze. It comes mostly from the north, wanders slowly through
 * the sol, and gusts every few seconds. It only pushes Ginny in the air.
 */
export const windTuning = {
  /** Typical wind speed, m/s. Mars afternoons run 2–6 m/s. */
  meanSpeed: 3,
  /** How far the steady speed swings either side of the mean over minutes, m/s. */
  swing: 1.2,
  /** Extra speed at the top of a gust, m/s. */
  gustSpeed: 2.4,
  /** Typical length of a gust: 7 real seconds. */
  gustSeconds: 7 * realSecond,
  /** Over which the steady speed changes: 4 real minutes. */
  swingSeconds: 240 * realSecond,
  /** Where the wind prevailingly comes from, degrees clockwise from north. */
  fromDeg: 350,
  /** How far the direction wanders either side of that, degrees. */
  wanderDeg: 45,
  /** Over which the direction wanders: 25 real minutes, about a day. */
  wanderSeconds: 1500 * realSecond,
  /**
   * Horizontal push on the craft per m/s of wind, m/s² per m/s. Mars air is thin,
   * so 4 m/s of wind gives about 0.05 m/s²: a slow drift you correct with a little stick.
   */
  push: 0.014,
  /** Fraction of the wind felt right at the surface. It grows to full strength by boundaryHeight. */
  surfaceFraction: 0.45,
  /** Metres above ground where the wind reaches full strength. */
  boundaryHeight: 14,
  seed: 71,
} as const

export type WindConfig = typeof windTuning

/**
 * Big gusts (src/game/gusts.ts): they come in gusty spells, one every minute or so for 5 to
 * 10 minutes, with 20 to 30 minutes of quiet between spells. Round a dust storm they come
 * closer and closer together, and trail off after it. Each shoves Ginny and lifts dust.
 * Seconds are real seconds.
 */
export const gustTuning = {
  /** How long a gusty spell lasts. */
  spellSeconds: { min: 5 * 60, max: 10 * 60 },
  /**
   * The middle of the first spell, from the start of the game, and of each one after it, up to
   * `spellJitter` either way. With the lengths above that leaves 20 to 30 quiet minutes between.
   */
  firstSpell: 15 * 60,
  spellEvery: 32.5 * 60,
  spellJitter: 75,
  /** From the start of a spell (and the word that it is coming) to its first gust, and between gusts; `jitter` either way on both. */
  spellLead: 25,
  everySeconds: 60,
  jitterSeconds: 18,
  /** No word of a spell with less than this left of it, as on waking near its end. */
  tellSeconds: 90,
  /** How long each gust lasts, and the share of that it takes to rise. */
  seconds: { min: 5, max: 16 },
  rise: 0.3,
  /** How strong they are: 1 is a full gust. */
  strength: { min: 0.75, max: 1 },
  /** At full strength: the wind it adds, m/s, its push on Ginny in the air, m/s² (full stick gives about 1.5), and its lift. */
  speed: 11,
  push: 1.15,
  lift: 0.3,
  /**
   * Round a storm: the last gust this long before the front, the first this long before the air
   * is clear. They are `gap` apart there, and each gap is `grow` times longer further off.
   */
  squall: { last: 8, first: 6, gap: 16, grow: 1.3, jitter: 0.12 },
  /** Their strength far off, as the front arrives, and as they stop, `squallAfter` seconds after the storm. */
  squallStrength: { far: 0.55, near: 1.25, gone: 0.4 },
  squallAfter: 80,
  /**
   * Round the dust devil (src/game/dustDevil.ts): short, shifty gusts one after another, from
   * just after it forms until `after` seconds past its end. Every other one is felt anywhere, at
   * least at the share `far`; the rest only near it, so they come twice as often there.
   */
  devil: {
    /** To the first gust: longer than a gust lasts, so one already blowing dies down first. */
    lead: 19,
    every: 13,
    jitter: 2.2,
    seconds: { min: 4.5, max: 8.5 },
    strength: { min: 0.6, max: 1 },
    /** How far either way of the breeze each one may blow from, degrees. */
    veerDeg: 45,
    /** Metres from the devil: full within the first, only the far share past the second. */
    near: { full: 130, gone: 480 },
    far: 0.6,
    after: 60,
    /** Share of their strength left by then. */
    gone: 0.35,
  },
  /** At full strength, against a storm's 1: sand swept over the ground, and dust in the air. */
  ground: 0.3,
  air: 0.95,
  /** Puffs of dust a second, and how high off the ground they start, m. */
  wisps: 46,
  wispsUp: 9,
  seed: 613,
} as const
