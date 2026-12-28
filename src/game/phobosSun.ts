/**
 * Phobos crossing the sun: when it next does, how far over the disc it is, and how the clock
 * slows for it. All from the campaign clock alone, like the rest of the sky, so a reload, a
 * crash or a sleep finds the same crossing.
 */
import { skyLook } from '../config/graphics.ts'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { marsBody, moons } from '../config/skyBodies.ts'
import { terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { moonAt } from './skyBodies.ts'
import { surfaceHeight } from './terrain.ts'
import { sunAt } from './time.ts'
import { clamp, dot, type Vec3 } from './vec.ts'

const phobos = moons.find((def) => def.id === 'phobos')!
const tuning = phobosSunTuning

/** Seconds from one meeting of Phobos and the sun's hour angle to the next. */
const lap = (86400 * 360) / (phobos.perDay - marsBody.spinPerDay + (360 * 86400) / timeTuning.solSeconds)
/** The first meeting after sol 1 began. */
const firstLap = (() => {
  // The sun starts due north, half a turn from south.
  const behind = (((phobos.startDeg + 180) % 360) + 360) % 360
  return (behind / 360) * lap
})()

/** One crossing, absSeconds. */
export type SunCrossing = {
  /** Phobos's edge touches the sun, and leaves it. */
  start: number
  end: number
  /** It is well on the disc from here to here: the clip counts between them. */
  on: { start: number; end: number }
  /** Nearest the middle of the sun. */
  middle: number
  /** How near, as a share of the sun's radius. */
  miss: number
  /** Sun elevation then, radians. */
  elevation: number
}

/** The angle between Phobos and the sun's middle, and Phobos's drawn radius, radians. */
export function phobosFromSun(absSeconds: number): { apart: number; radius: number; sun: Vec3; elevation: number } {
  const moon = moonAt(phobos, absSeconds, timeTuning)
  const sun = sunAt(absSeconds, timeTuning)
  return {
    apart: Math.acos(clamp(dot(moon.direction, sun.direction), -1, 1)),
    radius: moon.radius * tuning.outline,
    sun: sun.direction,
    elevation: sun.elevation,
  }
}

/** How deep Phobos is over the sun's edge, radians: 0 as they touch, its whole radius when its middle is on the edge. */
function overlap(absSeconds: number): { edge: number; radius: number } {
  const { apart, radius } = phobosFromSun(absSeconds)
  return { edge: skyLook.sunDiscRadius + radius - apart, radius }
}

/** Phobos is on the disc: over the edge by `onDisc` of its radius. */
export function phobosOnSun(absSeconds: number): boolean {
  const { edge, radius } = overlap(absSeconds)
  return edge >= tuning.onDisc * radius
}

/** The moment `inside` changes between `from` (true) and `to` (false), to a tenth of a second. */
function edgeOf(inside: (at: number) => boolean, from: number, to: number): number {
  let yes = from
  let no = to
  while (Math.abs(no - yes) > 0.1) {
    const middle = (yes + no) / 2
    if (inside(middle)) yes = middle
    else no = middle
  }
  return yes
}

/** Far enough either side of a meeting to hold any crossing: seen from the ground it can come well before or after. */
const around = 3600

function findCrossing(meeting: number): SunCrossing | null {
  if (sunAt(meeting, timeTuning).elevation < tuning.minElevation / 2) return null
  const apart = (at: number) => phobosFromSun(at).apart
  let low = meeting - around
  let high = meeting + around
  while (high - low > 0.5) {
    const third = (high - low) / 3
    if (apart(low + third) < apart(high - third)) high -= third
    else low += third
  }
  const middle = (low + high) / 2
  const { elevation, apart: nearest } = phobosFromSun(middle)
  const miss = nearest / skyLook.sunDiscRadius
  if (elevation < tuning.minElevation || miss > tuning.maxMiss) return null
  const touching = (at: number) => overlap(at).edge >= 0
  return {
    start: edgeOf(touching, middle, middle - around),
    end: edgeOf(touching, middle, middle + around),
    on: { start: edgeOf(phobosOnSun, middle, middle - around), end: edgeOf(phobosOnSun, middle, middle + around) },
    middle,
    miss,
    elevation,
  }
}

/** Crossings already worked out, by meeting: the clock asks for the same one every frame. */
const known = new Map<number, SunCrossing | null>()

/** The next good crossing that has not reached the disc at `absSeconds`, or null within searchSols. */
export function nextCrossing(absSeconds: number): SunCrossing | null {
  const last = absSeconds + tuning.searchSols * timeTuning.solSeconds
  for (let i = Math.floor((absSeconds - around - firstLap) / lap); firstLap + i * lap <= last; i += 1) {
    let crossing = known.get(i)
    if (crossing === undefined) {
      crossing = findCrossing(firstLap + i * lap)
      known.set(i, crossing)
    }
    if (crossing && crossing.on.start > absSeconds) return crossing
  }
  return null
}

/**
 * Game seconds per real second for the clock to make for now, with `crossing` on the board: slow
 * from just before Phobos touches the sun until it is off it.
 */
export function crossingRate(crossing: SunCrossing | null, absSeconds: number): number {
  if (!crossing) return timeTuning.clockRate
  const slow = absSeconds >= crossing.start - tuning.slowBefore && absSeconds < crossing.end + tuning.slowAfter
  return slow ? tuning.slowRate : timeTuning.clockRate
}

/** The clock eased one frame of `dt` real seconds from `rate` toward `target`. */
export function easeRate(rate: number, target: number, dt: number): number {
  const step = ((timeTuning.clockRate - tuning.slowRate) / tuning.easeSeconds) * Math.max(0, dt)
  return rate < target ? Math.min(target, rate + step) : Math.max(target, rate - step)
}

/** Real seconds, awake, until Phobos is on the disc: the clock slows for the last of it. */
export function realSecondsUntil(crossing: SunCrossing, absSeconds: number): number {
  const slowFrom = crossing.start - tuning.slowBefore
  const normal = Math.max(0, slowFrom - absSeconds) / timeTuning.clockRate
  const slow = Math.max(0, crossing.on.start - Math.max(absSeconds, slowFrom))
  // Easing down covers this much of the slow stretch in easeSeconds.
  const eased = ((timeTuning.clockRate + tuning.slowRate) / 2) * tuning.easeSeconds
  if (slow <= 0) return 0
  const whole = crossing.on.start - slowFrom
  // Under way, the clock is taken as already down.
  if (absSeconds > slowFrom) return slow > whole - eased ? tuning.easeSeconds + (whole - eased) / tuning.slowRate : slow / tuning.slowRate
  return normal + tuning.easeSeconds + (slow - eased) / tuning.slowRate
}

/**
 * The ground, or the lava tube's roof, stands between `from` and something in the sky (the sun, Earth). `sun` is the way to it. The line is followed
 * to where only something far off and very tall could still hide it.
 */
export function skyHidden(from: { x: number; y: number; z: number }, sun: Vec3): boolean {
  if (sun.y <= 0) return true
  const flat = Math.hypot(sun.x, sun.z)
  // Straight up only the roof overhead matters: at least a few metres of ground are still checked.
  const slope = sun.y / Math.max(flat, 1e-3)
  const east = flat > 1e-6 ? sun.x / flat : 0
  const south = flat > 1e-6 ? sun.z / flat : 0
  for (let along = 0; along < tuning.sightMetres; along += Math.max(1, along * tuning.sightStepShare)) {
    const height = from.y + slope * along
    if (height > tuning.sightCeiling) return false
    if (surfaceHeight(from.x + east * along, from.z + south * along, terrainTuning) > height) return true
  }
  return false
}
