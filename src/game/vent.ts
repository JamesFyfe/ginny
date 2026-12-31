/**
 * The volcano's vent: a tunnel that drops from the summit crater and bends on its way down.
 * The ground is a height for each point of the map, so it cannot hold a tunnel that runs under
 * itself. This is a mesh of its own, the same one for the picture and the physics. The ground
 * only has a hole where the tunnel starts. Inside it, `ventGround` stands in for the ground.
 */
import { terrainTuning } from '../config/tuning.ts'
import { ventTuning } from '../config/vent.ts'
import { fbm, hash2 } from './noise.ts'
import { terrainHeight, type TerrainSampler } from './terrain.ts'
import type { RockMesh } from './tube.ts'
import { add, clamp, cross, dot, mul, normalize, sub, type Vec3 } from './vec.ts'

const { volcano } = terrainTuning.map
export const ventMouth = {
  x: volcano.at[0],
  y: volcano.top - volcano.craterDepth,
  z: -volcano.at[1],
  radius: volcano.ventRadius,
}
export const ventFloor = ventMouth.y - volcano.ventDepth

type Ring = { at: Vec3; along: number; radius: number; tangent: Vec3; side: Vec3; up: Vec3 }

/** Metres between rings along the tunnel, and corners in each ring. */
const spacing = 1.25
const corners = 72

const rings: readonly Ring[] = layRings()
export const ventLength = rings[rings.length - 1].along
export const ventFailAt = ventLength - ventTuning.failBeforeEnd

function spline(a: number, b: number, c: number, d: number, t: number) {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
}

function layRings(): Ring[] {
  const { path } = ventTuning
  const fine: { at: Vec3; radius: number; along: number }[] = []
  for (let i = 0; i < path.length - 1; i += 1) {
    const [a, b, c, d] = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(path.length - 1, i + 2)]]
    const steps = 60
    for (let k = i === 0 ? 0 : 1; k <= steps; k += 1) {
      const t = k / steps
      const at = {
        x: ventMouth.x + spline(a.east, b.east, c.east, d.east, t),
        y: ventMouth.y - spline(a.down, b.down, c.down, d.down, t),
        z: ventMouth.z + spline(a.south, b.south, c.south, d.south, t),
      }
      const last = fine[fine.length - 1]
      const along = last ? last.along + Math.hypot(at.x - last.at.x, at.y - last.at.y, at.z - last.at.z) : 0
      fine.push({ at, radius: spline(a.radius, b.radius, c.radius, d.radius, t), along })
    }
  }
  const length = fine[fine.length - 1].along
  const count = Math.round(length / spacing)
  const out: Ring[] = []
  let side: Vec3 = { x: 1, y: 0, z: 0 }
  let from = 0
  for (let i = 0; i <= count; i += 1) {
    const along = (length * i) / count
    while (from < fine.length - 2 && fine[from + 1].along < along) from += 1
    const a = fine[from], b = fine[from + 1]
    const t = clamp((along - a.along) / (b.along - a.along), 0, 1)
    const tangent = normalize(sub(b.at, a.at))
    // Carried from ring to ring, so the corners never twist round.
    side = normalize(sub(side, mul(tangent, dot(side, tangent))))
    out.push({
      at: add(a.at, mul(sub(b.at, a.at), t)),
      along,
      radius: a.radius + (b.radius - a.radius) * t,
      tangent,
      side,
      up: cross(tangent, side),
    })
  }
  return out
}

/** Where a point is in the tunnel: metres along it, metres from its middle, and how wide it is there. */
export function ventAlong(point: Vec3): { along: number; off: number; radius: number; middle: Vec3; tangent: Vec3 } {
  let best = rings[0]
  let least = Infinity
  for (const ring of rings) {
    const d = (point.x - ring.at.x) ** 2 + (point.y - ring.at.y) ** 2 + (point.z - ring.at.z) ** 2
    if (d < least) [best, least] = [ring, d]
  }
  const ahead = dot(sub(point, best.at), best.tangent)
  const middle = add(best.at, mul(best.tangent, clamp(ahead, -spacing, spacing)))
  const across = sub(point, middle)
  return {
    along: clamp(best.along + ahead, 0, ventLength),
    off: Math.hypot(across.x, across.y, across.z),
    radius: best.radius,
    middle,
    tangent: best.tangent,
  }
}

/** The middle of the tunnel this many metres along it. */
export function ventAt(along: number): Vec3 {
  const f = clamp(along / ventLength, 0, 1) * (rings.length - 1)
  const i = Math.min(rings.length - 2, Math.floor(f))
  return add(rings[i].at, mul(sub(rings[i + 1].at, rings[i].at), f - i))
}

/** Down in the tunnel, where the crater's ground is overhead. */
export function insideVent(point: Vec3): boolean {
  return (
    point.y < ventMouth.y - ventTuning.insideBelow &&
    point.y > ventFloor - 20 &&
    Math.hypot(point.x - ventMouth.x, point.z - ventMouth.z) < 110 &&
    ventAlong(point).off < 24
  )
}

/** The tunnel's floor, for everything that asks how high the ground is while Ginny is inside. */
export const ventGround: TerrainSampler = {
  height: () => ventFloor,
  normal: () => ({ x: 0, y: 1, z: 0 }),
  tileSpacing: () => 16,
}

/** Holds a camera inside the walls. */
export function keepInVent(point: Vec3): Vec3 {
  const here = ventAlong(point)
  const most = here.radius * (1 - ventTuning.rough) - ventTuning.cameraClear
  const held = here.off <= most ? point : add(here.middle, mul(sub(point, here.middle), most / here.off))
  return { ...held, y: Math.max(held.y, ventFloor + 0.9) }
}

export type VentMesh = RockMesh & {
  /** For each corner: metres down the tunnel (negative on the spatter outside), and 1 on the outside of the lip fading to 0 at the wall. */
  along: Float32Array
  outside: Float32Array
}

const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Metres from the middle to the rock, in one direction at one place. */
function wallAt(ring: Ring, out: Vec3): number {
  const { rough, ledge } = ventTuning
  const x = ring.at.x + out.x * ring.radius
  const y = ring.at.y + out.y * ring.radius
  const z = ring.at.z + out.z * ring.radius
  // Slanted through the height, so the noise changes all the way down and joins up all the way round.
  const broad = fbm(x + y * 0.62, z - y * 0.79, 17, 3, 9101)
  const lumps = fbm(x - y * 0.83, z + y * 0.55, 4.6, 3, 9102)
  const chips = fbm(x + y * 0.9, z + y * 0.44, 1.7, 2, 9103)
  // Each old flow the vent cut through stands out as a ledge, worn back unevenly.
  const bed = (y + 2.6 * fbm(x, z, 21, 2, 9104)) / 4.4
  const step = bed - Math.floor(bed)
  const strength = 0.35 + 0.65 * hash2(Math.floor(bed), 3, 9105)
  const ledges = (smooth(0, 0.22, step) - smooth(0.5, 1, step)) * ledge * strength
  // Runs of lava froze as they drained back down the walls.
  const angle = Math.atan2(out.z, out.x)
  const run = 0.22 * fbm(Math.cos(angle) * 9, Math.sin(angle) * 9, 1.1, 2, 9106) * smooth(4, 14, ring.along)
  const wander = clamp(broad * 0.13 + lumps * 0.07, -rough * 0.75, rough)
  return ring.radius * (1 + wander) + chips * 0.32 - ledges - run
}

let mesh: VentMesh | null = null

/** The lip, the walls and the rubble on the floor, as one skin that faces the open air. */
export function ventMesh(): VentMesh {
  if (mesh) return mesh
  const { lip } = ventTuning
  const positions: number[] = [], along: number[] = [], outside: number[] = [], indices: number[] = []
  const directions = Array.from({ length: corners }, (_, k) => {
    const angle = (k / corners) * Math.PI * 2
    return [Math.cos(angle), Math.sin(angle)] as const
  })
  const ringOf = (row: number) => row * corners
  let rows = 0
  // Spatter outside the hole, from the crater floor in to the edge.
  const outer = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.21, 0.13, 0.06]
  const top = rings[0]
  for (const share of outer) {
    for (const [c, s] of directions) {
      const edge = wallAt(top, { x: c, y: 0, z: s })
      const heap = 0.6 + 0.8 * (0.5 + 0.5 * fbm(c * 20, s * 20, 9, 2, 9107))
      const r = edge + share * lip.reach * Math.max(0.8, 1 + 0.6 * fbm(c * 20, s * 20, 6, 3, 9115))
      const x = ventMouth.x + c * r, z = ventMouth.z + s * r
      const ground = terrainHeight(x, z, terrainTuning, true)
      const pile = (1 - smooth(0.25, 1, share)) * lip.height * heap + (1 - smooth(0.8, 1, share)) * (0.75 * fbm(x, z, 2.6, 3, 9108) + 0.12)
      // Always over the hole in the ground, and tucked under the crater floor at its foot.
      const covers = r < ventMouth.radius + ventTuning.clip + 2.6
      positions.push(x, ground + (covers ? Math.max(pile, 0.25) : pile - 0.4 * smooth(0.7, 1, share)), z)
      along.push(-share * lip.reach)
      outside.push(smooth(0.02, 0.5, share))
    }
    rows += 1
  }
  for (const ring of rings.slice(1)) {
    // The first few metres round over from the lip.
    const lift = (1 - smooth(0, 7, ring.along)) * lip.height * 0.75
    for (const [c, s] of directions) {
      const out = add(mul(ring.side, c), mul(ring.up, s))
      const r = wallAt(ring, out)
      positions.push(ring.at.x + out.x * r, ring.at.y + out.y * r + lift, ring.at.z + out.z * r)
      along.push(ring.along)
      outside.push(0)
    }
    rows += 1
  }
  // Rubble slopes in from the wall to a rough, nearly level floor.
  const end = rings[rings.length - 1]
  for (let k = 1; k <= 9; k += 1) {
    const share = 1 - k / 9
    for (const [c, s] of directions) {
      const out = add(mul(end.side, c), mul(end.up, s))
      const r = wallAt(end, out) * share
      const x = end.at.x + out.x * r, z = end.at.z + out.z * r
      const pile = 2.2 * smooth(0.6, 1, share) + 0.22 * (1 + fbm(x, z, 2.3, 3, 9109))
      positions.push(x, ventFloor + pile, z)
      along.push(ventLength)
      outside.push(0)
    }
    rows += 1
  }
  for (let row = 0; row < rows - 1; row += 1) {
    for (let k = 0; k < corners; k += 1) {
      const next = (k + 1) % corners
      const a = ringOf(row) + k, b = ringOf(row) + next, c = ringOf(row + 1) + k, d = ringOf(row + 1) + next
      if ((row + k) % 2) indices.push(a, c, b, b, c, d)
      else indices.push(a, d, b, a, c, d)
    }
  }
  mesh = {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    along: new Float32Array(along),
    outside: new Float32Array(outside),
  }
  return mesh
}
