/**
 * One smooth move for Percy's arm: every joint turns at once, from where it is to where it
 * is wanted, along a curve in joint space that keeps the links off Percy, its mast and head,
 * the open pad and Ginny. Pure maths in the rover's frame (x right, y up, z back), so tests
 * can check a move without the model.
 */
import { armPenetration, capsuleDistance, penetration, type ArmObstacles, type Capsule, type Vec } from './armClearance.ts'

/** Shoulder turn, shoulder lift, elbow and wrist. The turret only twists the tool, so it moves nothing here. */
export const armPathJoints = 4

/** The arm as it is stowed: each joint's pivot and the axis it turns about, and the middle of the turret. */
export type ArmChain = {
  pivots: readonly Vec[]
  axes: readonly Vec[]
  tool: Vec
  radii: { shoulder: number; upper: number; forearm: number; turret: number }
  /** Joint limits, radians from the stowed pose. The elbow's have it open one way only, off the shoulder. */
  limits: readonly (readonly [number, number])[]
}

/** Joint angles from the stowed pose, radians. */
export type ArmAngles = readonly number[]

/** A cubic curve through joint space: start, two control points, end. */
export type ArmPath = { points: readonly ArmAngles[]; /** Radians the busiest joint turns over the whole of it. */ length: number }

type Matrix = number[]

/** Rotation by `angle` about `axis` through `pivot`, after `m`, as a 3×4 row-major matrix. */
function turned(m: Matrix, pivot: Vec, axis: Vec, angle: number): Matrix {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const k = 1 - c
  const { x, y, z } = axis
  const r = [
    c + x * x * k, x * y * k - z * s, x * z * k + y * s,
    y * x * k + z * s, c + y * y * k, y * z * k - x * s,
    z * x * k - y * s, z * y * k + x * s, c + z * z * k,
  ]
  const tx = pivot.x - (r[0] * pivot.x + r[1] * pivot.y + r[2] * pivot.z)
  const ty = pivot.y - (r[3] * pivot.x + r[4] * pivot.y + r[5] * pivot.z)
  const tz = pivot.z - (r[6] * pivot.x + r[7] * pivot.y + r[8] * pivot.z)
  const out: Matrix = []
  for (let row = 0; row < 3; row += 1) {
    const a = m[row * 4]
    const b = m[row * 4 + 1]
    const d = m[row * 4 + 2]
    out.push(
      a * r[0] + b * r[3] + d * r[6],
      a * r[1] + b * r[4] + d * r[7],
      a * r[2] + b * r[5] + d * r[8],
      a * tx + b * ty + d * tz + m[row * 4 + 3],
    )
  }
  return out
}

function placed(m: Matrix, p: Vec): Vec {
  return {
    x: m[0] * p.x + m[1] * p.y + m[2] * p.z + m[3],
    y: m[4] * p.x + m[5] * p.y + m[6] * p.z + m[7],
    z: m[8] * p.x + m[9] * p.y + m[10] * p.z + m[11],
  }
}

/** Where the shoulder, upper, elbow and wrist pivots and the turret's middle are at these angles. */
export function armPoints(chain: ArmChain, angles: ArmAngles): Vec[] {
  let m: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
  const out: Vec[] = []
  for (let joint = 0; joint < armPathJoints; joint += 1) {
    out.push(placed(m, chain.pivots[joint]))
    m = turned(m, chain.pivots[joint], chain.axes[joint], angles[joint])
  }
  out.push(placed(m, chain.tool))
  return out
}

/** How far each link cuts into the obstacles and the links beyond its neighbour at these angles, metres. */
function linkOverlaps(chain: ArmChain, angles: ArmAngles, obstacles: ArmObstacles): number[] {
  const [shoulder, upper, elbow, wrist, tool] = armPoints(chain, angles)
  const { radii } = chain
  const links: Capsule[] = [
    { a: shoulder, b: upper, r: radii.shoulder },
    { a: upper, b: elbow, r: radii.upper },
    { a: elbow, b: wrist, r: radii.forearm },
    { a: wrist, b: tool, r: radii.turret },
  ]
  return links.map((link, i) =>
    links.slice(i + 2).reduce((sum, other) => sum + penetration(capsuleDistance(link, other)), armPenetration([link], obstacles)),
  )
}

/** The same for the whole arm, metres summed. */
export function armOverlap(chain: ArmChain, angles: ArmAngles, obstacles: ArmObstacles): number {
  return linkOverlaps(chain, angles, obstacles).reduce((sum, link) => sum + link, 0)
}

/** A point on the path, `t` 0..1. */
export function armPathAt(path: { points: readonly ArmAngles[] }, t: number): number[] {
  const [a, b, c, d] = path.points
  const u = 1 - t
  return a.map((v, i) => u * u * u * v + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i])
}

const samples = 24
/** Radians of extra travel one metre of overlap, held for the whole path, is worth avoiding. */
const overlapCost = 220
/** Small cost for what the other joints turn, so none of them wanders. */
const idleCost = 0.12

function measure(points: readonly ArmAngles[]): { busiest: number; total: number } {
  let busiest = 0
  let total = 0
  let last = points[0]
  for (let k = 1; k <= samples; k += 1) {
    const next = armPathAt({ points }, k / samples)
    let most = 0
    for (let i = 0; i < next.length; i += 1) {
      const step = Math.abs(next[i] - last[i])
      most = Math.max(most, step)
      total += step
    }
    busiest += most
    last = next
  }
  return { busiest, total }
}

/** Sample numbers spread out first and filled in after, so a bad path is dropped early. */
const order = Array.from({ length: samples - 1 }, (_, k) => k + 1).sort((a, b) => (((a * 7) % samples) - ((b * 7) % samples)))

/**
 * Mean overlap along the path, metres, or Infinity once it costs more than `enough`. The end
 * poses may touch something (the stow rests on the body, a job reaches under the rotors), so
 * near each end only what is worse than that counts, link by link: the turret resting on the
 * body is no reason to let the upper arm through it.
 */
function overlapAlong(chain: ArmChain, points: readonly ArmAngles[], obstacles: ArmObstacles, ends: readonly (readonly number[])[], enough: number): number {
  let sum = 0
  for (const k of order) {
    const t = k / samples
    linkOverlaps(chain, armPathAt({ points }, t), obstacles).forEach((overlap, link) => {
      const allowed = ends[0][link] * Math.max(0, 1 - t / 0.25) + ends[1][link] * Math.max(0, 1 - (1 - t) / 0.25)
      sum += Math.max(0, overlap - allowed)
    })
    if ((sum / samples) * overlapCost > enough) return Infinity
  }
  return sum / samples
}

/** Repeatable random numbers, so the same move is always planned the same way. */
function randoms(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** The same pose a whole turn round, where the joint's limits allow it. */
function windings(chain: ArmChain, to: ArmAngles): number[][] {
  let out: number[][] = [[]]
  to.forEach((angle, joint) => {
    const [low, high] = chain.limits[joint]
    const ways = [angle - Math.PI * 2, angle, angle + Math.PI * 2].filter((way) => way >= low && way <= high)
    out = out.flatMap((done) => (ways.length > 0 ? ways : [angle]).map((way) => [...done, way]))
  })
  return out
}

/** A move being planned. Call `work` until it says it is done, then take `best`. */
export type ArmPlan = {
  /** Tries `tries` more curves. True once there are none left to try. */
  work: (tries: number) => boolean
  best: () => ArmPath & { overlap: number }
}

/** Starting shapes: how far each control point leans off the straight blend, radians, by joint. */
const leans: readonly (readonly [ArmAngles, ArmAngles])[] = [
  [[0, 0, 0, 0], [0, 0, 0, 0]],
  // Out from the body first, or last.
  [[0.8, 0, 0, 0], [0, 0, 0, 0]],
  [[0, 0, 0, 0], [0.8, 0, 0, 0]],
  // Lifted through the middle, the elbow opened less or more.
  [[0, -1, 0.8, 0], [0, -1, 0.8, 0]],
  [[0.5, -1, -0.8, 0], [0, -1, -0.8, 0]],
  [[0.8, -0.5, 1.2, 0], [0.8, -0.8, 0.8, 0]],
  // The elbow opened wide first, or the shoulder lifted only at the end.
  [[0.6, 0, 1.6, 0], [0.4, 0, 1, 0]],
  [[0, 0.8, 1, 0], [0, 0.8, 0.5, 0]],
]

export const armPlanTries = 700

/** Plan a move from `from` to the pose `to`. The curve found touches as little and turns as little as it can. */
export function planArmPath(chain: ArmChain, from: ArmAngles, to: ArmAngles, obstacles: ArmObstacles, tries = armPlanTries): ArmPlan {
  const random = randoms(20817)
  const ends = [linkOverlaps(chain, from, obstacles), linkOverlaps(chain, to, obstacles)]
  const starts: ArmAngles[][] = []
  for (const goal of windings(chain, to)) {
    const blend = (t: number, lean: ArmAngles) => from.map((v, i) => v + (goal[i] - v) * t + lean[i])
    for (const [first, second] of leans) starts.push([from, blend(1 / 3, first), blend(2 / 3, second), goal])
  }
  const found: { points: readonly ArmAngles[]; cost: number; busiest: number; overlap: number }[] = []
  const score = (points: readonly ArmAngles[], beat: number) => {
    const { busiest, total } = measure(points)
    const travel = busiest + total * idleCost
    if (travel >= beat) return null
    const overlap = overlapAlong(chain, points, obstacles, ends, beat - travel)
    const cost = travel + overlap * overlapCost
    return cost < beat ? { points, cost, busiest, overlap } : null
  }
  let done = 0
  /** Best few starts are each refined in turn; the rest are dropped. */
  const keep = 3
  return {
    work(count) {
      for (let end = Math.min(tries, done + count); done < end; done += 1) {
        if (done < starts.length) {
          const made = score(starts[done], Infinity)
          if (made) found.push(made)
          if (done === starts.length - 1) found.sort((a, b) => a.cost - b.cost).splice(keep)
          continue
        }
        // Spread the tries over the starts kept, then put the last third into the best.
        const share = (done - starts.length) / Math.max(1, tries - starts.length)
        if (share > 0.6 && found.length > 1) found.sort((a, b) => a.cost - b.cost).splice(1)
        const slot = done % found.length
        const current = found[slot]
        const reach = 0.9 * (1 - share) ** 1.5 + 0.03
        const nudged = current.points.map((point, k) =>
          k === 0 || k === 3
            ? point
            : point.map((v, i) => clamp(v + (random() + random() + random() - 1.5) * reach, chain.limits[i][0], chain.limits[i][1])),
        )
        found[slot] = score(nudged, current.cost) ?? current
      }
      return done >= tries
    },
    best() {
      const top = found.reduce((a, b) => (b.cost < a.cost ? b : a))
      return { points: top.points, length: top.busiest, overlap: top.overlap }
    },
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}
