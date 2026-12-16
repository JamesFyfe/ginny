/**
 * Percy (Perseverance) along its route. It rolls at a walking-pace crawl, only inside
 * the daytime drive window, and only once the missions holding it at a stop are
 * complete. Everything here is plain data in, plain data out.
 */

import { plan } from '../config/map.ts'
import {
  roverDriveLine,
  roverScienceStops,
  roverScienceText,
  roverStops,
  roverTuning,
  type RoverScienceDef,
  type RoverScienceKind,
  type RoverStopDef,
} from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { clockAt, marsHourSeconds } from './time.ts'
import { roverPlacement, roverWheels } from '../config/tuning.ts'
import { eulerToQuat, quatMul, quatNormalize, type Quat } from './quat.ts'
import type { Vec3 } from './vec.ts'

/**
 * `distance` is metres along the drive line from the rover's parked start.
 * `stop` is the index of the last campaign stop reached (0 is the pad).
 * `held` is true while it is waiting for Ginny to clear the track.
 */
export type RoverState = {
  distance: number
  stop: number
  held?: boolean
  /** Science stops finished so far, counted along the route. Older saves leave it out. */
  science?: number
  /** Drive-window seconds already worked at the science stop it is parked on. */
  working?: number
  /** Daily drive (docs/percy.md): the sol `driven` counts for. */
  driveSol?: number
  /** Metres driven so far on `driveSol`. Percy parks for the sol at its leg's daily limit. */
  driven?: number
}

/** A science stop placed on the route. */
export type RoverScienceSite = {
  distance: number
  kind: RoverScienceKind
  seconds: number
}

type P = { x: number; z: number }

export type RoverRoute = {
  points: readonly P[]
  /** Arc length at each vertex. */
  cumulative: readonly number[]
  /** Heading of each leg, as a yaw for the rover model. */
  headings: readonly number[]
  /** Corner blend half-width at each vertex. */
  blends: readonly number[]
  /** Vertex index of each stop. */
  stopVertices: readonly number[]
  /** Arc length of each stop. */
  stopDistances: readonly number[]
  stops: readonly RoverStopDef[]
  /** Yaw before the first leg: the parked pose. */
  startYaw: number
  /** Science stops, sorted by arc length. None sits on a campaign stop. */
  science: readonly RoverScienceSite[]
}

export type RoverEvent =
  | { kind: 'depart'; stop: number; name: string }
  | { kind: 'arrive'; stop: number; name: string }
  | { kind: 'yield' }
  | { kind: 'science'; science: RoverScienceKind }
  | { kind: 'science-done'; science: RoverScienceKind }
  /** A science stop turned something up (finds.json id). Campaign records it and opens missions. */
  | { kind: 'find'; id: string }
  /** Percy has driven its planned distance for the sol and parked short of the stop. */
  | { kind: 'parked' }

export type RoverPose = { x: number; z: number; yaw: number }

/** Where Ginny is, for the rover to stop short of it. `agl` is height above the ground. */
export type CraftNearRover = { x: number; z: number; agl: number }

type DriveTuning = { speed: number; driveStartHour: number; driveEndHour: number }
type SolConfig = Pick<typeof timeTuning, 'solSeconds'>

/**
 * The perseverance.glb nose is local -z after its root rotation: roverPlacement.yaw
 * points the nose from the parked spot at the pad. So a leg heading (dx, dz)
 * is the yaw that turns -z onto it.
 */
export function headingYaw(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz)
}

export function buildRoverRoute(
  points: readonly P[],
  stops: readonly RoverStopDef[],
  startYaw: number,
  turnBlend: number = roverTuning.turnBlend,
  scienceStops: readonly RoverScienceDef[] = [],
): RoverRoute {
  if (points.length < 2) throw new Error('rover route needs two points')
  const cumulative = [0]
  const headings: number[] = []
  const lengths: number[] = []
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i].x - points[i - 1].x
    const dz = points[i].z - points[i - 1].z
    const length = Math.hypot(dx, dz)
    lengths.push(length)
    headings.push(headingYaw(dx, dz))
    cumulative.push(cumulative[i - 1] + length)
  }
  const blends = points.map((_, i) => {
    // The start turns one-sided, from the parked yaw onto the first leg.
    if (i === 0) return Math.min(turnBlend * 2, lengths[0] / 2)
    if (i === points.length - 1) return 0
    return Math.min(turnBlend, lengths[i - 1] / 2, lengths[i] / 2)
  })

  // The route doubles back after the pad, so each stop is searched for after the last.
  const stopVertices: number[] = []
  let from = 0
  for (const [index, stop] of stops.entries()) {
    if (!stop.at) {
      if (index !== 0) throw new Error(`stop ${stop.name} has no route point`)
      stopVertices.push(0)
      continue
    }
    const target = plan(stop.at)
    let found = -1
    for (let j = from + 1; j < points.length; j += 1) {
      if (Math.hypot(points[j].x - target.x, points[j].z - target.z) < 1e-6) {
        found = j
        break
      }
    }
    if (found < 0) throw new Error(`stop ${stop.name} is not on the route`)
    stopVertices.push(found)
    from = found
  }
  const stopDistances = stopVertices.map((vertex) => cumulative[vertex])
  const science = scienceStops
    .filter((def) => def.leg >= 0 && def.leg < stopDistances.length - 1)
    .map((def) => {
      const from = stopDistances[def.leg]
      const to = stopDistances[def.leg + 1]
      const at = Math.min(0.95, Math.max(0.05, def.at))
      return { distance: from + (to - from) * at, kind: def.kind, seconds: Math.max(0, def.minutes * 60) }
    })
    .sort((a, b) => a.distance - b.distance)
  return {
    points,
    cumulative,
    headings,
    blends,
    stopVertices,
    stopDistances,
    stops,
    startYaw,
    science,
  }
}

export const roverRoute: RoverRoute = buildRoverRoute(
  roverDriveLine,
  roverStops,
  roverPlacement.yaw,
  roverTuning.turnBlend,
  roverScienceStops,
)

export function initialRover(): RoverState {
  return { distance: 0, stop: 0 }
}

export function roverStopName(stop: number, route: RoverRoute = roverRoute): string {
  return route.stops[stop]?.name ?? ''
}

/**
 * True once every mission holding the rover at its current stop is complete and,
 * for a stop with a departure sol, that sol has come. `now` is absolute game
 * seconds; left out, a departure sol is never met.
 */
export function departureReady(
  stop: number,
  missions: readonly { id: string; status: string }[],
  now?: number,
  route: RoverRoute = roverRoute,
): boolean {
  const def = route.stops[stop]
  const ids = def?.departAfter
  if (!ids || stop >= route.stops.length - 1) return false
  if (def.departSol != null && (now == null || clockAt(now, timeTuning).sol < def.departSol)) return false
  return ids.every((id) => missions.some((mission) => mission.id === id && mission.status === 'complete'))
}

/** Absolute game seconds at which `stop`'s departure sol begins, or null when it has none. */
export function departureOpensAt(stop: number, route: RoverRoute = roverRoute): number | null {
  const sol = route.stops[stop]?.departSol
  return sol == null ? null : (sol - 1) * timeTuning.solSeconds
}

/** Seconds of [start, start + duration] that fall inside a daily drive window. */
export function driveSecondsBetween(
  start: number,
  duration: number,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
): number {
  if (!(duration > 0)) return 0
  const end = start + duration
  const sol = config.solSeconds
  const open = tuning.driveStartHour * marsHourSeconds(config)
  const close = tuning.driveEndHour * marsHourSeconds(config)
  let total = 0
  for (let index = Math.floor(start / sol); index * sol + open < end; index += 1) {
    const from = Math.max(start, index * sol + open)
    const to = Math.min(end, index * sol + close)
    if (to > from) total += to - from
  }
  return total
}

/** Wall-clock seconds from `start` until `driveSeconds` of drive window have passed. */
export function wallSecondsToDrive(
  start: number,
  driveSeconds: number,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
): number {
  if (!(driveSeconds > 0)) return 0
  const sol = config.solSeconds
  const open = tuning.driveStartHour * marsHourSeconds(config)
  const close = tuning.driveEndHour * marsHourSeconds(config)
  let remaining = driveSeconds
  for (let index = Math.floor(start / sol); ; index += 1) {
    const from = Math.max(start, index * sol + open)
    const to = index * sol + close
    if (to <= from) continue
    if (to - from >= remaining) return from + remaining - start
    remaining -= to - from
  }
}

/** Metres either side of an arrival that count as being there. */
const arriveSlack = 1e-3

/**
 * Index of the next science stop not yet finished. Older saves have no count,
 * so every stop already behind the rover is taken as done.
 */
export function scienceIndex(rover: RoverState, route: RoverRoute = roverRoute): number {
  if (rover.science != null) return rover.science
  let index = 0
  while (index < route.science.length && route.science[index].distance < rover.distance - arriveSlack) index += 1
  return index
}

/** The science stop Percy is parked on and working at, or null while it drives or waits at a campaign stop. */
export function roverActivity(
  rover: RoverState,
  route: RoverRoute = roverRoute,
): { site: RoverScienceSite; worked: number } | null {
  const site = route.science[scienceIndex(rover, route)]
  if (!site || Math.abs(site.distance - rover.distance) > arriveSlack) return null
  return { site, worked: Math.min(site.seconds, rover.working ?? 0) }
}

/**
 * Advance the rover over [absSeconds, absSeconds + dt]. Only the part of that span
 * inside drive windows moves it, so a two-sol sleep and a 16 ms frame use the same rule.
 * `limit` is the farthest arc length it may reach (Ginny in the way); it never backs up.
 * It stops at each stop it reaches and waits there for the next departure. On the way
 * it parks at each science stop and works through its minutes before rolling on.
 */
export function stepRover(
  rover: RoverState,
  dt: number,
  absSeconds: number,
  canDepart: boolean,
  limit: number = Number.POSITIVE_INFINITY,
  route: RoverRoute = roverRoute,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
): { rover: RoverState; events: RoverEvent[] } {
  const last = route.stopDistances.length - 1
  if (!(dt > 0) || rover.stop >= last) return { rover, events: [] }
  const from = route.stopDistances[rover.stop]
  const target = route.stopDistances[rover.stop + 1]
  const underway = rover.distance > from + arriveSlack
  if (!underway && !canDepart) return { rover, events: [] }
  let budget = driveSecondsBetween(absSeconds, dt, tuning, config)
  if (budget <= 0) return { rover, events: [] }

  const events: RoverEvent[] = []
  let distance = rover.distance
  let science = scienceIndex(rover, route)
  let working = rover.working ?? 0
  let held = false
  while (budget > 1e-9) {
    const site = route.science[science]
    const siteAhead = site && site.distance < target - arriveSlack ? site : null
    if (siteAhead && siteAhead.distance < distance - arriveSlack) {
      // Behind the rover already: nothing to do there.
      science += 1
      working = 0
      continue
    }
    if (siteAhead && Math.abs(siteAhead.distance - distance) <= arriveSlack) {
      if (working <= 0) events.push({ kind: 'science', science: siteAhead.kind })
      const spend = Math.min(budget, siteAhead.seconds - working)
      working += spend
      budget -= spend
      if (working >= siteAhead.seconds - 1e-6) {
        events.push({ kind: 'science-done', science: siteAhead.kind })
        science += 1
        working = 0
      } else if (working <= 0) {
        // A zero-length stop; step past it.
        science += 1
      }
      continue
    }
    const goal = siteAhead ? siteAhead.distance : target
    const free = Math.min(distance + budget * tuning.speed, goal)
    const reached = Math.min(free, Math.max(limit, distance))
    budget -= Math.max(0, reached - distance) / tuning.speed
    distance = reached
    if (reached < free - 1e-9) {
      held = true
      break
    }
    if (!siteAhead) break
  }

  if (!underway && distance > from + arriveSlack) {
    events.unshift({ kind: 'depart', stop: rover.stop + 1, name: roverStopName(rover.stop + 1, route) })
  }
  if (held && !rover.held) events.unshift({ kind: 'yield' })
  if (distance >= target - arriveSlack) {
    events.push({ kind: 'arrive', stop: rover.stop + 1, name: roverStopName(rover.stop + 1, route) })
    return { rover: { distance: target, stop: rover.stop + 1, science }, events }
  }
  const next: RoverState = { distance, stop: rover.stop, science }
  if (working > 0) next.working = working
  if (held) next.held = true
  if (
    next.distance === rover.distance &&
    next.science === scienceIndex(rover, route) &&
    (next.working ?? 0) === (rover.working ?? 0) &&
    !!next.held === !!rover.held
  ) {
    return { rover, events }
  }
  return { rover: next, events }
}

/** The line the board shows for a rover event. Empty for ones not worth a notice. */
export function roverEventNotice(event: RoverEvent): string {
  if (event.kind === 'depart') return `Percy is driving to ${event.name}.`
  if (event.kind === 'arrive') return `Percy has reached ${event.name}.`
  if (event.kind === 'science') return roverScienceText[event.science].start
  if (event.kind === 'science-done') return ''
  // Finds carry their own text (finds.json); campaign.ts shows it.
  if (event.kind === 'find') return ''
  if (event.kind === 'parked') return 'Percy has parked for the sol.'
  return 'Percy is waiting for Ginny to clear its path.'
}

/**
 * Wall-clock seconds until the rover reaches its next stop, honouring drive windows.
 * Null when it is at the end, or parked and not yet cleared to leave.
 */
export function roverArrivalSeconds(
  rover: RoverState,
  absSeconds: number,
  canDepart: boolean,
  route: RoverRoute = roverRoute,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
): number | null {
  const last = route.stopDistances.length - 1
  if (rover.stop >= last) return null
  const underway = rover.distance > route.stopDistances[rover.stop] + arriveSlack
  if (!underway && !canDepart) return null
  const target = route.stopDistances[rover.stop + 1]
  const remaining = target - rover.distance
  let work = 0
  for (let index = scienceIndex(rover, route); index < route.science.length; index += 1) {
    const site = route.science[index]
    if (site.distance >= target - arriveSlack) break
    if (site.distance < rover.distance - arriveSlack) continue
    const atSite = Math.abs(site.distance - rover.distance) <= arriveSlack
    work += Math.max(0, site.seconds - (atSite ? (rover.working ?? 0) : 0))
  }
  return wallSecondsToDrive(absSeconds, remaining / tuning.speed + work, tuning, config)
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

function blendYaw(from: number, to: number, t: number): number {
  const s = Math.min(1, Math.max(0, t))
  return from + wrapAngle(to - from) * s * s * (3 - 2 * s)
}

/** Index of the leg containing arc length `s`. */
function legAt(route: RoverRoute, s: number): number {
  let lo = 0
  let hi = route.cumulative.length - 2
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (route.cumulative[mid] <= s) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** World pose along the route. Corners swing the heading over a few metres either side. */
export function roverPoseAt(distance: number, route: RoverRoute = roverRoute): RoverPose {
  const total = route.cumulative[route.cumulative.length - 1]
  const s = Math.min(total, Math.max(0, distance))
  const leg = legAt(route, s)
  const a = route.points[leg]
  const b = route.points[leg + 1]
  const span = route.cumulative[leg + 1] - route.cumulative[leg]
  const t = span > 0 ? (s - route.cumulative[leg]) / span : 0
  let yaw = route.headings[leg]
  const intoLeg = s - route.cumulative[leg]
  const startBlend = route.blends[leg]
  if (leg === 0 && intoLeg < startBlend) {
    yaw = blendYaw(route.startYaw, route.headings[0], intoLeg / startBlend)
  } else if (leg > 0 && intoLeg < startBlend) {
    yaw = blendYaw(route.headings[leg - 1], route.headings[leg], (intoLeg + startBlend) / (2 * startBlend))
  } else {
    const endBlend = route.blends[leg + 1]
    const toEnd = route.cumulative[leg + 1] - s
    if (endBlend > 0 && toEnd < endBlend) {
      yaw = blendYaw(route.headings[leg], route.headings[leg + 1], (endBlend - toEnd) / (2 * endBlend))
    }
  }
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw }
}

/** World pose of the rover: x east, z south, yaw for the model group. */
export function roverPose(rover: RoverState): RoverPose {
  return roverPoseAt(rover.distance)
}

/**
 * Sit the rover on the ground: height and tilt from four samples under the wheels.
 * The orientation is yaw first, then the tilt in the rover's own frame.
 */
export function roverGroundPose(
  pose: RoverPose,
  height: (x: number, z: number) => number,
  tuning: Pick<typeof roverTuning, 'footHalfLength' | 'footHalfWidth'> = roverTuning,
): { position: Vec3; orientation: Quat } {
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  // Local +x and +z in world, for rotation.y = yaw.
  const right = { x: cos, z: -sin }
  const back = { x: sin, z: cos }
  const L = tuning.footHalfLength
  const W = tuning.footHalfWidth
  const hBack = height(pose.x + back.x * L, pose.z + back.z * L)
  const hFront = height(pose.x - back.x * L, pose.z - back.z * L)
  const hRight = height(pose.x + right.x * W, pose.z + right.z * W)
  const hLeft = height(pose.x - right.x * W, pose.z - right.z * W)
  const slopeX = (hRight - hLeft) / (2 * W)
  const slopeZ = (hBack - hFront) / (2 * L)
  const n = { x: -slopeX, y: 1, z: -slopeZ }
  const len = Math.hypot(n.x, n.y, n.z)
  // Shortest arc from +y onto the local normal.
  const tilt = quatNormalize({ x: n.z / len, y: 0, z: -n.x / len, w: 1 + n.y / len })
  return {
    position: { x: pose.x, y: (hBack + hFront + hRight + hLeft) / 4, z: pose.z },
    orientation: quatMul(eulerToQuat(0, pose.yaw, 0), tilt),
  }
}

/**
 * Extra height a wheel rides up on at a ground point, metres: a rock under the
 * tyre. `forwardX`/`forwardZ` is the way the rover faces, for wheel width.
 */
export type WheelLift = (x: number, z: number, forwardX: number, forwardZ: number) => number

export type RoverSuspension = {
  position: Vec3
  orientation: Quat
  /** Per wheel, in roverWheels order: how far it sits above (+) or below the body's plane, metres. */
  wheelOffsets: number[]
}

/** How far the rocker-bogie lets one wheel ride above or below the others. */
const wheelTravel = { up: 0.3, down: 0.12 } as const

/**
 * Sit the rover on its six wheels. Each wheel's contact height is the ground plus
 * whatever rock it is climbing; the body takes the best-fit plane through them,
 * and the rocker-bogie soaks up the rest, which the scene shows as wheel travel.
 */
export function roverSuspensionPose(
  pose: RoverPose,
  height: (x: number, z: number) => number,
  lift: WheelLift = () => 0,
  wheels: readonly { x: number; z: number }[] = roverWheels,
): RoverSuspension {
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  const forwardX = -sin
  const forwardZ = -cos
  const contacts = wheels.map((wheel) => {
    const x = pose.x + wheel.x * cos + wheel.z * sin
    const z = pose.z - wheel.x * sin + wheel.z * cos
    return height(x, z) + Math.max(0, lift(x, z, forwardX, forwardZ))
  })
  const n = wheels.length
  const mx = wheels.reduce((sum, wheel) => sum + wheel.x, 0) / n
  const mz = wheels.reduce((sum, wheel) => sum + wheel.z, 0) / n
  const mh = contacts.reduce((sum, h) => sum + h, 0) / n
  let sxx = 0
  let szz = 0
  let sxz = 0
  let sxh = 0
  let szh = 0
  wheels.forEach((wheel, index) => {
    const dx = wheel.x - mx
    const dz = wheel.z - mz
    const dh = contacts[index] - mh
    sxx += dx * dx
    szz += dz * dz
    sxz += dx * dz
    sxh += dx * dh
    szh += dz * dh
  })
  const det = sxx * szz - sxz * sxz
  const slopeX = Math.abs(det) > 1e-9 ? (sxh * szz - szh * sxz) / det : 0
  const slopeZ = Math.abs(det) > 1e-9 ? (szh * sxx - sxh * sxz) / det : 0
  const base = mh - slopeX * mx - slopeZ * mz
  const normal = { x: -slopeX, y: 1, z: -slopeZ }
  const len = Math.hypot(normal.x, normal.y, normal.z)
  const tilt = quatNormalize({ x: normal.z / len, y: 0, z: -normal.x / len, w: 1 + normal.y / len })
  const wheelOffsets = wheels.map((wheel, index) => {
    const plane = base + slopeX * wheel.x + slopeZ * wheel.z
    return Math.min(wheelTravel.up, Math.max(-wheelTravel.down, contacts[index] - plane))
  })
  return {
    position: { x: pose.x, y: base, z: pose.z },
    orientation: quatMul(eulerToQuat(0, pose.yaw, 0), tilt),
    wheelOffsets,
  }
}

/**
 * How high a wheel of radius `wheelRadius` rides when its contact point is
 * `offset` metres from the edge of a rock top `top` metres high: on top, the full
 * height; off the edge, the circle of the tyre resting on the rock's corner.
 */
export function wheelOverRock(offset: number, top: number, wheelRadius: number): number {
  if (!(top > 0)) return 0
  if (offset <= 0) return top
  if (offset >= wheelRadius) return 0
  const drop = wheelRadius - Math.sqrt(wheelRadius * wheelRadius - offset * offset)
  return Math.max(0, top - drop)
}

/** Yaw change per metre along the route at `distance`, for steering the corner wheels. */
export function roverCurvature(distance: number, route: RoverRoute = roverRoute, span = 0.6): number {
  const a = roverPoseAt(distance - span, route).yaw
  const b = roverPoseAt(distance + span, route).yaw
  return wrapAngle(b - a) / (2 * span)
}

/**
 * Farthest arc length the rover may reach without driving into Ginny, or Infinity.
 * Ginny counts when it is low, within the track's width, and ahead of the rover's centre.
 */
export function yieldLimit(
  rover: RoverState,
  craft: CraftNearRover,
  route: RoverRoute = roverRoute,
  tuning: Pick<typeof roverTuning, 'yieldHalfWidth' | 'yieldGap' | 'yieldLookahead' | 'yieldMaxAgl'> = roverTuning,
): number {
  if (!(craft.agl <= tuning.yieldMaxAgl)) return Number.POSITIVE_INFINITY
  const s0 = rover.distance
  let limit = Number.POSITIVE_INFINITY
  for (let leg = legAt(route, s0); leg < route.points.length - 1; leg += 1) {
    const start = route.cumulative[leg]
    if (start > s0 + tuning.yieldLookahead) break
    const a = route.points[leg]
    const b = route.points[leg + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const lengthSq = dx * dx + dz * dz
    if (lengthSq <= 0) continue
    const t = Math.min(1, Math.max(0, ((craft.x - a.x) * dx + (craft.z - a.z) * dz) / lengthSq))
    const lateral = Math.hypot(a.x + dx * t - craft.x, a.z + dz * t - craft.z)
    const s = start + t * Math.sqrt(lengthSq)
    if (lateral > tuning.yieldHalfWidth || s <= s0 || s > s0 + tuning.yieldLookahead) continue
    limit = Math.min(limit, s - tuning.yieldGap)
  }
  return limit
}

/** Ginny's parked spot by the rover, the save point's restart position. */
export type SpawnPose = { x: number; z: number; yaw: number }

/** Worth saving again: Ginny moved or turned on the ground beside the rover. */
export function spawnMoved(saved: SpawnPose | null, now: SpawnPose): boolean {
  if (!saved) return true
  if (Math.hypot(saved.x - now.x, saved.z - now.z) > 0.3) return true
  return Math.abs(wrapAngle(saved.yaw - now.yaw)) > 0.1
}

/** How far out Ginny's feet reach from its centre, for resting it on uneven ground. */
const footReach = 0.45

/**
 * Where a restart puts Ginny: the saved spot on the ground, or the pad when there is none.
 * The height is the highest ground under the feet, so it settles down rather than up.
 */
export function spawnStart(
  spawn: SpawnPose | null,
  height: (x: number, z: number) => number,
): { position: Vec3; yaw: number } {
  if (!spawn) return { position: { x: 0, y: 0, z: 0 }, yaw: 0 }
  let ground = height(spawn.x, spawn.z)
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ground = Math.max(ground, height(spawn.x + dx * footReach, spawn.z + dz * footReach))
  }
  return { position: { x: spawn.x, y: ground, z: spawn.z }, yaw: spawn.yaw }
}

/** Seconds until the rover reaches its next stop, from campaign state. Null if it is not going anywhere. */
export function roverEta(campaign: {
  rover: RoverState
  missions: readonly { id: string; status: string }[]
  absSeconds: number
}): number | null {
  return roverArrivalSeconds(
    campaign.rover,
    campaign.absSeconds,
    departureReady(campaign.rover.stop, campaign.missions, campaign.absSeconds),
  )
}

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const

/**
 * "Rover 230 m SE" from Ginny's ground position, or '' when it is close enough to see.
 * North is -z, east is +x.
 */
export function roverHint(
  craftX: number,
  craftZ: number,
  rover: RoverState,
  beyond: number = roverTuning.hintBeyond,
): string {
  const pose = roverPose(rover)
  const dx = pose.x - craftX
  const dz = pose.z - craftZ
  const metres = Math.hypot(dx, dz)
  if (metres <= beyond) return ''
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI
  const sector = Math.round((((bearing % 360) + 360) % 360) / 45) % 8
  return `Percy ${Math.round(metres)} m ${compass[sector]}`
}

/**
 * Game seconds from `now` until Percy next stops driving: it reaches its next
 * stop or parks at its daily limit. Null when it is not going anywhere (held at
 * a stop by missions, or at the last stop). Used by the "until Percy parks" sleep.
 * Contract stub (Phase A): falls back to the arrival time at the next stop.
 */
export function roverParkEtaSeconds(campaign: {
  rover: RoverState
  missions: readonly { id: string; status: string }[]
  absSeconds: number
}): number | null {
  return roverEta(campaign)
}

/**
 * Whether Percy, which was `start` when a sleep began, has since stopped driving
 * for now: reached a stop or parked at its daily limit. Contract stub (Phase A):
 * a new stop counts.
 */
export function roverParkedSince(start: RoverState, now: RoverState, absSeconds: number): boolean {
  void absSeconds
  return now.stop !== start.stop
}
