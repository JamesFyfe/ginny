/**
 * Clearance maths for Percy's arm: capsules against each other, the mast, the
 * head camera, the landing pad and the body. Pure, so the scene can score a pose
 * and tests can check the geometry without the rover model.
 */

export type Vec = { x: number; y: number; z: number }

export type Capsule = {
  a: Vec
  b: Vec
  r: number
}

export type Sphere = {
  c: Vec
  r: number
}

/** Upright cylinder, used for the open landing pad and the mast shaft. */
export type Cylinder = {
  x: number
  z: number
  y0: number
  y1: number
  r: number
}

export type Box = {
  min: Vec
  max: Vec
}

const EPS = 1e-8

function sub(a: Vec, b: Vec): Vec {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function add(a: Vec, b: Vec): Vec {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }
}

function scale(a: Vec, s: number): Vec {
  return { x: a.x * s, y: a.y * s, z: a.z * s }
}

function dot(a: Vec, b: Vec): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function lengthSq(a: Vec): number {
  return dot(a, a)
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value))
}

/** Closest points on segments ab and cd, and the squared distance between them. */
export function closestOnSegments(a: Vec, b: Vec, c: Vec, d: Vec): { p: Vec; q: Vec; distSq: number } {
  const u = sub(b, a)
  const v = sub(d, c)
  const w = sub(a, c)
  const uu = lengthSq(u)
  const vv = lengthSq(v)
  const uv = dot(u, v)
  const uw = dot(u, w)
  const vw = dot(v, w)
  const denom = uu * vv - uv * uv
  let s = 0
  let t = 0
  if (denom > EPS) s = clamp((uv * vw - vv * uw) / denom, 0, 1)
  t = vv > EPS ? clamp((uv * s + vw) / vv, 0, 1) : 0
  s = uu > EPS ? clamp((uv * t - uw) / uu, 0, 1) : 0
  const p = add(a, scale(u, s))
  const q = add(c, scale(v, t))
  return { p, q, distSq: lengthSq(sub(p, q)) }
}

export function capsuleDistance(a: Capsule, b: Capsule): number {
  return Math.sqrt(closestOnSegments(a.a, a.b, b.a, b.b).distSq) - a.r - b.r
}

export function capsuleSphereDistance(capsule: Capsule, sphere: Sphere): number {
  const ab = sub(capsule.b, capsule.a)
  const ac = sub(sphere.c, capsule.a)
  const denom = lengthSq(ab)
  const t = denom > EPS ? clamp(dot(ac, ab) / denom, 0, 1) : 0
  const p = add(capsule.a, scale(ab, t))
  return Math.hypot(p.x - sphere.c.x, p.y - sphere.c.y, p.z - sphere.c.z) - capsule.r - sphere.r
}

function capsuleLength(capsule: Capsule): number {
  return Math.hypot(capsule.b.x - capsule.a.x, capsule.b.y - capsule.a.y, capsule.b.z - capsule.a.z)
}

/** Enough samples that a thin miss between steps cannot hide a hit. */
function sampleCount(capsule: Capsule): number {
  return Math.max(12, Math.ceil(capsuleLength(capsule) / 0.035))
}

/** Distance from a capsule to an upright cylinder. Negative means they overlap. */
export function capsuleCylinderDistance(capsule: Capsule, cylinder: Cylinder): number {
  const samples = sampleCount(capsule)
  let best = Infinity
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples
    const p = {
      x: capsule.a.x + (capsule.b.x - capsule.a.x) * t,
      y: capsule.a.y + (capsule.b.y - capsule.a.y) * t,
      z: capsule.a.z + (capsule.b.z - capsule.a.z) * t,
    }
    const radial = Math.hypot(p.x - cylinder.x, p.z - cylinder.z)
    const dx = Math.max(0, radial - cylinder.r)
    const dy = p.y < cylinder.y0 ? cylinder.y0 - p.y : p.y > cylinder.y1 ? p.y - cylinder.y1 : 0
    const inside = radial < cylinder.r && p.y >= cylinder.y0 && p.y <= cylinder.y1
    const dist = inside ? -Math.min(cylinder.r - radial, p.y - cylinder.y0, cylinder.y1 - p.y) : Math.hypot(dx, dy)
    best = Math.min(best, dist - capsule.r)
  }
  return best
}

export function capsuleBoxDistance(capsule: Capsule, box: Box): number {
  const samples = sampleCount(capsule)
  let best = Infinity
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples
    const p = {
      x: capsule.a.x + (capsule.b.x - capsule.a.x) * t,
      y: capsule.a.y + (capsule.b.y - capsule.a.y) * t,
      z: capsule.a.z + (capsule.b.z - capsule.a.z) * t,
    }
    const cx = clamp(p.x, box.min.x, box.max.x)
    const cy = clamp(p.y, box.min.y, box.max.y)
    const cz = clamp(p.z, box.min.z, box.max.z)
    const inside = p.x >= box.min.x && p.x <= box.max.x && p.y >= box.min.y && p.y <= box.max.y && p.z >= box.min.z && p.z <= box.max.z
    const dist = inside
      ? -Math.min(p.x - box.min.x, box.max.x - p.x, p.y - box.min.y, box.max.y - p.y, p.z - box.min.z, box.max.z - p.z)
      : Math.hypot(p.x - cx, p.y - cy, p.z - cz)
    best = Math.min(best, dist - capsule.r)
  }
  return best
}

export function penetration(distance: number): number {
  return distance < 0 ? -distance : 0
}

export type ArmObstacles = {
  capsules: readonly Capsule[]
  spheres: readonly Sphere[]
  cylinders: readonly Cylinder[]
  boxes: readonly Box[]
}

/** How far the arm capsules cut into themselves (non-adjacent) and the rover. 0 is clear. */
export function armPenetration(
  arm: readonly Capsule[],
  obstacles: ArmObstacles,
  skipAdjacent = true,
  checkSelf = true,
): number {
  let hit = 0
  for (let i = 0; i < arm.length; i += 1) {
    if (checkSelf) {
      for (let j = i + 1; j < arm.length; j += 1) {
        if (skipAdjacent && j === i + 1) continue
        hit += penetration(capsuleDistance(arm[i], arm[j]))
      }
    }
    for (const capsule of obstacles.capsules) hit += penetration(capsuleDistance(arm[i], capsule))
    for (const sphere of obstacles.spheres) hit += penetration(capsuleSphereDistance(arm[i], sphere))
    for (const cylinder of obstacles.cylinders) hit += penetration(capsuleCylinderDistance(arm[i], cylinder))
    for (const box of obstacles.boxes) hit += penetration(capsuleBoxDistance(arm[i], box))
  }
  return hit
}
