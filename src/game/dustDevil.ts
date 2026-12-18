/**
 * The dust devil (docs/missions.md, "Urgent missions"): a fleeting event that forms
 * near Percy when it reaches its point on the leg (src/config/urgent.ts). Everything
 * is a pure function of the campaign clock and the mission's state, like the wind, so
 * a reload or a sleep lands on the same devil. x is east, z is south.
 */
import { dustDevilTuning, urgentEvents } from '../config/urgent.ts'
import { terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { windTuning } from '../config/wind.ts'
import type { FlightConfig } from './flight.ts'
import { missionById, missions, type MissionState } from './mission.ts'
import { roverPoseAt, roverRoute, type RoverRoute } from './rover.ts'
import { terrainHeight } from './terrain.ts'

export type DustDevil = {
  x: number
  z: number
  /** 0..1: builds up over the first fadeShare of its life, breaks up over the last. */
  strength: number
  /** Seconds since it formed (game clock). The scene spins its column by it. */
  age: number
}

type Tuning = typeof dustDevilTuning

/**
 * The dust devil right now, or null before its event and after it breaks up. Its life
 * is its mission's: from when the find opened the mission, for the mission's lifeSols.
 */
export function dustDevilAt(
  states: readonly MissionState[],
  absSeconds: number,
  route: RoverRoute = roverRoute,
  tuning: Tuning = dustDevilTuning,
): DustDevil | null {
  const def = missionById(missions, tuning.mission)
  const state = states.find((item) => item.id === tuning.mission)
  if (!def || !state || state.status === 'locked' || state.availableAt == null) return null
  const life = (def.lifeSols ?? 0) * timeTuning.solSeconds
  const age = absSeconds - state.availableAt
  if (!(life > 0) || age < 0 || age >= life) return null
  const origin = devilOrigin(def.finds, route)
  if (!origin) return null
  const t = age / life
  const fade = Math.max(1e-6, tuning.fadeShare)
  const strength = Math.min(1, t / fade, (1 - t) / fade)
  const ahead = tuning.from.ahead + (tuning.to.ahead - tuning.from.ahead) * t
  const left = tuning.from.left + (tuning.to.left - tuning.from.left) * t
  // Wanders either side of its straight path.
  const wander = Math.sin((age / tuning.wanderSeconds) * Math.PI * 2) * tuning.wander
  const forward = { x: -Math.sin(origin.yaw), z: -Math.cos(origin.yaw) }
  const leftward = { x: -Math.cos(origin.yaw), z: Math.sin(origin.yaw) }
  return {
    x: origin.x + forward.x * (ahead + wander) + leftward.x * left,
    z: origin.z + forward.z * (ahead + wander) + leftward.z * left,
    strength,
    age,
  }
}

/** Percy's pose at the urgent event whose find opens the devil's mission. */
function devilOrigin(finds: readonly string[], route: RoverRoute): { x: number; z: number; yaw: number } | null {
  const event = urgentEvents.find((item) => finds.includes(item.find))
  const site = event ? route.urgent.find((item) => item.find === event.find) : undefined
  return site ? roverPoseAt(site.distance, route) : null
}

/** The devil's middle, for the frame check: subjectHeight above the ground under it. */
export function dustDevilSubject(devil: DustDevil | null, tuning: Tuning = dustDevilTuning): { x: number; y: number; z: number } | undefined {
  if (!devil) return undefined
  return { x: devil.x, y: terrainHeight(devil.x, devil.z, terrainTuning) + tuning.subjectHeight, z: devil.z }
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

/** Ginny in the air inside the core, under the column's top: the devil tears her apart. */
export function insideDustDevil(devil: DustDevil | null, x: number, z: number, agl: number, tuning: Tuning = dustDevilTuning): boolean {
  if (!devil || devil.strength < 0.3) return false
  return agl < tuning.height && Math.hypot(x - devil.x, z - devil.z) <= tuning.coreRadius * devil.strength
}
