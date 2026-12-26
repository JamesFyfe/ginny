/**
 * The skylights' broken edges. The metre grid leaves their shafts as smooth curtains, up to 20 m
 * tall in one cell, so what is drawn there is cut finer and broken into beds and blocks.
 * It stays within `shaftRelief` of the smooth rock the physics uses.
 */
import { openingEdge, tubeDatum, tubeWaysAt, type Compiled } from './map.ts'
import { fbm, hash2, valueNoise } from './noise.ts'
import type { TerrainConfig } from './terrain.ts'
import { terrainHeight } from './terrain.ts'
import type { RockMesh } from './tube.ts'

/** Metres the drawn shaft may stand off the smooth one. */
export const shaftRelief = 0.38

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Metres from the nearest skylight's nominal edge. Leaves the mouth out. */
export function fromSkylight(x: number, z: number, map: Compiled): number {
  return Math.min(...map.skylights.map(({ p, radius }) => Math.hypot(x - p.x, z - p.z) - radius))
}

/** Beds of lava a few metres thick, split by joints into blocks that stand out or have dropped away. */
function relief(x: number, y: number, z: number): number {
  const level = (y + 0.7 * fbm(x, z, 7, 2, 6400)) / 1.7
  const bed = Math.floor(level), part = level - bed
  const block = valueNoise(x / 0.95 + bed * 7.31, z / 0.95 - bed * 3.77, 6410)
  const crumb = valueNoise(x / 0.4 + y * 1.9, z / 0.4 - y * 1.3, 6411)
  // The foot of each bed weathers back under the one below's top.
  const undercut = smoothstep(0, 0.22, part) * (1 - 0.35 * smoothstep(0.86, 1, part))
  return Math.max(-1, Math.min(1, (smoothstep(0.3, 0.6, block) * 1.35 + 0.5 * crumb) * undercut - 0.75))
}

/**
 * Cut long triangles near the skylights and rough them up. Every cut depends only on the edge
 * it lies on, so neighbours match. Original vertices keep their numbers and heights.
 */
export function breakShaft(mesh: RockMesh, normals: Float32Array, map: Compiled, fade: readonly [from: number, to: number]): RockMesh {
  const p = Array.from(mesh.positions), n = Array.from(normals)
  const near = (v: number) => fromSkylight(p[v * 3], p[v * 3 + 2], map) < 15
  const zone: boolean[] = []
  for (let v = 0; v < p.length / 3; v += 1) zone.push(near(v))
  if (!zone.includes(true)) return mesh
  let faces = Array.from(mesh.indices)
  for (let pass = 0; pass < 6; pass += 1) {
    const middles = new Map<number, number>()
    const count = p.length / 3
    const middle = (a: number, b: number) => {
      if (!zone[a] || !zone[b]) return -1
      const long = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
      if (long < 1.45) return -1
      const key = Math.min(a, b) * count + Math.max(a, b)
      const known = middles.get(key)
      if (known !== undefined) return known
      const v = p.length / 3
      for (let c = 0; c < 3; c += 1) p.push((p[a * 3 + c] + p[b * 3 + c]) / 2)
      for (let c = 0; c < 3; c += 1) n.push((n[a * 3 + c] + n[b * 3 + c]) / 2)
      zone.push(true)
      middles.set(key, v)
      return v
    }
    const next: number[] = []
    for (let i = 0; i < faces.length; i += 3) {
      let [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]]
      let [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)]
      const cuts = Number(ab >= 0) + Number(bc >= 0) + Number(ca >= 0)
      if (cuts === 0) next.push(a, b, c)
      else if (cuts === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
      else {
        // Turn it until the only cut, or the only whole edge, is a–b.
        while ((ab >= 0) !== (cuts === 1)) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab]
        if (cuts === 1) next.push(a, ab, c, ab, b, c)
        else next.push(a, b, bc, a, bc, ca, ca, bc, c)
      }
    }
    faces = next
    if (!middles.size) break
  }
  for (let v = 0; v < zone.length; v += 1) {
    if (!zone[v]) continue
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2]
    const flat = Math.hypot(n[v * 3], n[v * 3 + 2])
    const steep = smoothstep(0.35, 0.8, flat / (Math.hypot(flat, n[v * 3 + 1]) || 1))
    const edge = openingEdge(x, z, map)
    // Nothing moves at the lip, where the plateau joins on.
    const weight = steep * smoothstep(0, 0.8, edge) * (1 - smoothstep(fade[0], fade[1], edge))
    if (weight <= 0) continue
    const out = shaftRelief * weight * relief(x, y, z)
    p[v * 3] = x + (n[v * 3] / flat) * out
    p[v * 3 + 2] = z + (n[v * 3 + 2] / flat) * out
  }
  return { positions: new Float32Array(p), indices: new Uint32Array(faces) }
}

/** A stone to place: where its middle is, half its longest side, and whether Ginny can hit it. */
export type Fallen = { x: number; y: number; z: number; size: number; solid: boolean; seed: number }

/** Largest stone too small to stop Ginny's feet. */
const pebble = 0.13

/**
 * What came down when the roof fell in: heaps of blocks along the foot of the shaft with
 * gravel between them, and broken rock round the hole above. `clear` gives the metres of
 * open ground at a point, negative where nothing solid may lie.
 */
export function collapse(config: TerrainConfig, map: Compiled, clear: (x: number, z: number) => number): { below: Fallen[]; above: Fallen[] } {
  const below: Fallen[] = [], above: Fallen[] = []
  for (const { p, radius } of map.skylights) {
    const reach = Math.ceil(radius + 17)
    for (let gx = -reach; gx <= reach; gx += 1) for (let gz = -reach; gz <= reach; gz += 1) {
      const x0 = Math.round(p.x) + gx, z0 = Math.round(p.z) + gz
      if (Math.hypot(gx, gz) > reach) continue
      for (let k = 0; k < 7; k += 1) {
        const r = (n: number) => hash2(x0 * 7 + k, z0, 6500 + n)
        const x = x0 + r(0) - 0.5, z = z0 + r(1) - 0.5
        const edge = openingEdge(x, z, map)
        const heap = fbm(x, z, 5, 2, 6520)
        const seed = Math.floor(r(2) * 1e6)
        // Thickest under the lip, thinning into the passage and toward the middle of the light.
        const under = 0.8 * smoothstep(-8, -1, edge) * (1 - smoothstep(3, 13, edge)) * (0.55 + 0.9 * smoothstep(-0.3, 0.4, heap))
        // The rim keeps crumbling. Bigger pieces lie close to it.
        const round = edge > 0.7 ? 0.42 * (1 - smoothstep(1, 15, edge + 5 * heap)) : 0
        if (r(3) > Math.max(under, round)) continue
        const ways = tubeWaysAt(x, z, map.tube)
        const inside = ways.length ? Math.min(...ways.map((way) => way.distance - way.width)) : 1
        if (edge < 13 && inside < 0.3) {
          if (r(3) > under) continue
          const floor = terrainHeight(x, z, config)
          if (floor > tubeDatum(z, map.tube) + 3.2) continue
          const big = 0.14 + 1 * r(4) ** 4 * (0.55 + smoothstep(-0.1, 0.4, heap))
          const room = clear(x, z)
          const size = room > 0.2 ? Math.min(big, room, 0.5 - inside * 0.7) : 0
          if (size > pebble && k < 3) below.push({ x, y: floor, z, size, solid: true, seed })
          else if (heap > -0.22 + 0.4 * r(6)) below.push({ x, y: floor, z, size: 0.025 + (pebble - 0.025) * r(5) ** 2.4, solid: false, seed })
        } else if (edge > 0.7 && k < 4) {
          if (r(3) > round) continue
          const size = 0.05 + (0.2 + 0.75 * (1 - smoothstep(1, 11, edge))) * r(4) ** 3
          above.push({ x, y: terrainHeight(x, z, config, true), z, size, solid: size > pebble, seed })
        }
      }
    }
  }
  return { below, above }
}
