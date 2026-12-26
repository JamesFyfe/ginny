import { beforeAll, describe, expect, it } from 'vitest'
import { mapLayout, plan } from '../config/map.ts'
import { compileMap, resamplePolyline } from './map.ts'
import { surfaceHeight, terrainHeight } from './terrain.ts'
import { createPrimitiveSolids, initRapier } from './physics.ts'
import { terrainTuning } from '../config/tuning.ts'
import { tubeRoofObstacles, tubeSections } from './tube.ts'

describe('The lava tube roof collision', () => {
  beforeAll(async () => {
    await initRapier()
  })

  it('stops the craft at the ceiling between skylights, and not under a skylight', () => {
    const world = createPrimitiveSolids(tubeRoofObstacles(terrainTuning))
    const mid = plan([2785, 1074])
    const vertices = tubeSections(terrainTuning).flatMap(s => Array.from(s.ceiling.positions))
    const index = vertices.findIndex((x, i) => i % 3 === 0 && x === mid.x && vertices[i + 2] === mid.z)
    expect(index).toBeGreaterThanOrEqual(0)
    const ceiling = vertices[index + 1]
    const push = world.pushSphere({ x: mid.x, y: ceiling - 0.2, z: mid.z }, 0.5)
    expect(push).not.toBeNull()
    expect(push!.normal.y).toBeLessThan(-0.65)
    expect(world.pushSphere({ x: mid.x, y: ceiling - 2, z: mid.z }, 0.5)).toBeNull()
    const top = surfaceHeight(mid.x, mid.z, terrainTuning)
    expect(world.pushSphere({ ...mid, y: top + 0.2 }, 0.5)?.normal.y).toBeGreaterThan(0.9)
    for (const light of mapLayout.skylights) {
      const eye = plan(light.at)
      for (let y = 287; y < 315; y++) {
        expect(world.pushSphere({ ...eye, y }, 0.5), light.name).toBeNull()
      }
    }
    // Enter from the lake and fly under the lip without crossing an invisible wall.
    const lip = plan(mapLayout.tube.points[1])
    for (let offset = -12; offset <= 32; offset++) {
      const y = mapLayout.tube.floor - mapLayout.tube.outletDrop + 5
      expect(world.pushSphere({ x: lip.x, y, z: lip.z + offset }, 1)).toBeNull()
    }
    world.free()
  })

  it('lets the craft fly every passage from end to end', () => {
    const { tube } = compileMap(terrainTuning.map)
    const world = createPrimitiveSolids(tubeRoofObstacles(terrainTuning))
    tube.ways.forEach((way, k) => {
      // The main tube is blocked by the cave-in at its far end.
      const points = resamplePolyline(way.points, 1).slice(0, k ? undefined : -60)
      for (const { x, z } of points) {
        if (tube.pillars.some(({ p, radius }) => Math.hypot(x - p.x, z - p.z) < radius + 4)) continue
        const y = terrainHeight(x, z, terrainTuning) + 1.9
        expect(world.pushSphere({ x, y, z }, 0.8), `passage ${k} at ${x.toFixed(0)},${(-z).toFixed(0)}`).toBeNull()
      }
    })
    world.free()
  })
})
