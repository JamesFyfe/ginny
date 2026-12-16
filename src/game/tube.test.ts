import { beforeAll, describe, expect, it } from 'vitest'
import { mapLayout, plan } from '../config/map.ts'
import { createPrimitiveSolids, initRapier } from './physics.ts'
import { tubeRoofObstacles } from './tube.ts'

describe('Umbra Tube roof collision', () => {
  beforeAll(async () => {
    await initRapier()
  })

  it('stops the craft at the ceiling between skylights, and not under a skylight', () => {
    const world = createPrimitiveSolids(tubeRoofObstacles(mapLayout))
    const [a, b] = [plan(mapLayout.tube.points[1]), plan(mapLayout.tube.points[2])]
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    const ceiling = mapLayout.tube.ceiling
    const push = world.pushSphere({ x: mid.x, y: ceiling - 0.2, z: mid.z }, 0.5)
    expect(push).not.toBeNull()
    expect(push!.normal.y).toBeLessThan(-0.9)
    expect(world.pushSphere({ x: mid.x, y: ceiling - 2, z: mid.z }, 0.5)).toBeNull()
    // Middle Eye is open: nothing to hit on the way out.
    const eye = plan(mapLayout.skylights[1].at)
    expect(world.pushSphere({ x: eye.x, y: ceiling, z: eye.z }, 0.5)).toBeNull()
    world.free()
  })
})
