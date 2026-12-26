import { compileMap, fromPillar, openingEdge, pillarWaist, tubeDatum, tubeWaysAt, type CompiledTube, type TubeHit } from './map.ts'
import { tubeDressing } from './tubeDetail.ts'
import { openingRim } from './rim.ts'
import { fbm } from './noise.ts'
import { terrainHeight, type TerrainConfig } from './terrain.ts'

export type RockMesh = { positions: Float32Array; indices: Uint32Array }
export type TubeSection = {
  ceiling: RockMesh
  surface: RockMesh
  floor: RockMesh
}

/** The roof: a rounded arch over each passage, joined where they meet, with the crown's height, its lean and its ribs all varying. */
function vault(x: number, z: number, ways: readonly TubeHit[], edge: number, top: number, tube: CompiledTube) {
  const base = tubeDatum(z, tube)
  const ribs = fbm(x, z, 6, 4, 783) * 2 + fbm(x, z, 1.7, 2, 789) * 0.6
  const lean = fbm(x, z, 23, 2, 787)
  let open = 0
  for (const { distance, width, height } of ways) {
    const ratio = distance / width
    if (ratio >= 1) continue
    // Rounder here, squarer there. Nowhere a tent.
    const narrow = Math.max(0, Math.min(1, (8 - width) / 4))
    const round = 2.3 + 1.3 * fbm(x, z, 19, 2, 780) + narrow
    open = Math.max(open, (height + 2.2 * lean * (1 - narrow * 0.6)) * (1 - ratio ** round) ** (0.6 - 0.18 * narrow))
  }
  open += ribs * Math.min(1, open / 3)
  for (const pillar of tube.pillars) {
    // Drawn in at the waist, flaring into the roof. Its foot is in map.ts.
    const out = fromPillar(x, z, pillar)
    if (out < 4) open = out < 0 ? pillarWaist + out * 9 : pillarWaist + (open - pillarWaist) * Math.sqrt(out / 4)
  }
  const arch = base + Math.max(0, open)
  // Roll the broken lip into a steep shaft, then ease into the vault.
  const span = 4.5 + 1.5 * fbm(x, z, 8, 3, 792)
  const t = Math.max(0, Math.min(1, edge / span))
  const roof = 0.5 + 1.8 * t
  return top + (Math.min(top - roof, arch) - top) * Math.sqrt(t * (2 - t))
}

/** Metres from the nearest wall, negative inside a passage. */
function fromWall(ways: readonly TubeHit[]) {
  let least = Infinity
  for (const way of ways) least = Math.min(least, way.distance - way.width)
  return least
}

/** A grid point close to a wall, moved to a whole number of metres from it. Left on the grid, a wall that runs across it climbs in steps. */
function onWall(x: number, z: number, ways: readonly TubeHit[], edge: number, tube: CompiledTube): [number, number] {
  const away = fromWall(ways)
  if (edge < 6 || away > 0.5 || away < -2.5) return [x, z]
  const dx = fromWall(tubeWaysAt(x + 0.5, z, tube, 3)) - fromWall(tubeWaysAt(x - 0.5, z, tube, 3))
  const dz = fromWall(tubeWaysAt(x, z + 0.5, tube, 3)) - fromWall(tubeWaysAt(x, z - 0.5, tube, 3))
  const slope = Math.hypot(dx, dz)
  if (!(slope > 0.4)) return [x, z]
  const move = Math.max(-0.75, Math.min(0.75, (away - Math.round(away)) / slope)) / slope
  return [x - dx * move, z - dz * move]
}

/**
 * The tube's open space at a point: its floor, its roof and the surface over it, or null where
 * there is only rock. Under a skylight the roof is the surface.
 */
export function tubeSpace(x: number, z: number, config: TerrainConfig): { floor: number; roof: number; top: number } | null {
  if (!config.map) return null
  const map = compileMap(config.map)
  const ways = tubeWaysAt(x, z, map.tube, 3)
  if (!ways.length) return null
  const edge = openingEdge(x, z, map)
  const top = terrainHeight(x, z, config, true)
  const floor = terrainHeight(x, z, config)
  const roof = edge <= 0 ? top : vault(x, z, ways, edge, top, map.tube)
  return roof - floor > 0.5 ? { floor, roof, top } : null
}

const cache = new WeakMap<TerrainConfig, TubeSection[]>()

/** Same metre grid and diagonal as the streamed ground. Only the lower
 * faces are drawn here. The upper faces fill the gap in the physics field. */
export function tubeSections(config: TerrainConfig): TubeSection[] {
  const known = cache.get(config)
  if (known) return known
  if (!config.map) return []
  const map = compileMap(config.map)
  const { tube } = map
  const sections: TubeSection[] = []
  const margin = Math.max(tube.halfWidth, ...map.skylights.map(s => s.radius)) + 28
  const tallest = Math.max(...tube.ways.map((way) => way.height)) * 1.42 + Math.max(...tube.halls.map((hall) => hall.higher))
  const start = Math.floor(tube.reach.minX - margin)
  const end = Math.ceil(tube.reach.maxX + margin)
  for (let left = start; left < end; left += 96) {
    const top: number[] = [], roof: number[] = [], floor: number[] = []
    const lower: number[] = []
    const edgeDistances: number[] = []
    // Restrict grid work to the segments crossing this section.
    const zs: number[] = []
    for (const { points } of tube.ways) for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      if (Math.max(a.x, b.x) < left - margin || Math.min(a.x, b.x) > left + 96 + margin) continue
      zs.push(a.z, b.z)
    }
    const z0 = Math.floor(Math.min(...zs) - margin)
    const z1 = Math.ceil(Math.max(...zs) + margin)
    let previous = new Map<number, number>()
    for (let x = left; x <= left + 96; x++) {
      const column = new Map<number, number>()
      for (let z = z0; z <= z1; z++) {
        const edge = openingEdge(x, z, map)
        const ways = tubeWaysAt(x, z, tube, 3)
        if (!ways.length && edge > 10) continue
        if (z > tube.points[1].z + 7) continue
        const y = terrainHeight(x, z, config, true)
        const bottom = ways.length || edge < 5 ? terrainHeight(x, z, config) : y
        const [wx, wz] = onWall(x, z, ways, edge, tube)
        const ceiling = wx === x && wz === z ? vault(x, z, ways, edge, y, tube) : vault(wx, wz, tubeWaysAt(wx, wz, tube, 3), edge, y, tube)
        const v = edgeDistances.length
        column.set(z, v)
        edgeDistances.push(edge)
        top.push(x, y, z)
        roof.push(wx, ceiling, wz)
        // Bury the ends of the lower wall in the arch, never in the surface.
        const cap = tubeDatum(z, tube) + tallest + 4
        // Rejoin the hillside exactly at the fan. Elsewhere keep the lower
        // mesh below the plateau to avoid flicker when terrain LOD changes.
        floor.push(x, edge <= 0 ? bottom : Math.min(bottom, cap, y - 0.3), z)
        const a = previous.get(z - 1), b = previous.get(z), c = column.get(z - 1)
        if (b === undefined || c === undefined) continue
        if (a !== undefined) lower.push(a, b, c)
        lower.push(b, v, c)
      }
      previous = column
    }
    if (!lower.length) continue
    const clip = openingRim(edgeDistances, edgeDistances.length)
    for (let i = 0; i < lower.length; i += 3) {
      clip.triangle(lower[i], lower[i + 1], lower[i + 2])
    }
    const plateau = new Float32Array(top)
    sections.push({
      surface: { positions: clip.extend(plateau, 3), indices: new Uint32Array(clip.indices) },
      ceiling: { positions: clip.extend(new Float32Array(roof), 3, plateau), indices: new Uint32Array(clip.indices.reverse()) },
      floor: { positions: new Float32Array(floor), indices: new Uint32Array(lower) },
    })
  }
  cache.set(config, sections)
  return sections
}

export function tubeRoofObstacles(config: TerrainConfig) {
  const roofs = tubeSections(config).flatMap(({ surface, ceiling }) => [
    { ...surface, kind: 'mesh' as const, surface: 'ground' as const },
    { ...ceiling, kind: 'mesh' as const, surface: 'rock' as const },
  ])
  const { blocks, rim, stacks } = tubeDressing(config)
  const loose = [...blocks, ...rim, ...stacks].filter((mesh) => mesh.indices.length)
  return [...roofs, ...loose.map(({ positions, indices }) => ({ positions, indices, kind: 'mesh' as const, surface: 'rock' as const }))]
}
