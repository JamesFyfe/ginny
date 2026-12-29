/**
 * The dust devil (docs/missions.md, "Urgent missions"): a fleeting event that forms
 * near Percy when it reaches its point on the leg (src/config/urgent.ts). Everything
 * is a pure function of the campaign clock and the mission's state, like the wind, so
 * a reload or a sleep lands on the same devil. x is east, z is south.
 */
import { dustDevilTuning } from '../config/urgent.ts'
import { terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { gustTuning, windTuning } from '../config/wind.ts'
import { compass, formatBriefingDist } from './briefing.ts'
import { bearingTo } from './compass.ts'
import { devilPathAt, devilTravelled } from './devilPath.ts'
import type { FlightConfig, FlightState } from './flight.ts'
import { missionById, missions, type CameraView, type MissionState } from './mission.ts'
import { roverRoute, type RoverRoute } from './rover.ts'
import { terrainHeight } from './terrain.ts'

export type DustDevil = {
  x: number
  z: number
  /** 0..1: builds up over the first fadeShare of its life, breaks up over the last. */
  strength: number
  /** Seconds since it formed (game clock). The scene spins its column by it. */
  age: number
  /** Unit vector the way it travels, which its top leans ahead. */
  toward: { x: number; z: number }
}

/** The dust devil as the gusts round it need it (src/game/gusts.ts). Real seconds. */
export type DevilAir = {
  /** Since it formed, and how long it lasts. The age runs on after it breaks up. */
  age: number
  life: number
  /** Metres from it, or from where it broke up. */
  distance: number
}

type Tuning = typeof dustDevilTuning

/**
 * The dust devil right now, or null before its mission opens and after it breaks up. Its life
 * is its mission's: from when the mission opened, for the mission's lifeSols.
 */
export function dustDevilAt(
  states: readonly MissionState[],
  absSeconds: number,
  route: RoverRoute = roverRoute,
  tuning: Tuning = dustDevilTuning,
): DustDevil | null {
  const course = devilCourse(states, absSeconds, route, tuning)
  if (!course || course.age >= course.life) return null
  const { x, z, age, life, toward } = course
  const t = age / life
  const fade = Math.max(1e-6, tuning.fadeShare)
  return { x, z, strength: Math.min(1, t / fade, (1 - t) / fade), age, toward }
}

/** What the gusts at (x, z) need of the dust devil, from when it forms until well after it is gone, or null. */
export function devilAirAt(states: readonly MissionState[], absSeconds: number, at: { x: number; z: number }): DevilAir | null {
  const course = devilCourse(states, absSeconds, roverRoute, dustDevilTuning)
  if (!course) return null
  const age = course.age / timeTuning.clockRate
  const life = course.life / timeTuning.clockRate
  // Long enough for the last gust that began in its air.
  if (age > life + gustTuning.devil.after + gustTuning.seconds.max) return null
  return { age, life, distance: Math.hypot(at.x - course.x, at.z - course.z) }
}

/** Where it is on its path from when its mission opened, or null before. Past its life it stays where it ended. Game seconds. */
function devilCourse(
  states: readonly MissionState[],
  absSeconds: number,
  route: RoverRoute,
  tuning: Tuning,
): { x: number; z: number; age: number; life: number; toward: { x: number; z: number } } | null {
  const def = missionById(missions, tuning.mission)
  const state = states.find((item) => item.id === tuning.mission)
  if (!def || !state || state.status === 'locked' || state.availableAt == null) return null
  const life = (def.lifeSols ?? 0) * timeTuning.solSeconds
  const age = absSeconds - state.availableAt
  if (!(life > 0) || age < 0) return null
  const at = devilPathAt(Math.min(1, age / life), route, tuning)
  return at && { ...at, age, life }
}

/**
 * The mission's briefing with `{devil}` filled in: about how far off it is and which way, from
 * Percy, as "200 metres south". It moves, so this is worked out as the card is shown. With no
 * devil any more, the sentence goes.
 */
export function devilBriefing(text: string, devil: Pick<DustDevil, 'x' | 'z'> | null, rover: { x: number; z: number }): string {
  if (!text.includes('{devil}')) return text
  if (!devil) return text.replace(/[^.]*\{devil\}[^.]*\.\s*/, '')
  return text.replace('{devil}', `${formatBriefingDist(Math.hypot(devil.x - rover.x, devil.z - rover.z))} ${compass(rover, devil)}`)
}

/** The compass's mark on it while it lasts: which way its foot is from (x, z), and how far. */
export function devilMark(devil: Pick<DustDevil, 'x' | 'z'> | null, x: number, z: number): { bearing: number; metres: number } | null {
  return devil && { bearing: bearingTo(x, z, devil.x, devil.z), metres: Math.hypot(devil.x - x, devil.z - z) }
}

/** Metres of track it has left so far, 0 before it forms. The track stays when it is gone. */
export function devilTrackMetres(states: readonly MissionState[], absSeconds: number): number {
  const course = devilCourse(states, absSeconds, roverRoute, dustDevilTuning)
  return course ? devilTravelled(course.age / course.life) : 0
}

/**
 * How far the column's middle has moved from over its foot, `up` metres above the ground:
 * it leans the way it travels, over hardest half way up, and snakes a little. src/scene/dustDevilColumn.ts draws the same.
 */
export function devilLean(devil: Pick<DustDevil, 'age' | 'toward'>, up: number, tuning: Tuning = dustDevilTuning): { x: number; z: number } {
  const { sway } = tuning
  const share = Math.min(1, Math.max(0, up / tuning.height))
  const turn = (devil.age / timeTuning.clockRate) * sway.pace
  const curve = share * share * (3 - 2 * share)
  const lean = tuning.lean * (share + (curve - share) * tuning.bend)
  return {
    x: devil.toward.x * lean + Math.sin(up / sway.length - turn) * sway.metres * share,
    z: devil.toward.z * lean + Math.sin(up / (sway.length * 1.37) - turn * 0.83 + 1.7) * sway.metres * share,
  }
}

/** How many places up the column a picture may be of. */
const subjectSteps = 12

/**
 * The part of the column a picture is of, for the frame check: the place between subjectHeight
 * and subjectTop nearest the middle of the view, or subjectHeight up it with no view.
 */
export function dustDevilSubject(devil: DustDevil | null, view?: CameraView, tuning: Tuning = dustDevilTuning): { x: number; y: number; z: number } | undefined {
  if (!devil) return undefined
  const ground = terrainHeight(devil.x, devil.z, terrainTuning)
  const at = (up: number) => {
    const lean = devilLean(devil, up, tuning)
    return { x: devil.x + lean.x, y: ground + up, z: devil.z + lean.z }
  }
  let best = at(tuning.subjectHeight)
  if (!view) return best
  let nearest = -Infinity
  for (let i = 0; i <= subjectSteps; i += 1) {
    const point = at(tuning.subjectHeight + ((tuning.subjectTop - tuning.subjectHeight) * i) / subjectSteps)
    const [x, y, z] = [point.x - view.x, point.y - view.y, point.z - view.z]
    const cos = (x * view.dx + y * view.dy + z * view.dz) / Math.max(1e-6, Math.hypot(x, y, z))
    if (cos <= nearest) continue
    nearest = cos
    best = point
  }
  return best
}

/**
 * Extra wind the devil blows at (x, z), m/s: a swirl round its core with some inflow,
 * strongest at the core's edge and falling off outside it. Zero past its reach.
 */
export function dustDevilWind(devil: DustDevil | null, x: number, z: number, tuning: Tuning = dustDevilTuning): { x: number; z: number } {
  if (!devil) return { x: 0, z: 0 }
  const dx = x - devil.x
  const dz = z - devil.z
  const r = Math.hypot(dx, dz)
  if (r > tuning.reach || r < 1e-6) return { x: 0, z: 0 }
  const core = tuning.coreRadius
  const shape = r <= core ? r / core : Math.pow(core / r, tuning.falloff)
  // Fades to nothing at its reach so the edge is not a step.
  const edge = Math.min(1, (tuning.reach - r) / (tuning.reach * 0.25))
  const speed = tuning.swirl * shape * edge * devil.strength
  const ux = dx / r
  const uz = dz / r
  // Counter-clockwise seen from above (x east, z south): tangent (uz, -ux); inflow is -u.
  return {
    x: (uz - ux * tuning.inflow) * speed,
    z: (-ux - uz * tuning.inflow) * speed,
  }
}

/**
 * The flight config with the devil's wind added to the breeze already in it (withWind):
 * `gust` from dustDevilWind, `felt` the share reaching her at her height (windHeightFactor).
 */
export function withDustDevil(flight: FlightConfig, gust: { x: number; z: number }, felt: number, tuning: Tuning = dustDevilTuning): FlightConfig {
  if (gust.x === 0 && gust.z === 0) return flight
  const push = windTuning.push * tuning.pushScale * felt
  return {
    ...flight,
    windX: flight.windX + gust.x * felt,
    windZ: flight.windZ + gust.z * felt,
    windAccelX: flight.windAccelX + gust.x * push,
    windAccelZ: flight.windAccelZ + gust.z * push,
  }
}

/** Metres from (x, y, z) to the side of the column at about that height, 0 inside it. */
export function devilDistance(devil: DustDevil, at: { x: number; y: number; z: number }, tuning: Tuning = dustDevilTuning): number {
  const agl = at.y - terrainHeight(devil.x, devil.z, terrainTuning)
  const up = Math.min(tuning.height, Math.max(0, agl))
  const lean = devilLean(devil, up, tuning)
  const radius = tuning.coreRadius + (tuning.topRadius - tuning.coreRadius) * (up / tuning.height)
  return Math.hypot(Math.max(0, Math.hypot(at.x - devil.x - lean.x, at.z - devil.z - lean.z) - radius), agl - up)
}

/** Inside the column, `agl` metres up, where it leans to at that height. */
export function insideDustDevil(devil: DustDevil | null, x: number, z: number, agl: number, tuning: Tuning = dustDevilTuning): boolean {
  if (!devil || devil.strength < tuning.throw.minStrength) return false
  const share = Math.max(0, agl / tuning.height)
  if (share > tuning.throw.top) return false
  const lean = devilLean(devil, agl, tuning)
  const radius = tuning.coreRadius + (tuning.topRadius - tuning.coreRadius) * share
  return Math.hypot(x - devil.x - lean.x, z - devil.z - lean.z) <= radius * devil.strength
}

/**
 * Throws Ginny out if she is in the air inside the column: out and round with the swirl, up, and
 * spinning. Changes `state` and says whether it did. Already on her way out, she is left alone.
 */
export function throwFromDevil(
  devil: DustDevil | null,
  state: Pick<FlightState, 'position' | 'velocity' | 'yawRate' | 'airborne' | 'crashed'>,
  agl: number,
  tuning: Tuning = dustDevilTuning,
): boolean {
  const { position, velocity } = state
  if (!devil || !state.airborne || state.crashed || !insideDustDevil(devil, position.x, position.z, agl, tuning)) return false
  const { speed, up, outward, spin } = tuning.throw
  const lean = devilLean(devil, agl, tuning)
  const dx = position.x - devil.x - lean.x
  const dz = position.z - devil.z - lean.z
  const r = Math.hypot(dx, dz)
  // Dead in the middle there is no way out to speak of: the way the column travels will do.
  const out = r > 1e-3 ? { x: dx / r, z: dz / r } : devil.toward
  const round = Math.sqrt(1 - outward * outward)
  // The way the swirl turns, as in dustDevilWind.
  const x = out.x * outward + out.z * round
  const z = out.z * outward - out.x * round
  if (velocity.x * x + velocity.z * z > speed / 2) return false
  velocity.x = x * speed
  velocity.y = Math.max(velocity.y, up)
  velocity.z = z * speed
  state.yawRate = spin
  return true
}
