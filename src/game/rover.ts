/**
 * Percy (Perseverance) along its route. It rolls only inside the daytime drive
 * window, holds near the active mission's landmark, and paces by how far ahead
 * or behind that place it is. Everything here is plain data in, plain data out.
 */

import { plan } from '../config/map.ts'
import { areaName, holdOrder, percyHolds } from '../config/holds.ts'
import {
  roverDailyDrive,
  roverDailyMetres,
  roverDriveLine,
  roverExtraScienceStops,
  roverPaceTuning,
  roverScienceStops,
  roverScienceText,
  roverStops,
  roverTuning,
  type RoverScienceDef,
  type RoverScienceKind,
  type RoverStopDef,
} from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { siteById } from '../config/sites.ts'
import { urgentEvents, type UrgentEventDef } from '../config/urgent.ts'
import { clockAt, marsHourSeconds } from './time.ts'
import { roverPlacement, roverWheels } from '../config/tuning.ts'
import { eulerToQuat, quatMul, quatNormalize, quatToEuler, type Quat } from './quat.ts'
import { padSeat, type RoverBody } from './roverPad.ts'
import type { Vec3 } from './vec.ts'
import { withVisit, type RoverVisit } from './roverVisit.ts'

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
  /** Off its route to face Ginny parked near it (roverVisit.ts). It drives on only once this is gone. */
  visit?: RoverVisit
  /**
   * Stuck at an urgent event (src/config/urgent.ts): the find that stopped it. Percy does
   * not move, and every estimate says so, until the campaign clears it when the rescue is done.
   */
  stuck?: string
  /** Extra science stops finished so far, used when Percy is ahead of the hold. */
  extra?: number
}

/** An urgent event placed on the route: reaching it makes the find, and a rescue stops Percy there. */
export type RoverUrgentSite = { distance: number; find: string; stuck: boolean }

/** A science stop placed on the route. */
export type RoverScienceSite = {
  distance: number
  kind: RoverScienceKind
  /** Seconds parked here in all: the arm's work, then stowing it (roverTuning.stowSeconds). */
  seconds: number
  /** Seconds of that with the arm on the rock. The rest is the stow. */
  workSeconds: number
  /** What it turns up when the work finishes (finds.json id). */
  find?: string
  /** Worked at a campaign stop on arrival, on the wall clock (see RoverScienceDef). */
  onArrival?: boolean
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
  /** Science stops, sorted by arc length. Only onArrival ones sit on a campaign stop. */
  science: readonly RoverScienceSite[]
  /** Metres a sol Percy may drive on each leg (Infinity: no daily limit). */
  daily: readonly number[]
  /** Urgent events, sorted by arc length. */
  urgent: readonly RoverUrgentSite[]
  /** Extra science stops used only when Percy is ahead of the mission hold. */
  extraScience: readonly RoverScienceSite[]
}

export type RoverPace = 'ahead' | 'pace' | 'behind'
export type RoverScienceMode = 'more' | 'usual' | 'none'

/** Where Percy should be, and how it drives there. */
export type RoverDrivePlan = {
  holdAt: number
  /** A mandatory picture on the drive. Stop here until Ginny gets the shot. */
  waitAt?: number
  /** A timed hold out on the leg: Percy goes no further than this until the mission moves on. */
  stopAt?: number
  /**
   * Timed hold: absolute game seconds by which Percy should be at `holdAt`. Speed and
   * science follow it (timedPace), re-worked at every event so a sleep and many short frames agree.
   */
  deadline?: number
  /** Share of the timed speed to drive at: advanceRover slows Percy this way. */
  speedScale?: number
  /** Update pace even when one sleep crosses several speed bands. */
  trackPace?: boolean
  area: string
  stop: number
  missionId: string | null
  pace: RoverPace
  science: RoverScienceMode
  /** Game metres per game second. */
  speed: number
  canDepart: boolean
}

export type MissionHoldState = { id: string; status: string; availableAt?: number | null }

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
  /** Percy has reached a timed hold out on the leg and waits there for the mission. */
  | { kind: 'held' }

export type RoverPose = { x: number; z: number; yaw: number }

/** Where Ginny is, for the rover to stop short of it. `agl` is height above the ground. */
export type CraftNearRover = {
  x: number
  z: number
  agl: number
  /** Known to be standing (not flying), and not on Percy's pad: then nothing about her rides with Percy. */
  grounded?: boolean
  /** In a dust storm: how sheltered she is from it, 0 open .. 1 (storm.ts shelterAt). Left out, she is in the open. */
  shelter?: number
}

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
  dailyMetres: (leg: number, length: number) => number = () => Number.POSITIVE_INFINITY,
  stowSeconds = 0,
  urgentDefs: readonly UrgentEventDef[] = [],
  extraStops: readonly RoverScienceDef[] = [],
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
  const placeScience = (defs: readonly RoverScienceDef[]) =>
    defs
      .filter((def) => def.leg >= 0 && def.leg < stopDistances.length - 1)
      .map((def) => {
        const from = stopDistances[def.leg]
        const to = stopDistances[def.leg + 1]
        const at = def.onArrival ? 0 : Math.min(0.95, Math.max(0.05, def.at))
        const work = Math.max(0, def.minutes * 60)
        const site: RoverScienceSite = {
          distance: from + (to - from) * at,
          kind: def.kind,
          seconds: work > 0 ? work + stowSeconds : 0,
          workSeconds: work,
        }
        if (def.find) site.find = def.find
        if (def.onArrival) site.onArrival = true
        return site
      })
      // On a tie the stop's own work comes first.
      .sort((a, b) => a.distance - b.distance || Number(!!b.onArrival) - Number(!!a.onArrival))
  const science = placeScience(scienceStops)
  const extraScience = placeScience(extraStops)
  const daily = stopDistances.slice(1).map((to, leg) => dailyMetres(leg, to - stopDistances[leg]))
  const urgent = urgentDefs
    .filter((def) => def.leg >= 0 && def.leg < stopDistances.length - 1)
    .map((def) => ({ distance: driveDistance(def, points, cumulative, stopVertices), find: def.find, stuck: def.stuck === true }))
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
    daily,
    urgent,
    extraScience,
  }
}

/**
 * Arc length of an urgent event or a photo rendezvous: the point of its leg nearest its site, or its fraction
 * of the leg. Kept a little inside the leg, so it never lands on a stop.
 */
function driveDistance(def: Pick<UrgentEventDef, 'leg' | 'at' | 'site'>, points: readonly P[], cumulative: readonly number[], stopVertices: readonly number[]): number {
  const first = stopVertices[def.leg]
  const last = stopVertices[def.leg + 1]
  const from = cumulative[first]
  const to = cumulative[last]
  const inside = (s: number) => Math.min(to - 1, Math.max(from + 1, s))
  const site = def.site ? siteById(def.site) : undefined
  if (def.site && !site) throw new Error(`drive: unknown site "${def.site}"`)
  if (!site) return inside(from + (to - from) * Math.min(0.95, Math.max(0.05, def.at ?? 0.5)))
  let best = from
  let bestGap = Infinity
  for (let j = first; j < last; j += 1) {
    const a = points[j]
    const b = points[j + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const lengthSq = dx * dx + dz * dz
    const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((site.x - a.x) * dx + (site.z - a.z) * dz) / lengthSq)) : 0
    const gap = Math.hypot(a.x + dx * t - site.x, a.z + dz * t - site.z)
    if (gap < bestGap) {
      bestGap = gap
      best = cumulative[j] + t * Math.sqrt(lengthSq)
    }
  }
  return inside(best)
}

export const roverRoute: RoverRoute = buildRoverRoute(
  roverDriveLine,
  roverStops,
  roverPlacement.yaw,
  roverTuning.turnBlend,
  roverScienceStops,
  roverDailyMetres,
  roverTuning.stowSeconds,
  urgentEvents,
  roverExtraScienceStops,
)

export function initialRover(): RoverState {
  return { distance: 0, stop: 0 }
}

export function roverStopName(stop: number, route: RoverRoute = roverRoute): string {
  return route.stops[stop]?.name ?? ''
}

/**
 * The first unfinished job in chain order. A driving picture can be partway along a leg: Percy
 * waits short of its site, and rolls on to it while Ginny films (`filmed`), so the clip is of
 * Percy driving.
 */
export function currentHold(
  missions: readonly MissionHoldState[],
  route: RoverRoute = roverRoute,
  filmed = false,
): { stop: number; area: string; distance: number; missionId: string | null; waitAt?: number; stopAt?: number; timed?: boolean } {
  const states = new Map(missions.map(({ id, status }) => [id, status]))
  const last = route.stopDistances.length - 1
  for (const id of holdOrder) {
    const hold = percyHolds[id]
    const status = states.get(id) ?? 'locked'
    if (status === 'complete') continue
    const stop = Math.min(hold.stop, last)
    if (hold.required && hold.at != null && stop < last) {
      const distance = holdDistance(stop, hold.at, route)
      const out = { stop, area: hold.area, distance, missionId: id, timed: true }
      // Out on the leg Percy stops there; at the next stop it simply arrives.
      return distance < route.stopDistances[stop + 1] - arriveSlack ? { ...out, stopAt: distance } : out
    }
    if (hold.required) return { stop, area: hold.area, distance: route.stopDistances[stop], missionId: id }
    // A shot already taken cannot be missed while its file is on the way.
    if (status === 'locked' || status === 'captured' || stop >= last) continue
    if (!hold.rendezvous) {
      // The first driving picture starts at the pad. Linger if Ginny hasn't caught up yet.
      return { stop: stop + 1, area: areaName(stop + 1), distance: route.stopDistances[stop], missionId: id }
    }
    const site = hold.rendezvous
    const there = driveDistance({ site, leg: stop }, route.points, route.cumulative, route.stopVertices)
    const distance = filmed ? there : Math.max(route.stopDistances[stop], there - roverTuning.photoWaitMetres)
    return { stop, area: siteById(site)!.label, distance, waitAt: distance, missionId: id }
  }
  return { stop: last, area: areaName(last), distance: route.stopDistances[last], missionId: null }
}

/** Arc length of a timed hold: `at` along leg `stop` as a fraction, or the leg's nearest point to a site. */
export function holdDistance(stop: number, at: number | string, route: RoverRoute = roverRoute): number {
  const from = route.stopDistances[stop]
  const to = route.stopDistances[Math.min(stop + 1, route.stopDistances.length - 1)]
  if (typeof at === 'string') return driveDistance({ site: at, leg: stop }, route.points, route.cumulative, route.stopVertices)
  return from + (to - from) * Math.min(1, Math.max(0, at))
}

/** Seconds of science stops Percy will work before `upTo`, from cursors `science` and `extra`. */
function scienceAhead(route: RoverRoute, from: number, upTo: number, science: number, extra: number, working: number) {
  let finds = 0
  let usual = 0
  let more = 0
  for (const site of route.science.slice(science)) {
    if (site.distance >= upTo - arriveSlack) break
    if (site.distance < from - arriveSlack || site.onArrival) continue
    const left = Math.abs(site.distance - from) <= arriveSlack ? Math.max(0, site.seconds - working) : site.seconds
    if (site.find) finds += left
    else usual += left
  }
  for (const site of (route.extraScience ?? []).slice(extra)) {
    if (site.distance >= upTo - arriveSlack) break
    if (site.distance < from - arriveSlack) continue
    more += site.seconds
  }
  return { finds, usual, more }
}

/**
 * A timed hold's pace (docs/percy.md): the speed that reaches `holdAt` by the
 * deadline, counting drive-window time only and the science it will stop for on
 * the way, clamped to roverPaceTuning's range. Needing too much, it is behind and
 * drives through ordinary science; with time to spare, ahead, it takes the extra
 * stops too. Driving at this speed keeps it the same, so it holds between events.
 */
export function timedPace(
  distance: number,
  clock: number,
  holdAt: number,
  deadline: number,
  route: RoverRoute = roverRoute,
  cursors: { science: number; extra: number; working: number } = { science: 0, extra: 0, working: 0 },
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
): { pace: RoverPace; science: RoverScienceMode; speed: number } {
  const rate = timeTuning.clockRate
  const min = roverPaceTuning.timedMinSpeed / rate
  const max = roverPaceTuning.timedMaxSpeed / rate
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const gap = holdAt - distance
  if (gap <= arriveSlack) return { pace: 'pace', science: 'usual', speed: roverTuning.speed }
  const time = driveSecondsBetween(clock, Math.max(0, deadline - clock), tuning, config)
  const ahead = scienceAhead(route, distance, holdAt, cursors.science, cursors.extra, cursors.working)
  const usual = time - ahead.finds - ahead.usual
  if (usual > 0 && gap / usual <= roverPaceTuning.timedBehindAbove / rate) {
    const speed = gap / usual
    const more = usual - ahead.more
    if (speed < min && more > 0) return { pace: 'ahead', science: 'more', speed: clamp(gap / more) }
    return { pace: 'pace', science: 'usual', speed: clamp(speed) }
  }
  const left = time - ahead.finds
  return { pace: 'behind', science: 'none', speed: left > 0 ? clamp(gap / left) : max }
}

/** How far Percy is from the hold: ahead, on pace, or behind. */
export function roverPaceOf(distance: number, holdAt: number): RoverPace {
  const gap = holdAt - distance
  if (gap > roverPaceTuning.onPaceMetres) return 'behind'
  if (gap < -roverPaceTuning.onPaceMetres) return 'ahead'
  return 'pace'
}

function scienceModeOf(pace: RoverPace): RoverScienceMode {
  if (pace === 'ahead') return 'more'
  if (pace === 'behind') return 'none'
  return 'usual'
}

function screenSpeed(pace: RoverPace): number {
  if (pace === 'ahead') return roverPaceTuning.aheadSpeed
  if (pace === 'behind') return roverPaceTuning.behindSpeed
  return roverTuning.speed * timeTuning.clockRate
}

/**
 * Drive plan from the campaign: hold place, pace, science rate and whether
 * Percy may leave. Used by the campaign stepper and the sleep prompt.
 */
export function roverDrivePlan(
  rover: RoverState,
  missions: readonly MissionHoldState[],
  now?: number,
  route: RoverRoute = roverRoute,
  filmed = false,
): RoverDrivePlan {
  const hold = currentHold(missions, route, filmed)
  const state = missions.find((mission) => mission.id === hold.missionId)
  const status = state?.status
  const waiting = status === 'available' || status === 'active' || status === 'captured'
  // Behind only when the mission is already waiting and Percy is still short of
  // the hold: waiting on Percy is the worst case. Ordinary drives to a hold
  // whose mission is not open yet stay on pace, with the usual science stops.
  let pace = roverPaceOf(rover.distance, hold.distance)
  // The next mission waits on Percy reaching its stop, so nothing else is open: hurry there.
  const hurry = !waiting && hold.missionId != null && hold.stop > rover.stop
  if (hurry) pace = 'behind'
  else if (pace === 'behind' && !waiting) pace = 'pace'
  const def = route.stops[rover.stop]
  const solOk = def?.departSol == null || (now != null && clockAt(now, timeTuning).sol >= def.departSol)
  const destination = hold.waitAt ?? (hold.timed ? hold.distance : route.stopDistances[hold.stop])
  const canDepart = solOk && !rover.stuck && rover.stop < route.stops.length - 1 && rover.distance < destination - arriveSlack
  if (hold.timed) {
    // Timed: aim to reach the hold as the mission's expected minutes run out. Not
    // open yet, it cruises on pace, or hurries when the mission waits on Percy reaching its stop.
    const minutes = hold.missionId ? percyHolds[hold.missionId].minutes : 0
    const opened = state?.availableAt
    // The expected minutes count drive-window time only: a night on the board does not use them up.
    let deadline: number | undefined
    if (waiting && opened != null && now != null) {
      const used = driveSecondsBetween(opened, Math.max(0, now - opened))
      const budget = minutes * roverPaceTuning.timedLead * 60 * timeTuning.clockRate
      deadline = now + wallSecondsToDrive(now, Math.max(0, budget - used))
    }
    const pace: RoverPace = hurry ? 'behind' : 'pace'
    const timed: RoverDrivePlan = {
      holdAt: hold.distance,
      area: hold.area,
      stop: hold.stop,
      missionId: hold.missionId,
      pace,
      science: scienceModeOf(pace),
      speed: (hurry ? roverPaceTuning.timedMaxSpeed / timeTuning.clockRate : roverTuning.speed),
      canDepart,
    }
    if (hold.stopAt != null) timed.stopAt = hold.stopAt
    if (deadline != null && now != null) {
      timed.deadline = deadline
      const at = timedPace(rover.distance, now, hold.distance, deadline, route, {
        science: scienceIndex(rover, route), extra: extraIndex(rover, route), working: rover.working ?? 0,
      })
      timed.pace = at.pace
      timed.science = at.science
      timed.speed = at.speed
    }
    return timed
  }
  return {
    holdAt: hold.distance,
    waitAt: hold.waitAt,
    trackPace: waiting,
    area: hold.area,
    stop: hold.stop,
    missionId: hold.missionId,
    pace,
    science: scienceModeOf(pace),
    speed: (hurry ? roverPaceTuning.timedMaxSpeed : screenSpeed(pace)) / timeTuning.clockRate,
    canDepart,
  }
}

function defaultPlan(
  rover: RoverState,
  canDepart: boolean,
  route: RoverRoute,
  tuning: DriveTuning,
): RoverDrivePlan {
  const last = route.stopDistances.length - 1
  const next = Math.min(last, rover.stop + 1)
  return {
    holdAt: route.stopDistances[next] ?? rover.distance,
    area: areaName(next) || roverStopName(next, route),
    stop: next,
    missionId: null,
    pace: 'pace',
    science: 'usual',
    speed: tuning.speed,
    canDepart,
  }
}

/**
 * True once the current mission no longer needs Percy at this stop and, for a
 * stop with a departure sol, that sol has come. `now` is absolute game seconds;
 * left out, a departure sol is never met. A short test list still honours
 * `departAfter` when it is the only gate those fixtures set.
 */
export function departureReady(
  stop: number,
  missions: readonly { id: string; status: string }[],
  now?: number,
  route: RoverRoute = roverRoute,
): boolean {
  const def = route.stops[stop]
  if (!def || stop >= route.stops.length - 1) return false
  if (def.departSol != null && (now == null || clockAt(now, timeTuning).sol < def.departSol)) return false
  // Custom test routes keep the old list gate.
  if (route !== roverRoute && def.departAfter) {
    return def.departAfter.every((id) => missions.some((mission) => mission.id === id && mission.status === 'complete'))
  }
  if (route !== roverRoute && def.departAfter == null) return false
  return roverDrivePlan({ distance: route.stopDistances[stop], stop }, missions, now, route).canDepart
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

/** Index of the next extra science stop not yet finished. */
export function extraIndex(rover: RoverState, route: RoverRoute = roverRoute): number {
  const extras = route.extraScience ?? []
  if (rover.extra != null) return rover.extra
  let index = 0
  while (index < extras.length && extras[index].distance < rover.distance - arriveSlack) index += 1
  return index
}

/**
 * The science stop Percy is parked on, whether its arm is still on the rock or
 * already folding away, or null while it drives or waits at a campaign stop.
 */
export function roverAtScience(
  rover: RoverState,
  route: RoverRoute = roverRoute,
): { site: RoverScienceSite; worked: number; stowing: boolean } | null {
  let site = route.science[scienceIndex(rover, route)]
  if (!site || Math.abs(site.distance - rover.distance) > arriveSlack) {
    // An extra rock is only a stop while the arm is actually working there.
    if (!rover.working) return null
    site = route.extraScience[extraIndex(rover, route)]
    if (!site || Math.abs(site.distance - rover.distance) > arriveSlack) return null
  }
  const worked = Math.min(site.seconds, rover.working ?? 0)
  return { site, worked, stowing: worked >= site.workSeconds }
}

/** The science stop Percy is working at with its arm on the rock, or null (driving, waiting, or stowing the arm). */
export function roverActivity(
  rover: RoverState,
  route: RoverRoute = roverRoute,
): { site: RoverScienceSite; worked: number } | null {
  const at = roverAtScience(rover, route)
  if (!at || at.stowing) return null
  return { site: at.site, worked: at.worked }
}

/**
 * Drive-window seconds until Percy next has its arm on a rock, 0 while it does,
 * or null when no science stop is coming before it next parks for good (held at
 * a stop by missions, or none left on the leg). For the board's "Percy at work" line.
 */
export function roverScienceEta(
  rover: RoverState,
  absSeconds: number,
  canDepart: boolean,
  route: RoverRoute = roverRoute,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
  plan?: RoverDrivePlan,
): { seconds: number; workLeft: number } | null {
  const now = roverActivity(rover, route)
  if (now) return { seconds: 0, workLeft: Math.max(0, now.site.workSeconds - now.worked) }
  const run = simulateRover(rover, absSeconds, estimateSols * config.solSeconds, canDepart, Infinity, route, tuning, config, plan)
  const start = run.events.find((timed) => timed.event.kind === 'science')
  if (!start || start.event.kind !== 'science') return null
  const kind = start.event.science
  const site = [...route.science.slice(scienceIndex(rover, route)), ...route.extraScience.slice(extraIndex(rover, route))]
    .find((item) => item.kind === kind)
  return { seconds: start.at - absSeconds, workLeft: site?.workSeconds ?? 0 }
}

type TimedEvent = { event: RoverEvent; at: number }

/** Sol number (as clockAt counts them, from 1) of drive window `index`. */
function windowSol(index: number): number {
  return index + 1
}

/**
 * The day's driving cap: the arc length Percy parks at today, or Infinity when
 * it may finish the leg. `drivenToday` is metres already driven this sol on this leg.
 */
function dailyCap(distance: number, target: number, drivenToday: number, daily: number): number {
  if (!Number.isFinite(daily)) return Number.POSITIVE_INFINITY
  const left = Math.max(0, daily - drivenToday)
  if (target - distance <= left + daily * roverDailyDrive.finishSlack + arriveSlack) return Number.POSITIVE_INFINITY
  return distance + left
}

/**
 * The drive over [start, start + dt], with each event's time. Shared by stepRover
 * and the estimates, so they cannot disagree. Stops on reaching the next stop
 * (after working any onArrival science there).
 */
function simulateRover(
  rover: RoverState,
  start: number,
  dt: number,
  canDepart: boolean,
  limit: number,
  route: RoverRoute,
  tuning: DriveTuning,
  config: SolConfig,
  plan?: RoverDrivePlan,
): { rover: RoverState; events: TimedEvent[] } {
  const drive = plan ?? defaultPlan(rover, canDepart, route, tuning)
  const last = route.stopDistances.length - 1
  if (!(dt > 0) || rover.stop >= last || rover.stuck) return { rover, events: [] }
  const end = start + dt
  const events: TimedEvent[] = []
  let stop = rover.stop
  let distance = rover.distance
  let science = scienceIndex(rover, route)
  let extra = extraIndex(rover, route)
  let working = rover.working ?? 0
  let driveSol = rover.driveSol
  let driven = rover.driven ?? 0
  let held = false
  let stuck: string | undefined
  let t = start
  const from = route.stopDistances[stop]
  const target = route.stopDistances[stop + 1]
  const daily = route.daily[stop] ?? Number.POSITIVE_INFINITY
  const underway = distance > from + arriveSlack
  const waitAt = drive.waitAt ?? Infinity
  if (waitAt <= distance) return { rover, events: [] }
  const stopAt = drive.stopAt ?? Infinity
  if (stopAt <= distance + arriveSlack) return { rover, events: [] }
  const leave = plan ? drive.canDepart : canDepart

  const finishSite = (site: RoverScienceSite, at: number) => {
    events.push({ event: { kind: 'science-done', science: site.kind }, at })
    if (site.find) events.push({ event: { kind: 'find', id: site.find }, at })
    science += 1
    working = 0
  }

  /** Work the stop's own (onArrival) science from t, on the wall clock. True while some is left. */
  const workAtStop = (): boolean => {
    for (;;) {
      const site = route.science[science]
      if (!site || !site.onArrival || Math.abs(site.distance - distance) > arriveSlack) return false
      if (working <= 0 && site.seconds > 0) {
        if (t >= end) return true
        events.push({ event: { kind: 'science', science: site.kind }, at: t })
      }
      const spend = Math.max(0, Math.min(end - t, site.seconds - working))
      working += spend
      t += spend
      if (working >= site.seconds - 1e-6) finishSite(site, t)
      else return true
    }
  }

  let arrived = false
  if (!underway && (workAtStop() || !leave)) {
    // Still busy at the stop, or held there by its missions.
  } else {
    const sol = config.solSeconds
    const open = tuning.driveStartHour * marsHourSeconds(config)
    const close = tuning.driveEndHour * marsHourSeconds(config)
    let departed = underway
    windows: for (let index = Math.floor(t / sol); index * sol + open < end; index += 1) {
      const windowFrom = Math.max(t, index * sol + open)
      const windowTo = Math.min(end, index * sol + close)
      if (windowTo <= windowFrom) continue
      const today = windowSol(index)
      // Leaving a stop starts a fresh plan; otherwise the count carries within its sol.
      let drivenToday = departed && driveSol === today ? driven : 0
      let budget = windowTo - windowFrom
      let clock = windowFrom
      let parkedToday = false
      while (budget > 1e-9) {
        // A long wait must make the same decisions as many short frames.
        const band = roverPaceTuning.onPaceMetres
        const timed = drive.deadline != null
          ? timedPace(distance, clock, drive.holdAt, drive.deadline, route, { science, extra, working }, tuning, config)
          : null
        const pace = timed ? timed.pace : drive.trackPace ? roverPaceOf(distance + 1e-8, drive.holdAt) : drive.pace
        // A slowed rover (advanceRover's `pace`) scales the plan's speed; keep that share.
        const speed = timed ? timed.speed * (drive.speedScale ?? 1)
          : drive.speed * screenSpeed(pace) / screenSpeed(drive.pace)
        const mode = timed ? timed.science : scienceModeOf(pace)
        const changeAt = timed || !drive.trackPace || pace === 'ahead' ? Infinity
          : drive.holdAt + (pace === 'behind' ? -band : band)
        const cap = dailyCap(distance, target, drivenToday, daily)
        if (cap <= distance + 1e-9) {
          parkedToday = true
          break
        }
        const site = route.science[science]
        const siteAhead = site && site.distance < target - arriveSlack ? site : null
        if (siteAhead && siteAhead.distance < distance - arriveSlack) {
          // Behind the rover already: nothing to do there.
          science += 1
          working = 0
          continue
        }
        if (
          siteAhead &&
          mode === 'none' &&
          !working &&
          !siteAhead.find &&
          !siteAhead.onArrival &&
          Math.abs(siteAhead.distance - distance) <= arriveSlack
        ) {
          // Behind the hold: drive through ordinary science, still stopping for finds.
          science += 1
          working = 0
          continue
        }
        if (siteAhead && Math.abs(siteAhead.distance - distance) <= arriveSlack) {
          if (working <= 0 && siteAhead.seconds > 0) {
            events.push({ event: { kind: 'science', science: siteAhead.kind }, at: clock })
          }
          const spend = Math.min(budget, siteAhead.seconds - working)
          working += spend
          budget -= spend
          clock += spend
          if (working >= siteAhead.seconds - 1e-6) finishSite(siteAhead, clock)
          continue
        }
        const extras = route.extraScience ?? []
        const extraSite = mode === 'more' || working > 0 ? extras[extra] : null
        const extraAhead = extraSite && extraSite.distance < target - arriveSlack ? extraSite : null
        if (extraAhead && extraAhead.distance < distance - arriveSlack) {
          extra += 1
          continue
        }
        if (extraAhead && Math.abs(extraAhead.distance - distance) <= arriveSlack) {
          if (working <= 0 && extraAhead.seconds > 0) {
            events.push({ event: { kind: 'science', science: extraAhead.kind }, at: clock })
          }
          const spend = Math.min(budget, extraAhead.seconds - working)
          working += spend
          budget -= spend
          clock += spend
          if (working >= extraAhead.seconds - 1e-6) {
            events.push({ event: { kind: 'science-done', science: extraAhead.kind }, at: clock })
            extra += 1
            working = 0
          }
          continue
        }
        // Easing to a stop (advanceRover's `pace`), the time left can buy less road than the
        // distance can hold. Nothing would move and the time would never run out: call it spent.
        if (!(distance + budget * speed > distance)) break
        // An urgent event ahead on the leg: reaching it makes its find, and a rescue stops Percy there.
        const urgent = route.urgent.find((item) => item.distance > distance && item.distance < target - arriveSlack)
        // Even a skipped rock advances the science cursor. Driving past it in one
        // large step would also miss a later find on the same leg.
        const goal = Math.min(target, siteAhead?.distance ?? Infinity, extraAhead?.distance ?? Infinity,
          urgent?.distance ?? Infinity, changeAt, waitAt, stopAt)
        const free = Math.min(distance + budget * speed, goal, cap)
        const reached = Math.min(free, Math.max(limit, distance))
        const moved = Math.max(0, reached - distance)
        if (moved > 0) {
          if (!departed) {
            departed = true
            drivenToday = 0
            events.push({ event: { kind: 'depart', stop: stop + 1, name: drive.area || roverStopName(stop + 1, route) }, at: clock })
          }
          drivenToday += moved
          driven = drivenToday
          driveSol = today
        }
        budget -= moved / speed
        clock += moved / speed
        distance = reached
        if (reached < free - 1e-9) {
          held = true
          break windows
        }
        if (urgent && reached >= urgent.distance) {
          events.push({ event: { kind: 'find', id: urgent.find }, at: clock })
          if (urgent.stuck) {
            stuck = urgent.find
            if (reached >= waitAt) events.push({ event: { kind: 'arrive', stop, name: drive.area }, at: clock })
            break windows
          }
          continue
        }
        if (reached >= waitAt) {
          events.push({ event: { kind: 'arrive', stop, name: drive.area }, at: clock })
          break windows
        }
        if (reached >= stopAt - arriveSlack) {
          distance = stopAt
          events.push({ event: { kind: 'held' }, at: clock })
          break windows
        }
        if (reached >= cap - 1e-9 && cap < goal) {
          events.push({ event: { kind: 'parked' }, at: clock })
          parkedToday = true
          break
        }
        if (reached >= target - arriveSlack) break
      }
      if (distance >= target - arriveSlack) {
        arrived = true
        t = clock
        break
      }
      // The window closes with Percy out on the leg: it parks for the night.
      const closesAt = index * sol + close
      if (departed && !parkedToday && closesAt <= end) events.push({ event: { kind: 'parked' }, at: closesAt })
    }
  }

  if (held && !rover.held) events.unshift({ event: { kind: 'yield' }, at: start })
  if (arrived) {
    events.push({ event: { kind: 'arrive', stop: stop + 1, name: roverStopName(stop + 1, route) }, at: t })
    stop += 1
    distance = target
    working = 0
    workAtStop()
    const next: RoverState = { distance, stop, science }
    if (working > 0) next.working = working
    if (extra > 0) next.extra = extra
    return { rover: next, events }
  }
  const next: RoverState = { distance, stop, science }
  if (working > 0) next.working = working
  if (extra > 0) next.extra = extra
  if (held) next.held = true
  if (stuck) next.stuck = stuck
  if (driveSol != null) {
    next.driveSol = driveSol
    next.driven = driven
  }
  if (
    next.distance === rover.distance &&
    next.science === scienceIndex(rover, route) &&
    (next.extra ?? 0) === extraIndex(rover, route) &&
    (next.working ?? 0) === (rover.working ?? 0) &&
    !!next.held === !!rover.held &&
    next.stuck === rover.stuck &&
    next.driveSol === rover.driveSol &&
    (next.driven ?? 0) === (rover.driven ?? 0)
  ) {
    return { rover, events }
  }
  return { rover: next, events }
}

/**
 * Advance the rover over [absSeconds, absSeconds + dt]. Only the part of that span
 * inside drive windows moves it, so a two-sol sleep and a 16 ms frame use the same rule.
 * `limit` is the farthest arc length it may reach (Ginny in the way); it never backs up.
 * It stops at each stop it reaches and waits there for the next departure. On the way
 * it parks at each science stop and works through its minutes before rolling on, and
 * parks for the sol at its leg's daily limit (route.daily), going on at the next window.
 * A science stop with a find emits {kind:'find'} when its work finishes, however long the step.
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
  plan?: RoverDrivePlan,
): { rover: RoverState; events: RoverEvent[] } {
  const result = simulateRover(rover, absSeconds, dt, canDepart, limit, route, tuning, config, plan)
  return { rover: result.rover, events: result.events.map((timed) => timed.event) }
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
  if (event.kind === 'held') return ''
  return 'Percy is waiting for Ginny to clear the path.'
}

/** How far ahead the estimates look, in sols. Longer than any leg takes. */
const estimateSols = 60

/**
 * Wall-clock seconds until the rover reaches its next stop, honouring drive windows
 * and the daily drive. Null when it is at the end, or parked and not yet cleared to leave.
 */
export function roverArrivalSeconds(
  rover: RoverState,
  absSeconds: number,
  canDepart: boolean,
  route: RoverRoute = roverRoute,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
  plan?: RoverDrivePlan,
): number | null {
  const last = route.stopDistances.length - 1
  if (rover.stop >= last) return null
  const underway = rover.distance > route.stopDistances[rover.stop] + arriveSlack
  const leave = plan ? plan.canDepart : canDepart
  if (!underway && !leave) return null
  const run = simulateRover(rover, absSeconds, estimateSols * config.solSeconds, canDepart, Infinity, route, tuning, config, plan)
  const arrive = run.events.find((timed) => timed.event.kind === 'arrive')
  return arrive ? arrive.at - absSeconds : null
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

/** World pose of the rover: x east, z south, yaw for the model group. Includes any visit to Ginny off the route. */
export function roverPose(rover: RoverState): RoverPose {
  return withVisit(roverPoseAt(rover.distance), rover.visit)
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

type Footprint = { side: number; front: number; back: number }

/** Metres from a ground point to Percy's outline at `pose`; 0 under or on it. */
export function roverGap(pose: RoverPose, x: number, z: number, outline: Footprint = roverTuning.footprint): number {
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  const dx = x - pose.x
  const dz = z - pose.z
  const side = Math.abs(dx * cos - dz * sin) - outline.side
  const back = dx * sin + dz * cos
  const along = back > 0 ? back - outline.back : -back - outline.front
  return Math.hypot(Math.max(0, side), Math.max(0, along))
}

type YieldTuning = Pick<typeof roverTuning, 'yieldHalfWidth' | 'yieldGap' | 'yieldLookahead' | 'yieldMaxAgl'> &
  Partial<Pick<typeof roverTuning, 'yieldOnBody'>>

/** Metres between the places along the track that yieldLimit tries Percy's outline at. */
const sweepStep = 0.25

/**
 * Farthest arc length the rover may reach without driving into Ginny, or Infinity.
 * Ginny counts when she is low and in its way: within the track's width ahead of the
 * rover's centre, or anywhere its outline would swing into her as it turns. On its pad
 * (or right over it) she never is; under it or standing on its deck beside the pad, it
 * stays where it is. `reach` is how far it could drive this step: a sleep covers more
 * ground in a frame than it usually looks ahead.
 */
export function yieldLimit(
  rover: RoverState,
  craft: CraftNearRover,
  route: RoverRoute = roverRoute,
  tuning: YieldTuning = roverTuning,
  reach = 0,
): number {
  if (!(craft.agl <= tuning.yieldMaxAgl)) return Number.POSITIVE_INFINITY
  const s0 = rover.distance
  const lookahead = Math.max(tuning.yieldLookahead, reach + tuning.yieldGap)
  const centre = roverPoseAt(s0, route)
  const away = Math.hypot(craft.x - centre.x, craft.z - centre.z)
  if (away > lookahead + tuning.yieldGap) return Number.POSITIVE_INFINITY
  const gapNow = roverGap(centre, craft.x, craft.z)
  const standing = craft.grounded === true || craft.agl < roverTuning.yieldOnBodyMinAgl
  if (standing && gapNow === 0) return s0
  // On its deck pad, or right over it: she rides with it. Near a corner she would
  // otherwise land on the next leg's start, ahead of it.
  if (!standing && away < (tuning.yieldOnBody ?? roverTuning.yieldOnBody)) return Number.POSITIVE_INFINITY
  let limit = Number.POSITIVE_INFINITY
  for (let leg = legAt(route, s0); leg < route.points.length - 1; leg += 1) {
    const start = route.cumulative[leg]
    if (start > s0 + lookahead) break
    const a = route.points[leg]
    const b = route.points[leg + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const lengthSq = dx * dx + dz * dz
    if (lengthSq <= 0) continue
    const t = Math.min(1, Math.max(0, ((craft.x - a.x) * dx + (craft.z - a.z) * dz) / lengthSq))
    const lateral = Math.hypot(a.x + dx * t - craft.x, a.z + dz * t - craft.z)
    const s = start + t * Math.sqrt(lengthSq)
    if (lateral > tuning.yieldHalfWidth || s <= s0 || s > s0 + lookahead) continue
    limit = Math.min(limit, s - tuning.yieldGap)
  }
  // Turning, its corners reach out past the track. Beside it, already close, it may
  // drive on as long as that brings it no nearer.
  const allowed = Math.min(roverTuning.yieldClear, gapNow) - 1e-3
  const end = Math.min(route.cumulative[route.cumulative.length - 1], limit, s0 + Math.max(roverTuning.yieldSweep, reach))
  for (let s = s0 + sweepStep; s < end + sweepStep; s += sweepStep) {
    if (roverGap(roverPoseAt(s, route), craft.x, craft.z) < allowed) return Math.min(limit, s - sweepStep)
  }
  return limit
}

/**
 * Ginny's parked spot, the restart position. `padYaw` (her heading less Percy's) means
 * she sat on Percy's deck pad, and goes back onto it wherever Percy is then. `y` is the
 * height of her feet: on a rock, or on the plain over the lava tube, the ground's own height
 * is not where she stood. Older saves leave it out.
 */
export type SpawnPose = { x: number; z: number; yaw: number; padYaw?: number; y?: number }

/** A stored spot with anything in it that is not a number left out; null when that leaves no place. */
export function soundSpawn(spawn: SpawnPose | null | undefined): SpawnPose | null {
  if (!spawn || ![spawn.x, spawn.z, spawn.yaw].every(Number.isFinite)) return null
  const { x, z, yaw, padYaw, y } = spawn
  return {
    x,
    z,
    yaw,
    ...(padYaw != null && Number.isFinite(padYaw) ? { padYaw } : {}),
    ...(y != null && Number.isFinite(y) ? { y } : {}),
  }
}

/** Worth saving again: Ginny moved or turned on the ground, or got on or off Percy's pad. */
export function spawnMoved(saved: SpawnPose | null, now: SpawnPose): boolean {
  if (!saved) return true
  if ((saved.padYaw == null) !== (now.padYaw == null)) return true
  // Riding on the pad she moves with Percy; only a turn on the pad is a new spot.
  if (saved.padYaw != null && now.padYaw != null) return Math.abs(wrapAngle(saved.padYaw - now.padYaw)) > 0.1
  if (Math.hypot(saved.x - now.x, saved.z - now.z) > 0.3) return true
  if (saved.y != null && now.y != null && Math.abs(saved.y - now.y) > 0.3) return true
  return Math.abs(wrapAngle(saved.yaw - now.yaw)) > 0.1
}

/** How far out Ginny's feet reach from its centre, for resting it on uneven ground. */
const footReach = 0.45

/**
 * Where Ginny is put: on Percy's deck pad when the spot was on it (`padYaw`),
 * wherever Percy is now; otherwise her saved spot on the ground. A new game
 * (no spot) starts on the landing pad beside Percy.
 * The height is the highest ground under the feet, so it settles down rather than up.
 * It knows nothing of what is in the way there now: safeSpawn (unstick.ts) checks that.
 */
export function spawnStart(
  spawn: SpawnPose | null,
  height: (x: number, z: number) => number,
  /** Percy's body now: a spot on its pad (padYaw) is put back on the pad wherever it is. */
  rover?: RoverBody,
): { position: Vec3; yaw: number } {
  if (spawn?.padYaw != null && rover) {
    const seat = padSeat(rover, spawn.padYaw)
    return { position: seat.position, yaw: quatToEuler(seat.orientation).yaw }
  }
  if (!spawn) {
    // A new game: on the ground beside Percy, nose (and onboard camera) toward it,
    // so Check on Percy can be shot without taking off. Stopped rotors cannot turn her.
    const percy = roverPoseAt(0)
    return { position: groundUnder(0, 0, height), yaw: Math.atan2(-percy.x, -percy.z) }
  }
  return { position: groundUnder(spawn.x, spawn.z, height), yaw: spawn.yaw }
}

function groundUnder(x: number, z: number, height: (x: number, z: number) => number): Vec3 {
  let ground = height(x, z)
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ground = Math.max(ground, height(x + dx * footReach, z + dz * footReach))
  }
  return { x, y: ground, z }
}

/** Seconds until the rover reaches its next stop, from campaign state. Null if it is not going anywhere. */
export function roverEta(campaign: {
  rover: RoverState
  missions: readonly { id: string; status: string }[]
  absSeconds: number
}): number | null {
  const plan = roverDrivePlan(campaign.rover, campaign.missions, campaign.absSeconds)
  return roverArrivalSeconds(
    campaign.rover,
    campaign.absSeconds,
    plan.canDepart,
    roverRoute,
    roverTuning,
    timeTuning,
    plan,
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
 * When Percy next stops driving from `absSeconds`: it reaches its next stop
 * (`arrives`), parks at its daily limit, or parks as the drive window closes.
 * Null when it is not going anywhere (held at a stop by missions, or at the last stop).
 * If it is parked for the sol already, this is its next park, after it drives again.
 */
export function roverNextPark(
  rover: RoverState,
  absSeconds: number,
  canDepart: boolean,
  route: RoverRoute = roverRoute,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
  plan?: RoverDrivePlan,
): { seconds: number; arrives: boolean; stop: number; area: string } | null {
  const last = route.stopDistances.length - 1
  if (rover.stop >= last) return null
  const underway = rover.distance > route.stopDistances[rover.stop] + arriveSlack
  const leave = plan ? plan.canDepart : canDepart
  if (!underway && !leave) return null
  const run = simulateRover(rover, absSeconds, estimateSols * config.solSeconds, canDepart, Infinity, route, tuning, config, plan)
  const park = run.events.find((timed) => timed.event.kind === 'arrive' || timed.event.kind === 'parked' || timed.event.kind === 'held')
  if (!park) return null
  const arrives = park.event.kind === 'arrive'
  const stop = park.event.kind === 'arrive' ? park.event.stop : rover.stop
  // Reaching a stop names it; a photo site or a parking place names the plan's area.
  const area = arrives && stop > rover.stop ? areaName(stop) || roverStopName(stop, route) : plan?.area || areaName(stop) || roverStopName(stop, route)
  return { seconds: park.at - absSeconds, arrives, stop, area }
}

/**
 * True when Percy has used up its daily drive for the sol at `absSeconds` and is
 * parked short of its next stop until the next drive window.
 */
export function roverParkedForSol(
  rover: RoverState,
  absSeconds: number,
  route: RoverRoute = roverRoute,
  config: SolConfig = timeTuning,
): boolean {
  const last = route.stopDistances.length - 1
  if (rover.stop >= last || rover.driveSol == null) return false
  if (rover.driveSol !== Math.floor(absSeconds / config.solSeconds) + 1) return false
  const target = route.stopDistances[rover.stop + 1]
  const daily = route.daily[rover.stop] ?? Number.POSITIVE_INFINITY
  return dailyCap(rover.distance, target, rover.driven ?? 0, daily) <= rover.distance + 1e-9
}

/**
 * Game seconds from `now` until Percy next stops driving: it reaches its next
 * stop or parks (daily limit, or the drive window closing). Null when it is not
 * going anywhere (held at a stop by missions, or at the last stop). Used by the
 * "until Percy parks" sleep.
 */
export function roverParkEtaSeconds(campaign: {
  rover: RoverState
  missions: readonly { id: string; status: string }[]
  absSeconds: number
}): number | null {
  const plan = roverDrivePlan(campaign.rover, campaign.missions, campaign.absSeconds)
  return roverNextPark(campaign.rover, campaign.absSeconds, plan.canDepart, roverRoute, roverTuning, timeTuning, plan)?.seconds ?? null
}

/**
 * Whether Percy, which was `start` when a sleep began, has since driven and then
 * stopped driving for now: reached a stop, parked at its daily limit, or parked
 * for the night as the drive window closed. Consistent with roverNextPark.
 */
export function roverParkedSince(
  start: RoverState,
  now: RoverState,
  absSeconds: number,
  route: RoverRoute = roverRoute,
  tuning: DriveTuning = roverTuning,
  config: SolConfig = timeTuning,
): boolean {
  if (now.stop !== start.stop) return true
  if (!(now.distance > start.distance + arriveSlack)) return false
  if (roverParkedForSol(now, absSeconds, route, config)) return true
  const hour = (((absSeconds % config.solSeconds) + config.solSeconds) % config.solSeconds) / marsHourSeconds(config)
  return hour >= tuning.driveEndHour || hour < tuning.driveStartHour
}
