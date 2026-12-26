/**
 * What makes the lava tube a cave and not a pipe: flow ledges along the walls,
 * where lava once stood as it drained, drips under the roof (tubeDrips.ts), and blocks
 * fallen from it, most of all under the skylights (tubeShaft.ts). Ledges and stalactites are
 * only drawn, and stay near the smooth rock the physics uses. Blocks and stalagmites are solid.
 */
import { sites } from '../config/sites.ts'
import { deposits } from '../config/deposits.ts'
import { compileMap, openingEdge, tubeDatum, tubeFloorAt, tubeWaysAt, type Compiled } from './map.ts'
import { fbm, hash2, valueNoise } from './noise.ts'
import type { TerrainConfig } from './terrain.ts'
import { terrainHeight } from './terrain.ts'
import { tubeSections, type RockMesh } from './tube.ts'
import { roofDrips, stackRoom, type DripMesh } from './tubeDrips.ts'
import { breakShaft, collapse, type Fallen } from './tubeShaft.ts'

/**
 * The wall's outline: metres above the passage floor, and metres it stands into the
 * passage there. Each ledge swells upward to a lip with a sharp top.
 */
const outline: readonly (readonly [height: number, reach: number, ledge: number])[] = [
  [0.7, 0, 0], [1.2, 0.2, 0], [1.5, 0.32, 0], [1.6, 0.04, 0],
  [2.1, 0, 1], [2.6, 0.2, 1], [2.84, 0.27, 1], [2.93, -0.03, 1],
  [3.9, 0, 2], [4.5, 0.24, 2], [4.75, 0.3, 2], [4.85, -0.02, 2],
  [5.9, 0, 3], [6.5, 0.2, 3], [6.75, 0.24, 3], [6.85, 0, 3],
]
/** Metres the drawn wall may stand into the smooth one. */
export const curbReach = 0.4

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** How far the ledges reach at a point. They run for tens of metres, fade out and start again, and their lips crumble. */
function reachAt(x: number, z: number, level: number): number {
  let k = 1
  while (k < outline.length && outline[k][0] < level) k += 1
  if (k === outline.length || level < outline[0][0]) return 0
  const [h0, r0] = outline[k - 1], [h1, r1, ledge] = outline[k]
  const reach = r0 + ((r1 - r0) * (level - h0)) / (h1 - h0)
  const run = smoothstep(0.22, 0.62, valueNoise(x / 15, z / 15, 5400 + ledge))
  const lip = 0.72 + 0.56 * valueNoise(x / 1.4, z / 1.4, 5420 + ledge)
  return Math.min(curbReach, reach * run * lip)
}

/** Area-weighted normals, not yet of unit length. */
function rawNormals({ positions: p, indices }: RockMesh): Float32Array {
  const n = new Float32Array(p.length)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const v of [a, b, c]) {
      n[v] += x
      n[v + 1] += y
      n[v + 2] += z
    }
  }
  return n
}

/** Unit normals for neighbouring meshes that share the vertices near x = `seams`, so no edge shows between them. */
function jointNormals(meshes: readonly RockMesh[], seams: readonly number[]): Float32Array[] {
  const all = meshes.map(rawNormals)
  // Vertices beside a wall have moved a little off the grid.
  const near = (x: number) => seams.some((seam) => Math.abs(x - seam) < 0.8)
  const keyOf = (p: Float32Array, i: number) => `${p[i].toFixed(3)},${p[i + 1].toFixed(3)},${p[i + 2].toFixed(3)}`
  const shared = new Map<string, number[]>()
  meshes.forEach(({ positions: p }, m) => {
    for (let i = 0; i < p.length; i += 3) {
      if (!near(p[i])) continue
      const key = keyOf(p, i)
      const sum = shared.get(key) ?? [0, 0, 0]
      for (let c = 0; c < 3; c += 1) sum[c] += all[m][i + c]
      shared.set(key, sum)
    }
  })
  meshes.forEach(({ positions: p }, m) => {
    const n = all[m]
    for (let i = 0; i < p.length; i += 3) {
      const sum = near(p[i]) ? shared.get(keyOf(p, i))! : [n[i], n[i + 1], n[i + 2]]
      const length = Math.hypot(sum[0], sum[1], sum[2]) || 1
      for (let c = 0; c < 3; c += 1) n[i + c] = sum[c] / length
    }
  })
  return all
}

/** The roof with ledges cut into its lower walls. Original vertices keep their numbers. */
function cutCurbs(mesh: RockMesh, normals: Float32Array, map: Compiled): RockMesh {
  const { positions: p, indices } = mesh
  const count = p.length / 3
  const level = new Float32Array(count)
  const weight = new Float32Array(count)
  const top = outline[outline.length - 1][0]
  for (let v = 0; v < count; v += 1) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2]
    // Lava surfaces were nearly level, but sagged and crept.
    level[v] = y - tubeDatum(z, map.tube) + 0.6 * fbm(x, z, 24, 2, 5440) + 0.16 * fbm(x, z, 4, 2, 5442)
    if (level[v] < -3 || level[v] > top + 6) continue
    const steep = 1 - smoothstep(0.62, 0.9, Math.abs(normals[v * 3 + 1]))
    if (steep <= 0) continue
    // Small passages held less lava, and left smaller ledges.
    const wide = tubeFloorAt(x, z, map.tube, 3)?.width ?? 0
    weight[v] = steep * smoothstep(1, 5, openingEdge(x, z, map)) * (0.4 + 0.6 * smoothstep(3, 7, wide))
  }
  const grown = Array.from(p)
  const heights = Array.from(level)
  const weights = Array.from(weight)
  const flat: number[] = []
  for (let v = 0; v < count; v += 1) flat.push(normals[v * 3], normals[v * 3 + 2])
  const cuts = new Map<number, number>()
  const cross = (a: number, b: number, k: number) => {
    if (a > b) [a, b] = [b, a]
    const key = (a * count + b) * outline.length + k
    const known = cuts.get(key)
    if (known !== undefined) return known
    const t = (outline[k][0] - level[a]) / (level[b] - level[a])
    const v = heights.length
    for (let c = 0; c < 3; c += 1) grown.push(p[a * 3 + c] + (p[b * 3 + c] - p[a * 3 + c]) * t)
    for (let c = 0; c < 2; c += 1) flat.push(flat[a * 2 + c] + (flat[b * 2 + c] - flat[a * 2 + c]) * t)
    heights.push(outline[k][0])
    weights.push(weight[a] + (weight[b] - weight[a]) * t)
    cuts.set(key, v)
    return v
  }
  const faces: number[] = []
  const whole: number[][] = []
  const fan = (ring: number[]) => {
    for (let i = 2; i < ring.length; i += 1) {
      const a = ring[0], b = ring[i - 1], c = ring[i]
      if (a !== b && b !== c && a !== c) faces.push(a, b, c)
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]]
    if (tri.every((v) => weight[v] <= 0)) {
      whole.push(tri)
      continue
    }
    const low = Math.min(...tri.map((v) => level[v])), high = Math.max(...tri.map((v) => level[v]))
    // Cut away the part under each height in turn. All cuts lie on the triangle's own edges, so neighbours match.
    let from = -1
    for (let k = 0; k <= outline.length; k += 1) {
      const at = k < outline.length ? outline[k][0] : Infinity
      if (at <= low) {
        from = k
        continue
      }
      const under = from >= 0 ? outline[from][0] : -Infinity
      const ring: number[] = []
      for (let e = 0; e < 3; e += 1) {
        const a = tri[e], b = tri[(e + 1) % 3]
        const ha = level[a], hb = level[b]
        if (ha >= under && ha < at) ring.push(a)
        const passes = (h: number) => (ha < h && hb >= h) || (hb < h && ha >= h)
        const cutLow = from >= 0 && passes(under) ? cross(a, b, from) : -1
        const cutHigh = k < outline.length && passes(at) ? cross(a, b, k) : -1
        const order = ha < hb ? [cutLow, cutHigh] : [cutHigh, cutLow]
        for (const v of order) if (v >= 0) ring.push(v)
      }
      fan(ring)
      if (at > high) break
      from = k
    }
  }
  // A triangle left whole still takes up the points its neighbours cut into the edges they share.
  for (const tri of whole) {
    const ring: number[] = []
    for (let e = 0; e < 3; e += 1) {
      const a = tri[e], b = tri[(e + 1) % 3]
      ring.push(a)
      const [p0, p1] = a < b ? [a, b] : [b, a]
      const on: number[] = []
      for (let k = 0; k < outline.length; k += 1) {
        const v = cuts.get((p0 * count + p1) * outline.length + k)
        if (v !== undefined) on.push(v)
      }
      ring.push(...(level[a] < level[b] ? on : on.reverse()))
    }
    if (ring.length === 3) {
      faces.push(...tri)
      continue
    }
    const middle = heights.length
    for (let c = 0; c < 3; c += 1) grown.push((p[tri[0] * 3 + c] + p[tri[1] * 3 + c] + p[tri[2] * 3 + c]) / 3)
    flat.push(0, 0)
    heights.push(0)
    weights.push(0)
    for (let k = 0; k < ring.length; k += 1) faces.push(middle, ring[k], ring[(k + 1) % ring.length])
  }
  for (let v = 0; v < heights.length; v += 1) {
    if (weights[v] <= 0) continue
    const nx = flat[v * 2], nz = flat[v * 2 + 1]
    const length = Math.hypot(nx, nz)
    if (length < 0.05) continue
    const reach = weights[v] * reachAt(grown[v * 3], grown[v * 3 + 2], heights[v])
    grown[v * 3] += (nx / length) * reach
    grown[v * 3 + 2] += (nz / length) * reach
  }
  return { positions: new Float32Array(grown), indices: new Uint32Array(faces) }
}

export type DrawnMesh = RockMesh & { normals: Float32Array }
export type TubePart = {
  ceiling: DrawnMesh
  floor: DrawnMesh
  /** Vertices of the ceiling from here to `rimTo` lie on the edge of an opening. */
  rimFrom: number
  rimTo: number
}

/** The tube as it is drawn. */
export function tubeParts(config: TerrainConfig): TubePart[] {
  const sections = tubeSections(config)
  if (!sections.length || !config.map) return []
  const map = compileMap(config.map)
  // Neighbouring sections meet where both have vertices.
  const ends = new Set<number>()
  for (const { floor } of sections) {
    let least = Infinity, most = -Infinity
    for (let i = 0; i < floor.positions.length; i += 3) {
      least = Math.min(least, floor.positions[i])
      most = Math.max(most, floor.positions[i])
    }
    ends.add(least).add(most)
  }
  const seams = [...ends]
  const smooth = jointNormals(sections.map((section) => section.ceiling), seams)
  // The shaft's relief fades out as the ledges fade in, so together they stay within `curbReach`.
  const shafts = sections.map((section, i) => breakShaft(section.ceiling, smooth[i], map, [1, 5]))
  const eased = jointNormals(shafts, seams)
  const cut = shafts.map((mesh, i) => cutCurbs(mesh, eased[i], map))
  const ceilings = jointNormals(cut, seams)
  const level = jointNormals(sections.map((section) => section.floor), seams)
  const ground = sections.map((section, i) => breakShaft(section.floor, level[i], map, [6, 10]))
  const floors = jointNormals(ground, seams)
  return sections.map((section, i) => ({
    ceiling: { ...cut[i], normals: ceilings[i] },
    floor: { ...ground[i], normals: floors[i] },
    rimFrom: section.floor.positions.length / 3,
    rimTo: section.ceiling.positions.length / 3,
  }))
}

/** A convex stone of about unit size, from a box with its corners knocked off. */
function stone(seed: number): { points: number[][]; faces: number[][] } {
  const points: number[][] = []
  for (let i = 0; i < 12; i += 1) {
    const r = (k: number) => hash2(i, k, seed)
    const corner = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]
    points.push(corner.map((side, k) => side * (0.36 + 0.24 * r(k)) * (i > 7 && k === i % 3 ? 0.3 : 1)))
  }
  const faces: number[][] = []
  const n = points.length
  for (let a = 0; a < n; a += 1) for (let b = a + 1; b < n; b += 1) for (let c = b + 1; c < n; c += 1) {
    const [p, q, r] = [points[a], points[b], points[c]]
    const u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k])
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const sides = points.map((o, i) => i === a || i === b || i === c ? 0 : normal.reduce((sum, v, k) => sum + v * (o[k] - p[k]), 0))
    if (sides.every((s) => s <= 1e-9)) faces.push([a, b, c])
    else if (sides.every((s) => s >= -1e-9)) faces.push([a, c, b])
  }
  return { points, faces }
}

const stones = Array.from({ length: 14 }, (_, i) => stone(6100 + i))

/** Metres of open floor kept clear of fallen blocks: down the middle of a passage, and round places Ginny lands. */
export const clearLane = 3.6
export const narrowLane = 2
const clearSite = 7.5
/** The same under a skylight, where the walls are close. */
const clearLight = 5.7

export type Dressing = {
  /** Fallen blocks inside, solid. */
  blocks: RockMesh[]
  /** Broken rock on the plateau round the skylights, solid. */
  rim: RockMesh[]
  /** Stones too small to matter to Ginny, inside and on the rim. */
  gravel: RockMesh[]
  rimGravel: RockMesh[]
  drips: DripMesh[]
  /** Stalagmites, solid. */
  stacks: DripMesh[]
}

let kept: { config: TerrainConfig; dressing: Dressing } | null = null

/** Everything loose in the tube, and what hangs from its roof. */
export function tubeDressing(config: TerrainConfig): Dressing {
  if (kept?.config === config) return kept.dressing
  const map = config.map ? compileMap(config.map) : null
  if (!map) return { blocks: [], rim: [], gravel: [], rimGravel: [], drips: [], stacks: [] }
  const { reach } = map.tube
  const landings = [...Object.values(sites), ...deposits].filter((p) => p.x > reach.minX && p.x < reach.maxX && p.z > reach.minZ && p.z < reach.maxZ)
  const sections = tubeSections(config)
  const standsAt = (x: number, z: number) => {
    const room = stackRoom(x, z, map, clearLane)
    if (room < 0.1 || landings.some((site) => Math.hypot(site.x - x, site.z - z) < clearSite)) return null
    return { y: terrainHeight(x, z, config), room }
  }
  const formed = sections.map(({ ceiling, floor }) => roofDrips(ceiling, floor.positions.length / 3, map, standsAt))
  // Metres a stone may reach here without closing the way through or the ground under the light.
  const clear = (x: number, z: number) => {
    const lanes = tubeWaysAt(x, z, map.tube).map((way) => way.distance - Math.min(clearLane, Math.max(narrowLane, way.width * 0.52)) + 0.5)
    return Math.min(...lanes, ...landings.map((site) => Math.hypot(site.x - x, site.z - z) - clearLight)) / 1.1
  }
  const { below, above } = collapse(config, map, clear)
  const dressing = {
    blocks: [...sections.map(({ floor }) => fallenBlocks(floor, map, landings)), piled(below, true)],
    rim: [piled(above, true)],
    gravel: [piled(below, false)],
    rimGravel: [piled(above, false)],
    drips: formed.map((form) => form.drips),
    stacks: formed.map((form) => form.stacks),
  }
  kept = { config, dressing }
  return dressing
}

/** Add one stone to a mesh, sunk a little into the ground at (x, y, z). `tumble` is how far it may have rolled over, radians. */
function lay(out: number[], faces: number[], x: number, y: number, z: number, size: number, r: (k: number) => number, tumble = 0.35) {
  const wide = size * (0.8 + 0.5 * r(1)), high = size * (0.4 + 0.45 * r(2)), long = size * (0.9 + 0.7 * r(3))
  const turn = r(4) * Math.PI * 2, lean = (r(5) - 0.5) * 2 * tumble, roll = (r(9) - 0.5) * 2 * tumble
  const { points, faces: hull } = stones[Math.floor(r(6) * stones.length)]
  const first = out.length / 3
  const placed = points.map(([a, b, c]) => {
    const px = a * wide, py = b * high, pz = c * long
    const qx = px * Math.cos(lean) - py * Math.sin(lean), qy = px * Math.sin(lean) + py * Math.cos(lean)
    const ry = qy * Math.cos(roll) - pz * Math.sin(roll), rz = qy * Math.sin(roll) + pz * Math.cos(roll)
    return [qx * Math.cos(turn) - rz * Math.sin(turn), ry, qx * Math.sin(turn) + rz * Math.cos(turn)]
  })
  const lowest = Math.min(...placed.map((point) => point[1]))
  for (const [px, py, pz] of placed) out.push(x + px, y + py - lowest * 0.62, z + pz)
  for (const face of hull) faces.push(first + face[0], first + face[1], first + face[2])
}

function piled(stones: readonly Fallen[], solid: boolean): RockMesh {
  const out: number[] = [], faces: number[] = []
  for (const stone of stones) {
    if (stone.solid === solid) lay(out, faces, stone.x, stone.y, stone.z, stone.size, (k) => hash2(stone.seed, k, 6530), 1.1)
  }
  return { positions: new Float32Array(out), indices: new Uint32Array(faces) }
}

function fallenBlocks(floor: RockMesh, map: Compiled, landings: readonly { x: number; z: number }[]): RockMesh {
  const { positions: p } = floor
  const out: number[] = [], faces: number[] = []
  for (let v = 0; v < p.length; v += 3) {
    const x = p[v], y = p[v + 1], z = p[v + 2]
    // Blocks come down in falls, with bare floor between.
    const fall = fbm(x, z, 21, 2, 6200)
    const chance = 0.012 + 0.34 * smoothstep(0.12, 0.6, fall)
    if (hash2(x, z, 6201) > chance) continue
    const ways = tubeWaysAt(x, z, map.tube)
    const edge = openingEdge(x, z, map)
    // On the slope outside, the ordinary rocks take over.
    if (!ways.length || edge < 1.5 || z > map.tube.points[1].z - 9) continue
    const inside = Math.min(...ways.map((way) => way.distance - way.width))
    if (inside > -0.3) continue
    if (landings.some((site) => Math.hypot(site.x - x, site.z - z) < clearSite)) continue
    const r = (k: number) => hash2(x, z, 6210 + k)
    // Many small, few large. The largest lie against the wall.
    const size = Math.min(0.35 + 1.9 * r(0) ** 3 * (0.4 + smoothstep(0.1, 0.5, fall)), 0.5 - inside * 0.7)
    if (ways.some((way) => way.distance - size < Math.min(clearLane, Math.max(narrowLane, way.width * 0.52)) - 0.5)) continue
    lay(out, faces, x + r(7) - 0.5, y, z + r(8) - 0.5, size, r)
  }
  return { positions: new Float32Array(out), indices: new Uint32Array(faces) }
}
