/**
 * Ledges cut into the drawn ground, so layered cliffs show steps against the sky.
 * Steep triangles are sliced level at each bed of strata.ts, the hard beds pushed out
 * and the soft ones back. Only the picture changes: the physics keeps the smooth
 * surface. Ledges stand out of it by less than they wear back, so Ginny rarely
 * passes through rock she can see.
 */
import { compileMap, hillCover, type HillCover } from './map.ts'
import { valueNoise } from './noise.ts'
import { contacts, gorges, lavaBeds, lavaFadeIn, lavaFill, strata, strataHeight, strataLevels, type Bed } from './strata.ts'
import { chunkSize, type ChunkArrays } from './terrainChunks.ts'
import type { TerrainConfig } from './terrain.ts'

/** Metres a hard bed may stand out of the smooth surface, and a soft one wear back. */
export const ledgeReach = { out: 0.35, back: 0.95 }
/** Thinnest bed cut into each level of detail, metres. The shader draws the finer ones (scene/strataRelief.ts). Coarser levels keep the smooth face. */
const thinnest = [1, 1, 2]
/** Beds that stand out nearly alike are cut as one. */
const alike = 0.16
/** Half the height of the step between two beds, metres. */
const step = 0.05
/** Metres from a chunk's border over which the ledges grow to full depth. */
const borderFade = 5

/** Levels where the ground steps in or out, bottom to top. Bed n lies under cut n, and the last over them all. */
type Column = { cuts: number[]; outs: number[] }

const river = strata.filter((bed) => bed.facies === 'river')

/** What a chunk's cliffs are made of: lake beds, river beds, those under the lava, or lava all the way down. */
const stacks = {
  lake: strata.filter((bed) => bed.facies === 'lake'),
  river,
  capped: [...river.filter((bed) => bed.from < contacts.lava).map((bed) => ({ ...bed, to: Math.min(bed.to, contacts.lava) })), ...lavaFrom(0, 4)],
  lava: lavaFrom(-2, 4),
} satisfies Record<string, readonly Bed[]>

function lavaFrom(first: number, last: number): Bed[] {
  return Array.from({ length: last - first }, (_, n) => lavaBeds.map((bed) => (
    { ...bed, from: bed.from + (first + n) * strataHeight, to: bed.to + (first + n) * strataHeight }))).flat()
}

const columns = new Map<string, Column>()

/** The column with beds thinner than `least` joined to the one below, and where it steps in or out. */
function columnOf(stack: keyof typeof stacks, least: number): Column {
  const key = `${stack} ${least}`
  const known = columns.get(key)
  if (known) return known
  const beds: { from: number; to: number; out: number }[] = []
  for (const bed of stacks[stack]) {
    const last = beds.at(-1)
    if (last && (last.to - last.from < least || bed.to - bed.from < least || Math.abs(last.out - bed.out) < alike)) {
      const a = last.to - last.from, b = bed.to - bed.from
      last.out = (last.out * a + bed.out * b) / (a + b)
      last.to = bed.to
    } else beds.push({ from: bed.from, to: bed.to, out: bed.out })
  }
  const column = { cuts: beds.slice(1).map((bed) => bed.from), outs: beds.map((bed) => bed.out) }
  columns.set(key, column)
  return column
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** How far the ground belongs to the canyon. The same box as in scene/terrainMaterial.ts. */
function gorgeCover(x: number, z: number): number {
  return Math.max(...gorges.map(({ east, north }) => smoothstep(east[0], east[1], x) * (1 - smoothstep(east[2], east[3], x))
    * smoothstep(north[0], north[1], -z) * (1 - smoothstep(north[2], north[3], -z))))
}

/** Slice the layered cliffs of a finished chunk. Returns the chunk itself where it has none. */
export function cutLedges(chunk: ChunkArrays, config: TerrainConfig): ChunkArrays {
  const least = thinnest[chunk.lod]
  if (least === undefined || !config.map) return chunk
  const cells = Math.sqrt(chunk.positions.length / 3 + 8) - 3
  // Broken openings in the lava plateau have a rim of their own, and no beds.
  if (!Number.isInteger(cells)) return chunk
  const grid = (cells + 1) ** 2
  const { positions, normals, colors, tracks, wheels, indices } = chunk
  const map = compileMap(config.map)
  const weight = new Float32Array(grid)
  const level = new Float32Array(grid)
  const lakeLevel = new Float32Array(grid)
  /** Metres over the top of the lake beds. */
  const above = new Float32Array(grid)
  let lakeShare = 0
  const hill: HillCover = { cover: 0, dip: 0, from: 0, to: 0 }
  const minX = chunk.ix * chunkSize, minZ = chunk.iz * chunkSize
  let any = false
  for (let v = 0; v < grid; v += 1) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2]
    const steep = 1 - smoothstep(0.45, 0.78, normals[v * 3 + 1])
    const gorge = gorgeCover(x, z)
    let cover = gorge
    let dip = 0
    if (steep > 0 || gorge < 1) {
      hillCover(x, z, map, hill)
      cover = Math.max(gorge, hill.cover)
      if (hill.dip) dip = hill.dip * smoothstep(hill.from - 1.5, hill.from + 1.5, y) * (1 - smoothstep(hill.to - 1.5, hill.to + 1.5, y))
    }
    const levels = strataLevels(x, y, z, dip)
    level[v] = levels.river
    lakeLevel[v] = levels.lake
    above[v] = levels.above
    // The neighbour may be drawn at another level, so meet it on the smooth surface.
    const rim = Math.min(x - minX, minX + chunkSize - x, z - minZ, minZ + chunkSize - z)
    weight[v] = steep * cover * smoothstep(0, borderFade, rim)
    if (weight[v] > 0) any = true
    lakeShare += weight[v] * Math.sign(-levels.above)
  }
  if (!any) return chunk

  // One column to a chunk. Its neighbours meet it on the smooth surface, so theirs may differ.
  const lip = map.tube.points[1]
  const midX = minX + chunkSize / 2, midZ = minZ + chunkSize / 2
  const stack = Math.hypot(midX - lip.x, midZ - lip.z) < (lavaFill.from + lavaFill.to) / 2 ? 'lava'
    : midX > (lavaFadeIn.from + lavaFadeIn.to) / 2 ? 'capped' : lakeShare > 0 ? 'lake' : 'river'
  // The lake beds and the river beds over them lie at different angles. A chunk is cut along the kind it
  // has more of, and the other keeps its smooth face.
  if (stack === 'lake') level.set(lakeLevel)
  if (stack !== 'lava') for (let v = 0; v < grid; v += 1) weight[v] *= smoothstep(0, 4, stack === 'lake' ? -above[v] : above[v])
  const { cuts, outs } = columnOf(stack, least)
  /** The first cut whose step reaches over a level. */
  const firstCut = (height: number) => {
    let low = 0, high = cuts.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (cuts[middle] + step > height) high = middle
      else low = middle + 1
    }
    return low
  }
  // No corner may lie within a step, so that the triangles round it all cut their shared edges alike.
  for (let v = 0; v < grid; v += 1) {
    const near = firstCut(level[v] - 0.2 * step)
    if (near === cuts.length) continue
    const off = level[v] - cuts[near]
    if (Math.abs(off) < step * 1.1) level[v] = cuts[near] + (off < 0 ? -1.1 : 1.1) * step
  }
  const attributes = [positions, normals, colors, tracks, wheels]
  const grown = attributes.map((array) => Array.from(array))
  const [gp, gn] = grown
  const faces: number[] = []

  /** Metres a point stands out for the bed it is in, negative back. */
  const reachOf = (x: number, z: number, w: number, bed: number) => {
    const seed = 5100 + bed
    // Ledges run out along the wall and break into blocks.
    const uneven = 0.75 * valueNoise(x / 11, z / 11, seed) + 0.35 * valueNoise(x / 2.7, z / 2.7, seed + 50)
    const out = Math.max(-1, Math.min(1, (outs[bed] - 0.45) * 2.4 + (uneven - 0.55) * 1.5))
    return w * out * (out > 0 ? ledgeReach.out : ledgeReach.back)
  }
  const push = (v: number, reach: number) => {
    const nx = gn[v * 3], nz = gn[v * 3 + 2]
    const flat = Math.hypot(nx, nz)
    if (flat < 1e-3) return
    gp[v * 3] += (nx / flat) * reach
    gp[v * 3 + 2] += (nz / flat) * reach
  }

  const points = new Map<string, number>()
  /** The point where an edge crosses a cut: `part` 0 under the step, 1 over it, 2 and 3 the same two as corners of the step itself. */
  const crossing = (p: number, q: number, n: number, part: number): number => {
    const a = Math.min(p, q), b = Math.max(p, q)
    const key = `${a},${b},${n},${part}`
    const known = points.get(key)
    if (known !== undefined) return known
    const over = part % 2
    const height = cuts[n] + (over ? step : -step)
    const t = Math.min(1, Math.max(0, (height - level[a]) / (level[b] - level[a])))
    const v = gp.length / 3
    for (let s = 0; s < attributes.length; s += 1) {
      for (let c = 0; c < 3; c += 1) grown[s].push(attributes[s][a * 3 + c] * (1 - t) + attributes[s][b * 3 + c] * t)
    }
    const length = Math.hypot(gn[v * 3], gn[v * 3 + 1], gn[v * 3 + 2]) || 1
    for (let c = 0; c < 3; c += 1) gn[v * 3 + c] /= length
    const w = weight[a] * (1 - t) + weight[b] * t
    if (w > 0) {
      const x = gp[v * 3], z = gp[v * 3 + 2]
      const under = reachOf(x, z, w, n)
      const above = reachOf(x, z, w, n + 1)
      push(v, over ? above : under)
      if (part > 1) {
        // A shelf catches dust. An overhang looks down.
        const shelf = Math.max(-1, Math.min(1, (under - above) / 0.4))
        const up = 0.8 * shelf
        const l = Math.hypot(gn[v * 3], gn[v * 3 + 1] + up, gn[v * 3 + 2]) || 1
        gn[v * 3] /= l
        gn[v * 3 + 1] = (gn[v * 3 + 1] + up) / l
        gn[v * 3 + 2] /= l
      }
    }
    points.set(key, v)
    return v
  }

  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]]
    if (tri.some((v) => v >= grid) || tri.every((v) => weight[v] <= 0)) {
      faces.push(...tri)
      continue
    }
    // Lowest corner first, keeping the winding.
    let low = 0
    for (let k = 1; k < 3; k += 1) if (level[tri[k]] < level[tri[low]]) low = k
    const a = tri[low], b = tri[(low + 1) % 3], c = tri[(low + 2) % 3]
    const top = Math.max(level[b], level[c])
    // Two chains of points climb from a to the top corner, one each side.
    const right: number[] = [a], left: number[] = [a]
    const middle = level[b] <= level[c] ? b : c
    const peak = middle === b ? c : b
    let passed = false
    const flush = (rightNext: number[], leftNext: number[]) => {
      // Fill between the last points and the next ones on both sides.
      let r = right.at(-1)!, l = left.at(-1)!
      for (const next of rightNext) {
        if (r !== l) faces.push(r, next, l)
        r = next
      }
      for (const next of leftNext) {
        if (r !== l || l !== next) faces.push(r, next, l)
        l = next
      }
      right.push(r)
      left.push(l)
    }
    for (let n = firstCut(level[a]); n < cuts.length && cuts[n] + step < top; n += 1) {
      const height = cuts[n]
      // A corner within the step itself is left on its own side of it.
      const before = !passed && height > level[middle]
      const strip = (part: number) => {
        const onLong = crossing(a, peak, n, part)
        const onShort = passed || before ? crossing(middle, peak, n, part) : crossing(a, middle, n, part)
        return middle === b ? { r: onShort, l: onLong } : { r: onLong, l: onShort }
      }
      const under = strip(0)
      if (before) {
        if (middle === b) flush([middle, under.r], [under.l])
        else flush([under.r], [middle, under.l])
        passed = true
      } else flush([under.r], [under.l])
      const lower = strip(2), upper = strip(3)
      faces.push(lower.r, upper.r, lower.l, upper.r, upper.l, lower.l)
      const over = strip(1)
      right.push(over.r)
      left.push(over.l)
    }
    if (!passed) {
      if (middle === b) flush([middle, peak], [])
      else flush([], [middle, peak])
    } else flush([peak], [])
  }
  for (let v = 0; v < grid; v += 1) {
    if (weight[v] > 0) push(v, reachOf(gp[v * 3], gp[v * 3 + 2], weight[v], firstCut(level[v])))
  }

  return {
    ...chunk,
    positions: new Float32Array(gp),
    normals: new Float32Array(gn),
    colors: new Float32Array(grown[2]),
    tracks: new Float32Array(grown[3]),
    wheels: new Float32Array(grown[4]),
    indices: new Uint32Array(faces),
  }
}
