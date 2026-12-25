import { compileMap, openingEdge, tubeDatum, tubeFloorAt, type CompiledTube } from './map.ts'
import { openingRim } from './rim.ts'
import { fbm } from './noise.ts'
import { terrainHeight, type TerrainConfig } from './terrain.ts'

export type RockMesh = { positions: Float32Array; indices: Uint32Array }
export type TubeSection = {
  ceiling: RockMesh
  surface: RockMesh
  floor: RockMesh
}

/** Vary the crown height, steepness and overhang independently. In
 * pinched sections the upper wall starts curving in just above the floor. */
function vault(x: number, z: number, ratio: number, edge: number, top: number, tube: CompiledTube) {
  const base = tubeDatum(z, tube)
  const height = tube.ceiling - tube.floor + 3.8 * fbm(x, z, 29, 3, 761)
  const exponent = 2.8 + 2 * fbm(x, z, 17, 2, 780)
  const shoulder = Math.min(1, ratio) ** exponent
  const ribs = fbm(x, z, 5, 4, 783) * 2.4 + fbm(x, z, 1.6, 2, 789) * 0.95
  const arch = base + Math.max(0, height * (1 - shoulder) + ribs)
  // Roll the broken lip into a steep shaft, then ease into the vault.
  const span = 4.5 + 1.5 * fbm(x, z, 8, 3, 792)
  const t = Math.max(0, Math.min(1, edge / span))
  return top + (Math.min(top - 0.5, arch) - top) * Math.sqrt(t * (2 - t))
}

/**
 * The tube's open space at a point: its floor, its roof and the surface over it, or null where
 * there is only rock. Under a skylight the roof is the surface.
 */
export function tubeSpace(x: number, z: number, config: TerrainConfig): { floor: number; roof: number; top: number } | null {
  if (!config.map) return null
  const map = compileMap(config.map)
  const hit = tubeFloorAt(x, z, map.tube, 3)
  if (!hit) return null
  const edge = openingEdge(x, z, map)
  const top = terrainHeight(x, z, config, true)
  const floor = terrainHeight(x, z, config)
  const roof = edge <= 0 ? top : vault(x, z, hit.distance / hit.width, edge, top, map.tube)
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
  const start = Math.floor(tube.reach.minX - margin)
  const end = Math.ceil(tube.reach.maxX + margin)
  for (let left = start; left < end; left += 96) {
    const top: number[] = [], roof: number[] = [], floor: number[] = []
    const lower: number[] = []
    const edgeDistances: number[] = []
    // Restrict grid work to the segments crossing this section.
    const zs: number[] = []
    for (let i = 1; i < tube.points.length; i++) {
      const a = tube.points[i - 1]
      const b = tube.points[i]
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
        const hit = tubeFloorAt(x, z, tube, 3)
        if (!hit && edge > 10) continue
        if (z > tube.points[1].z + 4) continue
        const y = terrainHeight(x, z, config, true)
        const bottom = hit || edge < 5 ? terrainHeight(x, z, config) : y
        const d = hit ? hit.distance / hit.width : 1
        const ceiling = vault(x, z, d, edge, y, tube)
        const v = edgeDistances.length
        column.set(z, v)
        edgeDistances.push(edge)
        top.push(x, y, z)
        roof.push(x, ceiling, z)
        // Bury the ends of the lower wall in the arch, never in the surface.
        const cap = tubeDatum(z, tube) + tube.ceiling - tube.floor + 4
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
  return tubeSections(config).flatMap(({ surface, ceiling }) => [
    { ...surface, kind: 'mesh' as const, surface: 'ground' as const },
    { ...ceiling, kind: 'mesh' as const, surface: 'rock' as const },
  ])
}
