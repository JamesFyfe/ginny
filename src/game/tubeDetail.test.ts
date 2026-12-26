import { describe, expect, it } from 'vitest'
import { deposits } from '../config/deposits.ts'
import { mapLayout } from '../config/map.ts'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { compileMap, openingEdge, resamplePolyline, tubeDatum, tubeFloorAt, tubeToDaylight } from './map.ts'
import { tubeSections, tubeSpace } from './tube.ts'
import { curbReach, narrowLane, tubeDressing, tubeParts } from './tubeDetail.ts'

const map = compileMap(terrainTuning.map)
const { tube } = map
const branches = tube.ways.slice(1)

describe('side passages', () => {
  it('each open from the main tube, and the loops come back to it', () => {
    expect(branches.map((way) => way.loops)).toEqual([true, true, false, false, false])
    for (const way of branches) {
      expect(tubeFloorAt(way.points[0].x, way.points[0].z, { ...tube, ways: tube.ways.slice(0, 1) })!.distance).toBeLessThan(1.5)
    }
  })

  it('leave room to fly from end to end, under solid rock', () => {
    branches.forEach((way, k) => {
      const { name } = mapLayout.tube.branches[k]
      for (const { x, z } of resamplePolyline(way.points, 1)) {
        const at = `${name} ${Math.round(x)},${Math.round(-z)}`
        const pillar = tube.pillars.some(({ p, radius }) => Math.hypot(x - p.x, z - p.z) < radius + 4)
        if (pillar) continue
        const space = tubeSpace(x, z, terrainTuning)!
        expect(space, at).not.toBeNull()
        expect(space.roof - space.floor, at).toBeGreaterThan(2.8)
        if (openingEdge(x, z, map) > 8) expect(space.top - space.roof, at).toBeGreaterThan(2)
        // Room to either side too, so a wall never closes the way.
        for (const side of [-1, 1]) {
          const beside = [tubeSpace(x + side, z, terrainTuning), tubeSpace(x, z + side, terrainTuning)]
          for (const s of beside) expect(s ? s.roof - s.floor : 0, at).toBeGreaterThan(2)
        }
      }
    })
  })

  it('get daylight only round the corner from the main tube', () => {
    for (const way of branches.filter((branch) => !branch.loops)) {
      const end = way.points[way.points.length - 1]
      expect(tubeToDaylight(end.x, end.z, map)).toBeGreaterThan(tubeToDaylight(way.points[0].x, way.points[0].z, map) + way.length - 3)
    }
  })
})

describe('the drawn tube', () => {
  const parts = tubeParts(terrainTuning)

  it('has no holes where ledges are cut into the walls', () => {
    parts.forEach(({ ceiling: { positions: p, indices } }, i) => {
      const xs = tubeSections(terrainTuning)[i].floor.positions.filter((_, k) => k % 3 === 0)
      let left = Infinity, right = -Infinity
      for (const x of xs) {
        left = Math.min(left, x)
        right = Math.max(right, x)
      }
      const uses = new Map<number, number>()
      const count = p.length / 3
      for (let t = 0; t < indices.length; t += 3) {
        for (let e = 0; e < 3; e += 1) {
          const a = indices[t + e], b = indices[t + ((e + 1) % 3)]
          const key = Math.min(a, b) * count + Math.max(a, b)
          uses.set(key, (uses.get(key) ?? 0) + 1)
        }
      }
      let open = 0
      for (const [key, times] of uses) {
        if (times > 1) continue
        const v = Math.floor(key / count) * 3
        const x = p[v], y = p[v + 1], z = p[v + 2]
        // Sections end on their borders, sky begins at the rims, and the outermost cells are buried.
        if (x < left + 2 || x > right - 2 || openingEdge(x, z, map) < 1 || y < tubeDatum(z, tube) + 0.2) continue
        open += 1
      }
      expect(open, `section ${i}`).toBe(0)
    })
  })

  it('joins its sections without a gap', () => {
    // Every point of one section's border is in the next one too.
    for (let i = 1; i < parts.length; i += 1) {
      const before = tubeSections(terrainTuning)[i - 1].floor.positions
      let right = -Infinity
      for (let v = 0; v < before.length; v += 3) right = Math.max(right, before[v])
      const border = (part: (typeof parts)[number]) => {
        const p = part.ceiling.positions
        const points = new Set<string>()
        for (let v = 0; v < p.length; v += 3) if (p[v] === right) points.add(`${p[v + 1].toFixed(3)},${p[v + 2].toFixed(3)}`)
        return points
      }
      const here = border(parts[i - 1]), next = border(parts[i])
      expect(here.size).toBeGreaterThan(10)
      expect([...here].filter((point) => !next.has(point)), `border ${i}`).toEqual([])
    }
  })

  it('keeps its ledges close to the rock the physics uses', () => {
    parts.forEach(({ ceiling }, i) => {
      const smooth = tubeSections(terrainTuning)[i].ceiling.positions
      for (let v = 0; v < smooth.length; v += 3) {
        expect(Math.hypot(ceiling.positions[v] - smooth[v], ceiling.positions[v + 2] - smooth[v + 2])).toBeLessThanOrEqual(curbReach + 0.02)
        expect(ceiling.positions[v + 1]).toBeCloseTo(smooth[v + 1], 4)
      }
    })
  })

  it('keeps fallen blocks off the way through and off everywhere Ginny lands', () => {
    const blocks = tubeDressing(terrainTuning).blocks
    expect(blocks.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0)).toBeGreaterThan(3000)
    const landings = [...Object.values(sites), ...deposits]
    let least = Infinity, clear = Infinity
    for (const { positions: p } of blocks) {
      for (let v = 0; v < p.length; v += 3) {
        const hit = tubeFloorAt(p[v], p[v + 2], tube)
        if (hit) least = Math.min(least, hit.distance)
        for (const site of landings) clear = Math.min(clear, Math.hypot(site.x - p[v], site.z - p[v + 2]))
      }
    }
    expect(least).toBeGreaterThan(narrowLane - 1)
    expect(clear).toBeGreaterThan(5)
  })
})
