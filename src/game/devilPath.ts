/**
 * The line the dust devil takes over the ground (src/config/urgent.ts). It is fixed by the map,
 * like Percy's: when its mission opens only says when it sets off. So the dark track it leaves
 * can lie in the terrain's vertices from the start (siteGround.ts), and the shader uncovers it.
 */
import { dustDevilTuning } from '../config/urgent.ts'
import { roverPoseAt, roverRoute, type RoverRoute } from './rover.ts'
import { noise1 } from './wind.ts'

type Tuning = typeof dustDevilTuning
type Point = { x: number; z: number }

/** Metres between the points of its path, about. */
const step = 2

let walked: { tuning: Tuning; points: { ahead: number; left: number }[] } | null = null

/**
 * Its path in Percy's frame at the event point, in even steps. It is walked a step at a time with
 * a heading that drifts (`wander`), until it is as far off as it has to go, and then turned
 * and sized to end in the right place.
 */
function walk(tuning: Tuning): { ahead: number; left: number }[] {
  if (walked?.tuning === tuning) return walked.points
  const { from, to, wander } = tuning
  const goal = Math.hypot(to.ahead - from.ahead, to.left - from.left)
  const steps = [{ x: 0, z: 0 }]
  let end = steps[0]
  // Many times the straight way there, in case a tuning has it going in circles.
  for (let i = 0; Math.hypot(end.x, end.z) < goal && i * step < goal * 20; i += 1) {
    // Each kind of turn reads its own stretch of the noise.
    const heading = wander.turns.reduce((sum, { by, metres }, k) => sum + by * noise1((i * step + 500 * k) / metres, wander.seed + k), 0)
    end = { x: end.x + Math.cos(heading) * step, z: end.z + Math.sin(heading) * step }
    steps.push(end)
  }
  const reached = end.x * end.x + end.z * end.z || 1
  const ahead = to.ahead - from.ahead
  const left = to.left - from.left
  const along = (ahead * end.x + left * end.z) / reached
  const across = (left * end.x - ahead * end.z) / reached
  const points = steps.map(({ x, z }) => ({ ahead: from.ahead + x * along - z * across, left: from.left + x * across + z * along }))
  walked = { tuning, points }
  return points
}

/** Where it is after share `t` of its life, 0..1, or null when the route has no such event. x is east, z is south. */
export function devilPathAt(t: number, route: RoverRoute = roverRoute, tuning: Tuning = dustDevilTuning): (Point & { toward: Point }) | null {
  const site = route.urgent.find((item) => item.find === tuning.find)
  if (!site) return null
  const { x, z, yaw } = roverPoseAt(site.distance, route)
  const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) }
  const leftward = { x: -Math.cos(yaw), z: Math.sin(yaw) }
  const points = walk(tuning)
  const at = Math.min(1, Math.max(0, t)) * (points.length - 1)
  const i = Math.max(0, Math.min(Math.floor(at), points.length - 2))
  const a = points[i]
  const b = points[i + 1] ?? a
  const ahead = a.ahead + (b.ahead - a.ahead) * (at - i)
  const left = a.left + (b.left - a.left) * (at - i)
  const along = tuning.to.ahead - tuning.from.ahead
  const across = tuning.to.left - tuning.from.left
  const length = Math.hypot(along, across) || 1
  return {
    x: x + forward.x * ahead + leftward.x * left,
    z: z + forward.z * ahead + leftward.z * left,
    toward: {
      x: (forward.x * along + leftward.x * across) / length,
      z: (forward.z * along + leftward.z * across) / length,
    },
  }
}

let compiled: { points: Point[]; along: number[] } | null = null

/** Its whole line, in even shares of its life, and the metres travelled by each point. Empty with no event on the route. */
export function devilLine(): { points: readonly { x: number; z: number }[]; along: readonly number[] } {
  if (compiled) return compiled
  const count = walk(dustDevilTuning).length - 1
  const points = Array.from({ length: count + 1 }, (_, i) => devilPathAt(i / count)).flatMap((at) => (at ? [{ x: at.x, z: at.z }] : []))
  const along = [0]
  for (let i = 1; i < points.length; i += 1) along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
  compiled = { points, along }
  return compiled
}

/** Metres it has travelled after share `t` of its life: how much of its track there is. */
export function devilTravelled(t: number): number {
  const { along } = devilLine()
  const at = Math.min(1, Math.max(0, t)) * (along.length - 1)
  const i = Math.min(Math.floor(at), along.length - 2)
  return i < 0 ? 0 : along[i] + (along[i + 1] - along[i]) * (at - i)
}
