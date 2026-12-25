/**
 * Percy's suspension. On each side a rocker arm turns about a pivot on the body: the front
 * wheel is at one end, and at the other a bogie turns about its own pivot between the
 * middle and rear wheels. Given how far each wheel sits off the body's plane, this finds
 * the two angles that put every wheel on its ground. Pure numbers; roverChassis.ts draws it.
 */
export type RockerBogieShape = {
  /** Pivots and wheel hubs along the body (z toward the nose) and up, metres. */
  rocker: { y: number; z: number }
  bogie: { y: number; z: number }
  hubY: number
  front: number
  middle: number
  rear: number
}

/** One side's pose. Angles in radians, plus lifts the end toward the nose. */
export type RockerBogiePose = {
  rocker: number
  /** The bogie's angle to the body (not to the rocker). */
  bogie: number
  /** How far the rocker's pivot rides above its place on the body, metres: what the two angles cannot take up. */
  lift: number
}

/** Farthest either arm swings, radians. */
const maxSwing = 0.45

function swing(rise: number, run: number): number {
  return Math.asin(Math.max(-Math.sin(maxSwing), Math.min(Math.sin(maxSwing), rise / run)))
}

/** Height a point `z` ahead of and `y` above a pivot gains when the arm swings by `angle`. */
function gain(y: number, z: number, angle: number): number {
  return z * Math.sin(angle) - y * (1 - Math.cos(angle))
}

/** Solve one side for its wheels' offsets off the body's plane, metres. Writes `out`. */
export function solveRockerBogie(
  shape: RockerBogieShape,
  front: number,
  middle: number,
  rear: number,
  out: RockerBogiePose,
): RockerBogiePose {
  const { rocker, bogie } = shape
  // The hubs hang below the pivots, so a swing lifts them a little more than the lever
  // says. A few passes take that out.
  let f = front
  let m = middle
  let r = rear
  for (let pass = 0; pass < 3; pass += 1) {
    out.bogie = swing(m - r, shape.middle - shape.rear)
    const pivot = m - Math.sin(out.bogie) * (shape.middle - bogie.z)
    out.rocker = swing(f - pivot, shape.front - bogie.z)
    out.lift = pivot + Math.sin(out.rocker) * (rocker.z - bogie.z)
    f += front - hubHeight(shape, out, 'front')
    m += middle - hubHeight(shape, out, 'middle')
    r += rear - hubHeight(shape, out, 'rear')
  }
  return out
}

/** How far a wheel hub is off its rest height in a pose, metres. */
export function hubHeight(shape: RockerBogieShape, pose: RockerBogiePose, wheel: 'front' | 'middle' | 'rear'): number {
  const { rocker, bogie, hubY } = shape
  if (wheel === 'front') return pose.lift + gain(hubY - rocker.y, shape.front - rocker.z, pose.rocker)
  const pivot = pose.lift + gain(bogie.y - rocker.y, bogie.z - rocker.z, pose.rocker)
  return pivot + gain(hubY - bogie.y, shape[wheel] - bogie.z, pose.bogie)
}

/**
 * How far a wheel rolls per metre the body drives, on a track that bends by `curvature`
 * (yaw per metre): the wheels on the outside of a bend go farther. `x` is to the right and
 * `fromMiddle` ahead of the middle axle, metres.
 */
export function wheelTravelShare(x: number, fromMiddle: number, curvature: number): number {
  return Math.hypot(1 + curvature * x, curvature * fromMiddle)
}

/**
 * A stuck wheel's try at getting out, `seconds` into the cycle: the drive comes on, the
 * wheel slips round, and it gives up for a while. `slip` is the wheel's speed as a share of
 * its full slip, `heave` how hard the body leans on it, -1..1.
 */
export function stuckTry(seconds: number, cycle: { every: number; on: number; ramp: number }): { slip: number; heave: number } {
  const t = ((seconds % cycle.every) + cycle.every) % cycle.every
  const slip = t >= cycle.on ? 0 : Math.min(ease(t / cycle.ramp), ease((cycle.on - t) / cycle.ramp))
  return { slip, heave: slip * Math.sin((t / cycle.on) * Math.PI * 5) }
}

function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
