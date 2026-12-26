/**
 * What dripped from the lava tube's roof while it was still glazed with melt: stalactites under
 * the roof, and stalagmites where the drops landed on a floor that had stopped moving.
 * Stalactites are only drawn. Stalagmites are solid.
 */
import { openingEdge, tubeDatum, tubeWaysAt, type Compiled } from './map.ts'
import { fbm, hash2 } from './noise.ts'
import type { RockMesh } from './tube.ts'

/** `tip` runs from 0 where a drip leaves the rock to 1 at its end. */
export type DripMesh = RockMesh & { normals: Float32Array; tip: Float32Array }

/** Metres the longest stalactite hangs, and the tallest stalagmite stands. Lava drips stay small, even in Mars' gravity. */
export const longestDrip = 1.1
export const tallestStack = 0.55

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Rings from root to tip: metres along it, its radius there, and how far it has strayed sideways. */
type Ring = { along: number; radius: number; dx: number; dz: number }

function builder() {
  const positions: number[] = [], normals: number[] = [], tips: number[] = [], faces: number[] = []
  /** A round, closed-ended spindle from (x, y, z), `way` -1 hanging and 1 standing. */
  const spindle = (x: number, y: number, z: number, way: 1 | -1, rings: readonly Ring[], end: number, sides: number, turn: number, flat = 1, lumps = 0) => {
    const first = positions.length / 3
    const length = Math.max(end, 1e-3)
    rings.forEach((ring, k) => {
      const before = rings[Math.max(0, k - 1)], after = rings[k + 1] ?? { ...ring, along: end, radius: 0 }
      // Outward, and leaning toward the end as the spindle narrows.
      const lean = Math.max(-1.2, Math.min(1.2, (before.radius - after.radius) / Math.max(0.01, after.along - before.along)))
      const unit = Math.hypot(1, lean)
      for (let q = 0; q < sides; q += 1) {
        const angle = (q / sides) * Math.PI * 2
        const u = Math.cos(angle), v = Math.sin(angle) * flat
        // Lumps wind round it, so no two sides match.
        const girth = ring.radius * (1 + lumps * (0.6 * Math.sin(angle * 2 + turn * 5 + k * 1.3) + 0.4 * Math.sin(angle * 3 - turn * 3 + k * 2.1)))
        const c = u * Math.cos(turn) - v * Math.sin(turn), s = u * Math.sin(turn) + v * Math.cos(turn)
        positions.push(x + ring.dx + c * girth, y + way * ring.along, z + ring.dz + s * girth)
        const out = Math.hypot(c, s) || 1
        normals.push(c / out / unit, (way * lean) / unit, s / out / unit)
        tips.push(Math.min(1, Math.max(0, ring.along / length)))
      }
    })
    const last = rings[rings.length - 1]
    positions.push(x + last.dx, y + way * end, z + last.dz)
    normals.push(0, way, 0)
    tips.push(1)
    const face = (a: number, b: number, c: number) => way < 0 ? faces.push(a, b, c) : faces.push(a, c, b)
    for (let k = 0; k + 1 < rings.length; k += 1) {
      for (let q = 0; q < sides; q += 1) {
        const a = first + k * sides + q, b = first + k * sides + ((q + 1) % sides)
        face(a, b, a + sides)
        face(b, b + sides, a + sides)
      }
    }
    const top = first + (rings.length - 1) * sides
    for (let q = 0; q < sides; q += 1) face(top + q, top + ((q + 1) % sides), first + rings.length * sides)
  }
  const mesh = (): DripMesh => ({
    positions: new Float32Array(positions), normals: new Float32Array(normals),
    tip: new Float32Array(tips), indices: new Uint32Array(faces),
  })
  return { spindle, mesh }
}

/**
 * One section's drips. They gather in patches where the roof ran hottest: many short nubs, and
 * a few long ones in the middle of a patch. `standsAt` says how large a stalagmite a spot of
 * floor has room for, and its height.
 */
export function roofDrips(ceiling: RockMesh, solidTo: number, map: Compiled, standsAt: (x: number, z: number) => { y: number; room: number } | null) {
  const { positions: p, indices } = ceiling
  const hanging = builder(), standing = builder()
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    if (Math.max(a, b, c) >= solidTo * 3) continue
    const x = p[a], z = p[a + 2]
    const patch = fbm(x, z, 13, 3, 6300)
    if (patch < 0.08 || p[a + 1] - tubeDatum(z, map.tube) < 2.6) continue
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const down = -ny / Math.hypot(nx, ny, nz)
    // Where the roof fell in, its skin went with it.
    if (down < 0.5 || openingEdge(x, z, map) < 6) continue
    // Drips line up along the seams the melt ran down.
    const seam = 1 - smoothstep(0.02, 0.16, Math.abs(fbm(x, z, 5, 2, 6303)))
    const core = smoothstep(0.2, 0.52, patch)
    const many = Math.floor(smoothstep(0.08, 0.45, patch) * (0.55 + 1.5 * seam + 1.1 * core) * down + hash2(x, z, 6301 + (i % 2)) * 0.85)
    for (let k = 0; k < many; k += 1) {
      const r = (n: number) => hash2(indices[i] * 8 + k, indices[i + 1], 6310 + n)
      let s = r(0), t = r(1)
      if (s + t > 1) [s, t] = [1 - s, 1 - t]
      const px = p[a] + ux * s + vx * t, py = p[a + 1] + uy * s + vy * t, pz = p[a + 2] + uz * s + vz * t
      const grown = core * (0.35 + 0.65 * seam)
      const big = r(2) < 0.1 + 0.36 * grown
      const long = big ? Math.min(longestDrip, 0.16 + (0.26 + 0.68 * grown) * r(3) ** 2.2) : 0.04 + 0.12 * r(3)
      const turn = r(4) * Math.PI * 2
      if (!big) {
        const wide = 0.016 + 0.17 * long
        hanging.spindle(px, py, pz, -1, [
          { along: -0.05, radius: wide * 2.3, dx: 0, dz: 0 },
          { along: long * 0.45, radius: wide * 0.85, dx: 0, dz: 0 },
        ], long, 5, turn)
        continue
      }
      // Either a shark's tooth, flattened along the flow, or a thin straw that froze drop by drop.
      const tooth = r(5) < 0.5
      const wide = tooth ? 0.03 + 0.12 * long : 0.02 + 0.035 * long
      const bend = (r(6) - 0.5) * 0.14 * long
      const taper = tooth ? [2.5, 1.45, 1, 0.62, 0.3] : [3, 1.25, 0.95, 0.85, 0.72]
      const at = [-0.07, 0.08 * long, 0.34 * long, 0.66 * long, 0.92 * long]
      hanging.spindle(px, py, pz, -1, at.map((along, n) => ({
        along,
        radius: wide * taper[n] * (n > 0 ? 0.84 + 0.34 * r(10 + n) : 1),
        dx: bend * Math.cos(turn) * (along / long) ** 2, dz: bend * Math.sin(turn) * (along / long) ** 2,
      })), long, 8, turn, tooth ? 0.62 : 1, 0.16)
      // Most drops fell on lava that was still moving, and were carried away.
      if (long < 0.3 || r(7) > 0.6) continue
      const spot = standsAt(px, pz)
      if (!spot) continue
      // The drip wavered, so one stack leans on the next.
      const spires = 1 + Math.floor(r(8) * 3.4)
      for (let m = 0; m < spires; m += 1) {
        const q = (n: number) => r(100 + m * 40 + n)
        const tall = Math.min(tallestStack, 0.1 + 0.62 * q(0) * long ** 0.5, spot.room) * (m ? 0.35 + 0.4 * q(1) : 1)
        const foot = 0.05 + tall * (0.13 + 0.09 * q(2))
        const angle = q(3) * Math.PI * 2, out = m ? foot * (1.2 + 1.1 * q(4)) : 0
        // Frozen drops in a crooked pile, each its own bulge, in a puddle of the first ones.
        const rings: Ring[] = [{ along: -0.06, radius: foot * 2.7, dx: 0, dz: 0 }, { along: 0.025, radius: foot * 1.75, dx: 0, dz: 0 }]
        let up = 0.05, dx = 0, dz = 0
        for (let n = 0; up < tall * 0.93 && n < 14; n += 1) {
          const drop = 0.04 + 0.055 * q(5 + n)
          const girth = foot * (1.12 - 0.68 * (up / tall)) * (0.78 + 0.44 * q(20 + n))
          dx += (hash2(n, m, 6340 + k) - 0.5) * 0.05
          dz += (hash2(m, n, 6350 + k) - 0.5) * 0.05
          rings.push({ along: Math.min(up + drop * 0.45, tall * 0.96), radius: girth, dx, dz })
          up += drop
        }
        standing.spindle(px + Math.cos(angle) * out, spot.y, pz + Math.sin(angle) * out, 1, rings, tall, 9, turn + m * 2, 1, 0.24)
      }
    }
  }
  return { drips: hanging.mesh(), stacks: standing.mesh() }
}

/** Largest stalagmite that fits at a spot of floor: none on the way through, or near the walls' foot where the floor is steep. */
export function stackRoom(x: number, z: number, map: Compiled, lane: number): number {
  const ways = tubeWaysAt(x, z, map.tube)
  if (!ways.length || openingEdge(x, z, map) < 10) return 0
  if (ways.some((way) => way.distance < Math.min(lane, way.width * 0.6))) return 0
  const inside = Math.min(...ways.map((way) => way.distance - way.width))
  return Math.max(0, Math.min(tallestStack, (-inside - 0.4) * 0.6))
}
