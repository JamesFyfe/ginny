/**
 * Big gusts of wind. They come in gusty spells with long quiet gaps between, all through
 * the game, and round a dust storm. Like the breeze they are a pure function of the
 * campaign clock, so a reload lands on the same gust.
 */
import { stormTuning } from '../config/storm.ts'
import { timeTuning } from '../config/time.ts'
import { gustTuning } from '../config/wind.ts'
import type { FlightConfig } from './flight.ts'
import { hash2 } from './noise.ts'
import type { Storm } from './storm.ts'
import { startSeconds } from './time.ts'
import { clamp } from './vec.ts'
import { windAt, type Wind } from './wind.ts'

type Tuning = typeof gustTuning

export type Gust = {
  /** 0..1 for a full gust; a little over just ahead of a storm. */
  strength: number
  /** Where it blows from, degrees clockwise from north. Steady through the gust. */
  fromDeg: number
}

/** The campaign clock when the game starts. Spells count from here. */
const start = startSeconds(timeTuning)

/** A gust's swell, 0..1, `t` seconds into one `length` long: up fast, down slower. */
function swell(t: number, length: number, rise: number): number {
  if (t <= 0 || t >= length) return 0
  const peak = length * rise
  const x = t < peak ? t / peak : (length - t) / (length - peak)
  return x * x * (3 - 2 * x)
}

/** `from` and up to `spread` either way, by a random 0..1. */
const about = (from: number, spread: number, random: number) => from + (random * 2 - 1) * spread

const within = (span: { min: number; max: number }, random: number) => span.min + (span.max - span.min) * random

/** A few minutes of one gust after another. Times are real seconds since the game started. */
export type GustySpell = { i: number; began: number; left: number }

/** The gusty spell under way, or null in the quiet between them. */
export function gustySpell(absSeconds: number, tuning: Tuning = gustTuning): GustySpell | null {
  const t = (absSeconds - start) / timeTuning.clockRate
  const i = Math.round((t - tuning.firstSpell) / tuning.spellEvery)
  if (!(i >= 0)) return null
  const middle = about(tuning.firstSpell + i * tuning.spellEvery, tuning.spellJitter, hash2(i, 5, tuning.seed))
  const half = within(tuning.spellSeconds, hash2(i, 6, tuning.seed)) / 2
  return t >= middle - half && t < middle + half ? { i, began: middle - half, left: middle + half - t } : null
}

/** The gust of the spell under way: its strength, and when it began. */
function spellGust(absSeconds: number, tuning: Tuning): { strength: number; began: number } | null {
  const spell = gustySpell(absSeconds, tuning)
  if (!spell) return null
  const t = (absSeconds - start) / timeTuning.clockRate
  const first = spell.began + tuning.spellLead
  const near = Math.round((t - first) / tuning.everySeconds)
  for (let k = Math.max(0, near - 1); k <= near + 1; k += 1) {
    const random = (what: number) => hash2(spell.i * 64 + k, what, tuning.seed)
    const began = about(first + k * tuning.everySeconds, tuning.jitterSeconds, random(0))
    const length = within(tuning.seconds, random(1))
    // One that would outlast the spell does not come.
    if (began + length > t + spell.left) continue
    const s = swell(t - began, length, tuning.rise)
    if (s > 0) return { strength: s * within(tuning.strength, random(2)), began }
  }
  return null
}

/** The big gust blowing now, or null. A storm brings its own, and has none while it is full on. */
export function gustAt(absSeconds: number, storm: Storm | null = null, tuning: Tuning = gustTuning): Gust | null {
  const gust = spellGust(absSeconds, tuning)
  if (storm) {
    // One already blowing as the storm is sighted blows itself out, and a spell goes on once the storm's own have stopped.
    const age = gust ? storm.age - ((absSeconds - start) / timeTuning.clockRate - gust.began) : 0
    const over = stormTuning.leadSeconds + stormTuning.blowSeconds + tuning.squallAfter
    if (!gust || (age >= 0 && age < over)) return squall(storm, tuning)
  }
  return gust && { strength: gust.strength, fromDeg: windAt(start + gust.began * timeTuning.clockRate).fromDeg }
}

/** The gusts round a storm: closer together and harder as it nears, and dying away behind it. */
function squall(storm: Storm, tuning: Tuning): Gust | null {
  const { leadSeconds: lead, blowSeconds } = stormTuning
  const end = lead + blowSeconds
  const ahead = storm.age < (lead + end) / 2
  const { last, first, gap, grow, jitter } = tuning.squall
  // Outward from the storm, one gust at a time. `room` is the time until the one after it.
  let at = ahead ? lead - last : end - first
  let step: number = gap
  let room: number = gap
  let swelling = 0
  for (let k = 0; swelling <= 0 && (ahead ? at > 0 : at < end + tuning.squallAfter); k += 1) {
    const random = (what: number) => hash2(ahead ? k : -1 - k, what, tuning.seed + Math.round(storm.fromDeg))
    const length = Math.min(within(tuning.seconds, random(1)), room * 0.7)
    swelling = swell(storm.age - about(at, room * jitter, random(0)), length, tuning.rise)
    at += ahead ? -step : step
    if (ahead) room = step
    step *= grow
    if (!ahead) room = step
  }
  const { far, near, gone } = tuning.squallStrength
  const reach = ahead
    ? far + (near - far) * clamp(storm.age / lead, 0, 1)
    : 1 + (gone - 1) * clamp((storm.age - end) / tuning.squallAfter, 0, 1)
  // The storm's own gusts take over as it builds.
  const strength = swelling * reach * (1 - storm.strength)
  return strength > 0 ? { strength, fromDeg: storm.fromDeg } : null
}

/** The breeze with the gust's wind on top. */
export function gustWind(breeze: Wind, gust: Gust | null, tuning: Tuning = gustTuning): Wind {
  if (!gust) return breeze
  const from = (gust.fromDeg * Math.PI) / 180
  const x = breeze.x - Math.sin(from) * gust.strength * tuning.speed
  const z = breeze.z + Math.cos(from) * gust.strength * tuning.speed
  return { x, z, speed: Math.hypot(x, z), fromDeg: ((Math.atan2(-x, z) * 180) / Math.PI + 360) % 360 }
}

/** The flight config with the gust's shove added. `felt` is the share of the wind reaching Ginny where she is. */
export function withGust(flight: FlightConfig, gust: Gust | null, felt: number, tuning: Tuning = gustTuning): FlightConfig {
  if (!gust || felt <= 0) return flight
  const from = (gust.fromDeg * Math.PI) / 180
  const push = tuning.push * gust.strength * felt
  return {
    ...flight,
    windAccelX: flight.windAccelX - Math.sin(from) * push,
    windAccelZ: flight.windAccelZ + Math.cos(from) * push,
    windAccelY: (flight.windAccelY ?? 0) + tuning.lift * gust.strength * felt,
  }
}
