import type { Vec3 } from './vec.ts'

/**
 * A rope hung from one end: points a fixed way apart, each carrying on as it was going
 * (Verlet), pulled back to their spacing a few times a step. It has no stiffness, so it
 * whips and trails like the skycrane's cut bridles (src/scene/skycrane.ts).
 */
export type Rope = { points: Vec3[]; before: Vec3[]; spacing: number; left: number }

export type RopeTuning = {
  gravity: number
  /** Share of its speed through the air the rope loses each second. */
  drag: number
}

/** What else holds a rope: a second fixed end, the air it hangs in, and ground it cannot sink into. */
export type RopeHold = {
  tail?: Vec3
  wind?: { x: number; z: number }
  floor?: number
}

const step = 1 / 120
const pulls = 14

/** A rope lying straight from `from` to `to`, its points moving at `speed(share)` m/s, 0 at the held end. */
export function createRope(from: Vec3, to: Vec3, pieces: number, speed: (share: number) => Vec3): Rope {
  const points: Vec3[] = []
  const before: Vec3[] = []
  for (let i = 0; i <= pieces; i += 1) {
    const share = i / pieces
    const point = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, z: from.z + (to.z - from.z) * share }
    const v = speed(share)
    points.push(point)
    before.push({ x: point.x - v.x * step, y: point.y - v.y * step, z: point.z - v.z * step })
  }
  return { points, before, spacing: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / pieces, left: 0 }
}

/** Move the rope on by `dt`, its held end going to `held` and, with a `tail`, its other end to that. */
export function stepRope(rope: Rope, held: Vec3, dt: number, { gravity, drag }: RopeTuning, { tail, wind, floor = -Infinity }: RopeHold = {}): void {
  const { points, before, spacing } = rope
  rope.left += Math.max(0, dt)
  const steps = Math.floor(rope.left / step + 1e-6)
  rope.left = Math.max(0, rope.left - steps * step)
  const start = { ...points[0] }
  const last = points.length - 1
  const loose = { ...points[last] }
  const keep = Math.exp(-drag * step)
  const airX = (wind?.x ?? 0) * step
  const airZ = (wind?.z ?? 0) * step
  for (let n = 1; n <= steps; n += 1) {
    for (let i = 1; i < points.length; i += 1) {
      const p = points[i]
      const b = before[i]
      const next = { x: p.x + airX + (p.x - b.x - airX) * keep, y: p.y + (p.y - b.y) * keep - gravity * step * step, z: p.z + airZ + (p.z - b.z - airZ) * keep }
      Object.assign(b, p)
      Object.assign(p, next)
      if (p.y < floor) p.y = floor
    }
    const share = n / steps
    points[0].x = start.x + (held.x - start.x) * share
    points[0].y = start.y + (held.y - start.y) * share
    points[0].z = start.z + (held.z - start.z) * share
    if (tail) {
      points[last].x = loose.x + (tail.x - loose.x) * share
      points[last].y = loose.y + (tail.y - loose.y) * share
      points[last].z = loose.z + (tail.z - loose.z) * share
    }
    for (let k = 0; k < pulls; k += 1) {
      for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1]
        const p = points[i]
        const dx = p.x - a.x
        const dy = p.y - a.y
        const dz = p.z - a.z
        const length = Math.hypot(dx, dy, dz)
        // A rope pulls and never pushes.
        if (length <= spacing) continue
        const over = (length - spacing) / length
        const fixed = tail != null && i === last
        const mine = fixed ? 0 : i === 1 ? 1 : 0.5
        p.x -= dx * over * mine
        p.y -= dy * over * mine
        p.z -= dz * over * mine
        if (i === 1) continue
        const its = fixed ? 1 : 0.5
        a.x += dx * over * its
        a.y += dy * over * its
        a.z += dz * over * its
      }
    }
  }
}
