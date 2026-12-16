/**
 * Briefing templates. Mission text in src/content/missions.json names places by
 * site id, and the distance and compass direction are worked out from the map, so
 * a briefing can never point the wrong way after a site or a stop moves.
 *
 *   {dist:site}      metres from the mission's stop (Percy's parking spot; the pad for stop 0)
 *   {dir:site}       compass direction from the stop: "north-west"
 *   {dist:a>b}       metres from site a to site b ("pad" and "stop" also work as a)
 *   {dir:a>b}        direction from a to b
 *
 * Distances read "65 metres"; under 200 m they round to 5 m, above to 10 m.
 */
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

export function roundMetres(metres: number): number {
  const step = metres < 200 ? 5 : 10
  return Math.max(step, Math.round(metres / step) * step)
}

function where(name: string, stop: number, label: string): P {
  if (name === 'pad') return { x: 0, z: 0 }
  if (name === 'stop') return stopPoint(stop)
  const site = siteById(name)
  if (!site) throw new Error(`${label}: briefing names unknown site "${name}"`)
  return site
}

/** Replaces every {dist:…} and {dir:…} in `text`. Throws on an unknown site. */
export function resolveBriefing(text: string, stop: number, label = 'briefing'): string {
  return text.replace(/\{(dist|dir):([a-z0-9-]+)(?:>([a-z0-9-]+))?\}/g, (_, kind: string, first: string, second?: string) => {
    const from = second ? where(first, stop, label) : stopPoint(stop)
    const to = where(second ?? first, stop, label)
    if (kind === 'dir') return compass(from, to)
    return `${roundMetres(Math.hypot(to.x - from.x, to.z - from.z))} metres`
  })
}
