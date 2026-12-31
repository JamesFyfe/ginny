/** Percy parks by the current mission. Driving pictures have a rendezvous along the route. */
import content from '../content/missions.json' with { type: 'json' }
import { plan, roverRoutePlan, routeStops, type PlanPoint } from './map.ts'
import { siteById } from './sites.ts'

export type PercyHold = {
  area: string
  stop: number
  /** The mission holds Percy at its starting area until complete. */
  required: boolean
  /** A drive that should pause for Ginny's photo before it reaches the next area. */
  rendezvous?: string
  canyon?: 'mouth' | 'rim'
  /**
   * Where along the leg from `stop` toward `stop + 1` Percy waits for this mission
   * (`holdAt` in missions.json): a fraction of the leg, or a site id (the leg's
   * nearest point to it). Unset: Percy holds at `stop` itself. A mission with it
   * is timed: Percy drives there over about `minutes` (docs/percy.md).
   */
  at?: number | string
  /** Real minutes the mission is expected to take: `minutes` in missions.json, else missionMinutes(). */
  minutes: number
}

/** Expected real minutes for a mission with no `minutes` of its own: a base, a share per shot, more for a sample. */
export const missionMinutesTuning = { base: 1.5, perShot: 1, sample: 1.5 } as const

export function missionMinutes(shots: number, sample: boolean): number {
  const t = missionMinutesTuning
  return t.base + t.perShot * shots + (sample ? t.sample : 0)
}

/** Each stop's area as it reads in a sentence, by stop number. */
export const holdAreas: readonly string[] = [
  'the landing pad',
  'the flats',
  'the hills',
  'the crater rim',
  'the lake shore',
  'the delta',
  'the canyon mouth',
  'the canyon rim',
  'the hot springs',
  'the lava tube',
  'the foothills',
]

export function areaName(stop: number): string {
  return holdAreas[stop] ?? ''
}

export const canyonFloorMissions = [
  'the-canyon-mouth', 'the-river-layer-by-layer', 'white-veins', 'the-rock-tower',
  'out-of-the-sun', 'a-night-in-the-canyon', 'the-dry-waterfall',
]

/** Mission data owns both chain order and departure gates. Urgent events have their own triggers. */
export const holdOrder = content.filter((mission) => !mission.urgent).map((mission) => mission.id)
export const percyHolds: Readonly<Record<string, PercyHold>> = Object.fromEntries(
  content.map((mission) => {
    const stop = mission.stop
    const required = !mission.urgent && mission.percyHold !== false
    const raw = mission as { holdAt?: number | string; minutes?: number; sample?: unknown }
    const minutes = raw.minutes ?? missionMinutes(mission.shots.length, raw.sample != null)
    const at = raw.holdAt
    // A hold out on the leg is named for where Percy is heading.
    const area = at != null && at !== 0 ? areaName(stop + 1) : areaName(stop)
    const hold: PercyHold = { area, stop, required, minutes }
    if (at != null) hold.at = at
    if (canyonFloorMissions.includes(mission.id)) hold.canyon = stop === 6 ? 'mouth' : 'rim'
    if (!required && !mission.urgent) {
      const photo = mission.shots.find((shot) => 'frame' in shot && shot.frame === 'rover' && 'site' in shot && shot.site !== 'rover')
      if (photo && 'site' in photo && photo.site) hold.rendezvous = photo.site
    }
    return [mission.id, hold]
  }),
)

export function holdForMission(id: string): PercyHold | undefined {
  return percyHolds[id]
}

/** Plan points of each stop on the map route: the pad, then routeStops. */
function stopIndices(): number[] {
  const out = [0]
  for (const stop of routeStops) {
    const index = roverRoutePlan.findIndex((point, i) => i > out[out.length - 1] && point[0] === stop.at[0] && point[1] === stop.at[1])
    out.push(index)
  }
  return out
}

/**
 * World x/z where Percy waits for a mission: its stop, or `at` along the next leg
 * of the map route. Briefings measure "of Percy" from here (src/game/briefing.ts).
 * The rover's own route starts at its parked spot, a few metres off the pad; this
 * uses the map route, which is the same past the pad.
 */
export function holdPoint(stop: number, at?: number | string): { x: number; z: number } {
  const stops = stopIndices()
  const first = stops[stop] ?? 0
  if (at == null || stop >= stops.length - 1) return plan(roverRoutePlan[first])
  const last = stops[stop + 1]
  const points = roverRoutePlan.slice(first, last + 1).map((point: PlanPoint) => plan(point))
  if (typeof at === 'string') {
    const site = siteById(at)
    if (!site) throw new Error(`holdAt: unknown site "${at}"`)
    let best = points[0]
    let gap = Infinity
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]
      const b = points[i]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const t = Math.min(1, Math.max(0, ((site.x - a.x) * dx + (site.z - a.z) * dz) / (dx * dx + dz * dz)))
      const p = { x: a.x + dx * t, z: a.z + dz * t }
      const d = Math.hypot(p.x - site.x, p.z - site.z)
      if (d < gap) {
        gap = d
        best = p
      }
    }
    return best
  }
  const lengths = points.slice(1).map((b, i) => Math.hypot(b.x - points[i].x, b.z - points[i].z))
  let left = Math.min(1, Math.max(0, at)) * lengths.reduce((sum, length) => sum + length, 0)
  for (let i = 0; i < lengths.length; i += 1) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] > 0 ? Math.min(1, left / lengths[i]) : 0
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, z: points[i].z + (points[i + 1].z - points[i].z) * t }
    }
    left -= lengths[i]
  }
  return points[points.length - 1]
}
