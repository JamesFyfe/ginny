/**
 * Dust storms: rare weather that comes up while the player is awake, by day, once Percy
 * is past the first areas. A storm is its start on the campaign clock, so everything
 * about it is a pure function of that clock: a reload or a sleep lands on the same
 * moment of the same storm, and a crash rewinds it with the rest of the campaign.
 */
import { stormFrontSpeed, stormGameSeconds, stormLook, stormTuning } from '../config/storm.ts'
import { timeTuning } from '../config/time.ts'
import { windTuning } from '../config/wind.ts'
import type { FlightConfig } from './flight.ts'
import type { DevilAir } from './dustDevil.ts'
import { gustAt, gustWind, type Gust } from './gusts.ts'
import { hash2 } from './noise.ts'
import { clockAt } from './time.ts'
import { clamp } from './vec.ts'
import { noise1, windAt, type Wind } from './wind.ts'

type Tuning = typeof stormTuning

/** What the campaign remembers about storms. */
export type StormState = {
  /** Storms so far, the one under way included. */
  count: number
  /**
   * Real seconds of waking play until the next one may come up. Null until Percy reaches the first
   * stop with storms, and while one is coming or overhead; set as soon as it has blown over.
   */
  wait: number | null
  /** Campaign seconds when the one in sight was sighted, or null. */
  at: number | null
  /** Where the one under way blows from, degrees clockwise from north. */
  fromDeg: number
  /** One has blown over Percy and dusted its cameras, and the rescue has yet to open (campaign.ts dustCameras). */
  dusted?: boolean
  /** The latest storm, for the dust it leaves on Ginny and Percy: when it was sighted, and what was still on them then. */
  coat?: { at: number; from: number }
}

/** The storm right now. */
export type Storm = {
  /** 'approaching' until Ginny is in it (arriveSeconds before the front), 'leaving' once the air is clear and it is moving off. */
  phase: 'approaching' | 'overhead' | 'leaving'
  /** Real seconds since it was sighted. */
  age: number
  /** Real seconds until she is in it, and until the air is clear (0 once it has, and is). */
  hitsIn: number
  left: number
  /** Game seconds until the air is clear. */
  gameSecondsLeft: number
  /** 0 clear air .. 1 the full wind round Ginny. */
  strength: number
  /** Dust in the air round her, 0..1: thickens before the wind comes and hangs about after it. */
  haze: number
  /** Metres upwind from Ginny to the foot of its front and to its back. Negative once past her. */
  front: number
  back: number
  fromDeg: number
}

export function initialStorms(): StormState {
  return { count: 0, wait: null, at: null, fromDeg: 0 }
}

function smooth(from: number, to: number, x: number): number {
  const t = clamp((x - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

export function stormAt(state: StormState | undefined, absSeconds: number, tuning: Tuning = stormTuning): Storm | null {
  if (state?.at == null) return null
  const gone = absSeconds - state.at
  const age = gone / timeTuning.clockRate
  const { leadSeconds: lead, blowSeconds, buildSeconds: build, clearSeconds, hazeSeconds: haze } = tuning
  const end = lead + blowSeconds
  const arrives = lead - tuning.arriveSeconds
  if (gone < 0 || age >= end + tuning.leaveSeconds) return null
  return {
    phase: age < arrives ? 'approaching' : gone < stormGameSeconds ? 'overhead' : 'leaving',
    age,
    hitsIn: Math.max(0, arrives - age),
    left: Math.max(0, end - age),
    gameSecondsLeft: Math.max(0, stormGameSeconds - gone),
    strength: smooth(lead - build.before, lead + build.after, age) * (1 - smooth(end - clearSeconds, end, age)),
    haze: smooth(lead - haze.before, lead + haze.after, age) * (1 - smooth(end - clearSeconds, end + haze.linger, age)),
    front: stormFrontSpeed * (lead - age),
    back: stormFrontSpeed * (end - clearSeconds / 2 - age),
    fromDeg: state.fromDeg,
  }
}

/** Real seconds to wait, from `span`, different for each campaign moment it is drawn at. */
function drawWait(span: { min: number; max: number }, absSeconds: number, count: number, seed: number): number {
  return span.min + (span.max - span.min) * hash2(Math.floor(absSeconds), count, seed)
}

/** A storm sighted now: it comes from where the breeze blows. */
export function beginStorm(state: StormState | undefined, absSeconds: number): StormState {
  return { count: (state?.count ?? 0) + 1, wait: null, at: absSeconds, fromDeg: windAt(absSeconds).fromDeg, coat: { at: absSeconds, from: stormCoat(state, absSeconds) } }
}

/**
 * The dust a storm leaves on Ginny and Percy, for the eye only, 0..1: it gathers while the storm
 * blows, stays a while after, then wears off. A function of the clock, like the storm.
 */
export function stormCoat(state: StormState | undefined, absSeconds: number, tuning: Tuning = stormTuning): number {
  const at = state?.coat?.at ?? state?.at
  if (at == null || absSeconds < at) return 0
  const age = (absSeconds - at) / timeTuning.clockRate
  const { leadSeconds: lead, blowSeconds, arriveSeconds, coat } = tuning
  const gathered = smooth(lead - arriveSeconds, lead + coat.full, age)
  const worn = clamp((age - lead - blowSeconds - coat.hold) / coat.wear, 0, 1)
  return Math.max(gathered, (state?.coat?.from ?? 0) * (1 - clamp(age / coat.wear, 0, 1))) * (1 - worn)
}

/** The storm while it matters to Ginny: from its warning until the air is clear. Null while it is only something in the distance. */
export function pressing(storm: Storm | null, tuning: Tuning = stormTuning): Storm | null {
  return storm && storm.phase !== 'leaving' && storm.hitsIn <= tuning.warnSeconds ? storm : null
}

/** Percy stands still for it: from a minute before it is in it until the air is clear. */
export function percyWaitsOut(storm: Storm | null, tuning: Tuning = stormTuning): boolean {
  return pressing(storm) != null && storm!.hitsIn <= tuning.percyStops
}

/**
 * The storms `dt` real seconds of play on, at `absSeconds`. `dt` 0 (asleep) only ends one
 * that has blown over: the wait for the next is drawn as the air clears, and it is
 * forgotten once it is out of sight. `clear` is false while something else would clash with a storm
 * (an urgent event, the last mission): a storm that is due waits for it.
 */
export function stepStorms(
  state: StormState | undefined,
  at: { dt: number; absSeconds: number; stop: number; clear: boolean },
  tuning: Tuning = stormTuning,
): StormState | undefined {
  if (state?.at != null) {
    const storm = stormAt(state, at.absSeconds, tuning)
    if (storm && storm.phase !== 'leaving') return state
    const wait = state.wait ?? drawWait(tuning.gap, at.absSeconds, state.count, tuning.seed)
    if (storm && state.wait != null) return state
    return { ...state, at: storm ? state.at : null, wait }
  }
  if (!(at.dt > 0) || at.stop < tuning.minStop || (state?.count ?? 0) >= tuning.maxCount) return state
  const now = state ?? initialStorms()
  const wait = (now.wait ?? drawWait(tuning.firstWait, at.absSeconds, now.count, tuning.seed)) - at.dt
  if (wait > 0) return { ...now, wait }
  const hour = clockAt(at.absSeconds, timeTuning).hour
  if (!at.clear || hour < tuning.startHours.from || hour > tuning.startHours.to) return { ...now, wait: 0 }
  return beginStorm(now, at.absSeconds)
}

/** Share of the sunlight that gets through the storm, 0..1: 1 in clear air. */
export function stormSunlight(storm: Storm | null, tuning: Tuning = stormTuning): number {
  return storm ? 1 - tuning.sunLoss * storm.strength : 1
}

/** Panel dust after `seconds` real seconds in the storm; `shelter` 0 open .. 1 full. `scale` is a fitted dust guard's share. */
export function stormDust(dust: number, storm: Storm | null, seconds: number, shelter = 0, scale = 1, tuning: Tuning = stormTuning): number {
  if (!storm || !(seconds > 0)) return dust
  const rate = tuning.panelDustPerSecond * storm.strength * (1 - tuning.shelterDust * clamp(shelter, 0, 1)) * scale
  return 1 - (1 - clamp(dust, 0, 1)) * Math.exp(-rate * seconds)
}

/** The air at `absSeconds`: the breeze and its gusts (`gust`: another one, or null for none), and the storm over them. */
export function airAt(
  absSeconds: number,
  storm: Storm | null,
  devil: DevilAir | null = null,
  gust: Gust | null = gustAt(absSeconds, storm, devil),
  tuning: Tuning = stormTuning,
): Wind {
  const breeze = gustWind(windAt(absSeconds), gust)
  if (!storm || storm.strength <= 0) return breeze
  const blast = stormGust(storm, tuning)
  const speed = breeze.speed + (Math.max(0, tuning.speed + blast.swell * tuning.gustSpeed) - breeze.speed) * storm.strength
  // The storm blows from where the breeze did when it came up: ease over to its own direction.
  const turn = ((storm.fromDeg + blast.turnDeg - breeze.fromDeg + 540) % 360) - 180
  const fromDeg = (((breeze.fromDeg + turn * storm.strength) % 360) + 360) % 360
  const to = (fromDeg * Math.PI) / 180
  return { x: -Math.sin(to) * speed, z: Math.cos(to) * speed, speed, fromDeg }
}

/** The gust right now: its swell and lift, -1..1, and how far it turns the wind, degrees. */
function stormGust(storm: Storm, tuning: Tuning): { swell: number; lift: number; turnDeg: number } {
  const t = storm.age / tuning.gustSeconds
  return {
    swell: noise1(t, tuning.seed) * 0.7 + noise1(t * 2.7, tuning.seed + 1) * 0.3,
    lift: noise1(t * 1.3, tuning.seed + 2),
    turnDeg: noise1(t * 0.6, tuning.seed + 3) * tuning.swingDeg,
  }
}

/**
 * How fast the dust round Ginny streams downwind, m/s, for the eye: as fast as the air, but
 * always overtaking her, or it would seem to stop when the wind carries her along.
 * `craftDownwind` is her own speed that way.
 */
export function dustSpeed(airSpeed: number, craftDownwind: number, overtake: number = stormLook.overtake): number {
  return Math.max(airSpeed, craftDownwind + Math.min(overtake, airSpeed))
}

/** How hard the storm has Ginny at this height, 0..1: less near the ground, behind shelter, and with wind upgrades fitted. */
export function stormFelt(storm: Storm | null, agl: number, shelter: number, windScale = 1, tuning: Tuning = stormTuning): number {
  if (!storm) return 0
  const h = clamp(agl / windTuning.boundaryHeight, 0, 1)
  const height = tuning.surfaceFraction + (1 - tuning.surfaceFraction) * Math.sqrt(h)
  return storm.strength * height * (1 - tuning.shelterWind * clamp(shelter, 0, 1)) * clamp(windScale, tuning.leastWindScale, 1)
}

/** The flight config with the storm's push added to the breeze already in it (withWind). `felt` is stormFelt. */
export function withStorm(flight: FlightConfig, storm: Storm | null, felt: number, tuning: Tuning = stormTuning): FlightConfig {
  if (!storm || felt <= 0) return flight
  const gust = stormGust(storm, tuning)
  const to = ((storm.fromDeg + gust.turnDeg) * Math.PI) / 180
  const push = tuning.push * (1 + gust.swell * tuning.gustShare) * felt
  return {
    ...flight,
    windAccelX: flight.windAccelX - Math.sin(to) * push,
    windAccelZ: flight.windAccelZ + Math.cos(to) * push,
    windAccelY: (flight.windAccelY ?? 0) + gust.lift * tuning.lift * felt,
  }
}

/** The stick with the storm throwing Ginny about on top of what the player holds. */
export function buffetStick<T extends { pitch: number; roll: number; yaw: number }>(stick: T, storm: Storm | null, felt: number, tuning: Tuning = stormTuning): T {
  if (!storm || felt <= 0) return stick
  const t = storm.age / tuning.buffetSeconds
  const shove = (seed: number) => {
    // Full deflection more often than smooth noise alone gives.
    const n = clamp((noise1(t, seed) * 0.75 + noise1(t * 2.3, seed + 1) * 0.25) * 1.7, -1, 1)
    return n * tuning.buffet * felt
  }
  return {
    ...stick,
    pitch: clamp(stick.pitch + shove(tuning.seed + 10), -1, 1),
    roll: clamp(stick.roll + shove(tuning.seed + 20), -1, 1),
    yaw: clamp(stick.yaw + shove(tuning.seed + 30), -1, 1),
  }
}

/** Something that can shelter Ginny: a boulder, or Percy. `height` above the ground it stands on. */
export type Windbreak = { x: number; z: number; radius: number; height: number }

/**
 * How well the ground and the `breaks` near (x, z) shelter Ginny, `agl` metres up, from
 * a wind from `fromDeg`: 0 in the open .. 1 close behind a ridge, a wall or a boulder.
 */
export function shelterAt(
  x: number,
  z: number,
  agl: number,
  fromDeg: number,
  ground: (x: number, z: number) => number,
  breaks: readonly Windbreak[] = [],
  tuning: Tuning = stormTuning,
): number {
  const from = (fromDeg * Math.PI) / 180
  // Unit vector upwind.
  const ux = Math.sin(from)
  const uz = -Math.cos(from)
  const { from: low, full } = tuning.shelterSlope
  const at = ground(x, z) + Math.max(0, agl)
  let best = 0
  for (const d of tuning.shelterReach) {
    best = Math.max(best, smooth(low, full, (ground(x + ux * d, z + uz * d) - at) / d))
  }
  for (const rock of breaks) {
    const dx = rock.x - x
    const dz = rock.z - z
    const upwind = dx * ux + dz * uz
    const aside = Math.abs(dx * -uz + dz * ux)
    // How far it stands above her, and how long its lee is.
    const over = ground(rock.x, rock.z) + rock.height - at
    if (upwind <= 0 || over <= 0.2 || aside > rock.radius) continue
    const lee = over * tuning.rockLee
    const gap = Math.max(0, upwind - rock.radius)
    // It has to stand taller than she does (about half a metre) to keep the wind off all of her.
    best = Math.max(best, smooth(lee, lee * 0.4, gap) * smooth(0.2, 0.8, over))
  }
  return best
}
