/**
 * The line the dust devil takes over the ground (src/config/urgent.ts). It is fixed by the map,
 * like Percy's: when its mission opens only says when it sets off. So the dark track it leaves
 * can lie in the terrain's vertices from the start (siteGround.ts), and the shader uncovers it.
 */
import { dustDevilTuning } from '../config/urgent.ts'
import { roverPoseAt, roverRoute, type RoverRoute } from './rover.ts'

type Tuning = typeof dustDevilTuning

/** Where it is after share `t` of its life, 0..1, or null when the route has no such event. x is east, z is south. */
export function devilPathAt(t: number, route: RoverRoute = roverRoute, tuning: Tuning = dustDevilTuning): { x: number; z: number; toward: { x: number; z: number } } | null {
  const site = route.urgent.find((item) => item.find === tuning.find)
  if (!site) return null
  // In Percy's frame at the event point.
  const { x, z, yaw } = roverPoseAt(site.distance, route)
  const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) }
  const leftward = { x: -Math.cos(yaw), z: Math.sin(yaw) }
  const along = tuning.to.ahead - tuning.from.ahead
  const across = tuning.to.left - tuning.from.left
  const length = Math.hypot(along, across) || 1
  // Wanders either side of its straight path.
  const ahead = tuning.from.ahead + along * t + Math.sin(t * tuning.wanders * Math.PI * 2) * tuning.wander
  const left = tuning.from.left + across * t
  return {
    x: x + forward.x * ahead + leftward.x * left,
    z: z + forward.z * ahead + leftward.z * left,
    toward: {
      x: (forward.x * along + leftward.x * across) / length,
      z: (forward.z * along + leftward.z * across) / length,
    },
  }
}

/** Metres between the points the track is drawn through, about. */
const step = 2

let compiled: { points: { x: number; z: number }[]; along: number[] } | null = null

/** Its whole line, in even shares of its life, and the metres travelled by each point. Empty with no event on the route. */
export function devilLine(): { points: readonly { x: number; z: number }[]; along: readonly number[] } {
  if (compiled) return compiled
  const sample = (count: number) => {
    const points = Array.from({ length: count + 1 }, (_, i) => devilPathAt(i / count)).flatMap((at) => (at ? [{ x: at.x, z: at.z }] : []))
    const along = [0]
    for (let i = 1; i < points.length; i += 1) along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
    return { points, along }
  }
  const rough = sample(100)
  compiled = sample(Math.ceil(rough.along[rough.along.length - 1] / step))
  return compiled
}

/** Metres it has travelled after share `t` of its life: how much of its track there is. */
export function devilTravelled(t: number): number {
  const { along } = devilLine()
  const at = Math.min(1, Math.max(0, t)) * (along.length - 1)
  const i = Math.min(Math.floor(at), along.length - 2)
  return i < 0 ? 0 : along[i] + (along[i + 1] - along[i]) * (at - i)
}
