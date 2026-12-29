/**
 * Briefing templates. Mission text in src/content/missions.json names places by
 * site id, and the distance and compass direction are worked out from the map, so
 * a briefing can never point the wrong way after a site or a stop moves.
 *
 *   {dist:site}      metres from where Percy waits for the mission: its stop (the pad for
 *                    stop 0), or its `holdAt` along the next leg (holdPoint in config/holds.ts)
 *   {dir:site}       compass direction from there: "north-west"
 *   {dist:a>b}       metres from site a to site b ("pad", "stop" and "percy", where Percy
 *                    waits, also work as a or b)
 *   {dir:a>b}        direction from a to b
 *
 * `{devil}` is not filled in here: the dust devil moves (devilBriefing in dustDevil.ts).
 *
 * Distances are coarse: nearest 100 m above 300 m, nearest 50 m from
 * 50–300 m, and `<50 metres` inside 50 m. Direction is an eight-point compass word.
 */
import { holdPoint } from '../config/holds.ts'
import { plan, routeStops } from '../config/map.ts'
import { siteById } from '../config/sites.ts'

type P = { x: number; z: number }

const points = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const
export type Compass = (typeof points)[number]

/** World x/z of campaign stop `stop`: the pad for 0, else its route vertex. */
export function stopPoint(stop: number): P {
  if (stop <= 0) return { x: 0, z: 0 }
  const entry = routeStops[stop - 1]
  if (!entry) throw new Error(`no stop ${stop}`)
  return plan(entry.at)
}

/** Eight-point compass direction from a to b. World z is south. */
export function compass(a: P, b: P): Compass {
  const east = b.x - a.x
  const north = a.z - b.z
  const bearing = (Math.atan2(east, north) + 2 * Math.PI) % (2 * Math.PI)
  return points[Math.round(bearing / (Math.PI / 4)) % 8]
}

/**
 * Coarse mission distance: nearest 100 m above 300 m, nearest 50 m from 50–300 m,
 * or null inside 50 m (shown as `<50`).
 */
export function roundMissionMetres(metres: number): number | null {
  if (metres < 50) return null
  if (metres <= 300) return Math.max(50, Math.round(metres / 50) * 50)
  return Math.round(metres / 100) * 100
}

/**
 * The same steps for a live reading, which keeps counting on the way in: nearest 5 m from
 * 25–50 m, and null only inside 25 m (shown as `<25 m`).
 */
export function roundLiveMetres(metres: number): number | null {
  if (metres < 25) return null
  return roundMissionMetres(metres) ?? Math.round(metres / 5) * 5
}

/** Briefing `{dist}` text: `<50 metres`, `50 metres`, `400 metres`. */
export function formatBriefingDist(metres: number): string {
  const rounded = roundMissionMetres(metres)
  return rounded == null ? '<50 metres' : `${rounded} metres`
}

function where(name: string, stop: number, label: string, holdAt?: number | string): P {
  if (name === 'pad') return { x: 0, z: 0 }
  if (name === 'stop') return stopPoint(stop)
  if (name === 'percy') return holdPoint(stop, holdAt)
  const site = siteById(name)
  if (!site) throw new Error(`${label}: briefing names unknown site "${name}"`)
  return site
}

/** Replaces every {dist:…} and {dir:…} in `text`. Throws on an unknown site. */
export function resolveBriefing(text: string, stop: number, label = 'briefing', holdAt?: number | string): string {
  return text.replace(/\{(dist|dir):([a-z0-9-]+)(?:>([a-z0-9-]+))?\}/g, (_, kind: string, first: string, second?: string) => {
    const from = second ? where(first, stop, label, holdAt) : holdPoint(stop, holdAt)
    const to = where(second ?? first, stop, label, holdAt)
    if (kind === 'dir') return compass(from, to)
    return formatBriefingDist(Math.hypot(to.x - from.x, to.z - from.z))
  })
}
