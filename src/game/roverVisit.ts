/**
 * Percy coming over to Ginny (roverVisitTuning): parked near it while it waits for
 * her, it turns its nose to her and drives up to a set distance, so the arm and the
 * charge arm reach her from the front. Then it goes back to its route before driving
 * on. The visit is an offset from the route pose, so the route itself never changes.
 * Plain data in, plain data out, in real seconds.
 */

import { roverVisitTuning } from '../config/rover.ts'

type Pose = { x: number; z: number; yaw: number }

/** Offset from the route pose, world metres and radians, and whether Percy is moving it this tick. */
export type RoverVisit = { x: number; z: number; yaw: number; moving: boolean }

type VisitTuning = typeof roverVisitTuning

/** The route pose moved by the visit offset. */
export function withVisit(route: Pose, visit: RoverVisit | undefined): Pose {
  if (!visit) return route
  return { x: route.x + visit.x, z: route.z + visit.z, yaw: route.yaw + visit.yaw }
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

/** Same as headingYaw in rover.ts: the yaw that turns the model's nose (-z) onto (dx, dz). */
function noseYaw(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz)
}

/**
 * Where Percy wants to be: facing Ginny at `standoff`, kept within maxOffset of its
 * route, or back on the route when she is not there (`craft` null).
 */
export function visitGoal(
  route: Pose,
  current: Pose,
  craft: { x: number; z: number } | null,
  tuning: VisitTuning = roverVisitTuning,
): { goal: Pose; translateFirst: boolean } {
  if (!craft) return { goal: route, translateFirst: true }
  const dx = craft.x - current.x
  const dz = craft.z - current.z
  const distance = Math.hypot(dx, dz)
  if (distance < 1e-3) return { goal: current, translateFirst: true }
  let ox = craft.x - (dx / distance) * tuning.standoff - route.x
  let oz = craft.z - (dz / distance) * tuning.standoff - route.z
  const offset = Math.hypot(ox, oz)
  if (offset > tuning.maxOffset) {
    ox *= tuning.maxOffset / offset
    oz *= tuning.maxOffset / offset
  }
  // Too close to turn without sweeping her: back off along the line first, then turn.
  return {
    goal: { x: route.x + ox, z: route.z + oz, yaw: current.yaw + wrapAngle(noseYaw(dx, dz) - current.yaw) },
    translateFirst: distance < tuning.turnClear,
  }
}

/**
 * One tick of the visit. Going to Ginny it turns, then drives; coming back to the
 * route it drives back, then turns. Returns undefined once it is back on the route
 * with nowhere to go.
 */
export function stepVisit(
  visit: RoverVisit | undefined,
  route: Pose,
  craft: { x: number; z: number } | null,
  dt: number,
  tuning: VisitTuning = roverVisitTuning,
): RoverVisit | undefined {
  if (!visit && !craft) return undefined
  const current = withVisit(route, visit)
  const { goal, translateFirst } = visitGoal(route, current, craft, tuning)
  const gx = goal.x - current.x
  const gz = goal.z - current.z
  const gap = Math.hypot(gx, gz)
  const turn = wrapAngle(goal.yaw - current.yaw)
  // Settled, it only sets off again for a real change, so it does not fidget.
  const moving = visit?.moving ?? false
  const posDone = gap <= (moving ? tuning.doneMetres : tuning.startMetres)
  const turnDone = Math.abs(turn) <= (moving ? tuning.doneAngle : tuning.startAngle)
  let { x, z, yaw } = current
  let moved = false
  const drive = !posDone && (translateFirst || turnDone)
  if (drive && dt > 0) {
    const step = Math.min(gap, tuning.speed * dt * Math.max(0.2, Math.min(1, gap / tuning.easeMetres)))
    x += (gx / gap) * step
    z += (gz / gap) * step
    moved = true
  } else if (!turnDone && dt > 0) {
    const rate = tuning.turnRate * Math.max(0.2, Math.min(1, Math.abs(turn) / tuning.easeAngle))
    yaw += Math.sign(turn) * Math.min(Math.abs(turn), rate * dt)
    moved = true
  }
  const next = { x: x - route.x, z: z - route.z, yaw: wrapAngle(yaw - route.yaw), moving: moved }
  if (!craft && !moved && Math.hypot(next.x, next.z) <= tuning.doneMetres * 2 && Math.abs(next.yaw) <= tuning.doneAngle * 2) {
    return undefined
  }
  return next
}

