import { DirectionalLight, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { rockLodSettings } from '../config/rocks.ts'
import { buildLodGrid } from '../game/rockLod.ts'
import { hash2 } from '../game/noise.ts'
import { rockBall, type RockVariantData } from './rockInstances.ts'
import { RockVisibility } from './rockVisibility.ts'

describe('rock visibility', () => {
  it('keeps the edge of the view covered between batch updates', () => {
    const camera = new PerspectiveCamera(60, 1, 0.1, 500)
    const visible = new RockVisibility()
    expect(visible.update(camera, null, false)).toBe(true)
    expect(visible.includes(0, 0, -100, 1)).toBe(true)
    expect(visible.includes(0, 0, 100, 1)).toBe(false)
    expect(visible.includes(66, 0, -100, 1)).toBe(true)
    camera.rotation.y = -0.08
    camera.position.x = 1
    expect(visible.update(camera, null, false)).toBe(false)
    camera.rotation.y = Math.PI
    expect(visible.update(camera, null, false)).toBe(true)
    expect(visible.includes(0, 0, 100, 1)).toBe(true)
    camera.fov = 30
    camera.updateProjectionMatrix()
    expect(visible.update(camera, null, false)).toBe(true)
  })

  it('retains offscreen shadow casters in the near shadow map', () => {
    const camera = new PerspectiveCamera()
    const sun = new DirectionalLight()
    sun.position.set(0, 50, 0)
    sun.updateMatrixWorld()
    const visible = new RockVisibility()
    visible.update(camera, sun, true)
    expect(visible.includes(0, 0, 4, 0.1)).toBe(true)
    expect(visible.includes(0, 0, 80, 0.1)).toBe(false)
    visible.update(camera, null, true)
    expect(visible.includes(0, 0, 4, 0.1)).toBe(false)
  })

  it('never passes over a chunk with a rock in view', () => {
    const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 2000)
    const sun = new DirectionalLight()
    sun.position.set(20, 40, 5)
    sun.updateMatrixWorld()
    const reach = 1.3
    let passed = 0
    for (let turn = 0; turn < 24; turn += 1) {
      camera.position.set(30 * hash2(turn, 1, 5), 4, 30 * hash2(turn, 2, 5))
      camera.rotation.set(-0.2, turn * 0.7, 0, 'YXZ')
      camera.updateMatrixWorld(true)
      const visible = new RockVisibility()
      visible.update(camera, sun, true)
      for (let chunk = 0; chunk < 60; chunk += 1) {
        const spot = (axis: number) => Float32Array.from({ length: 12 }, (_, i) => (axis === 1 ? 6 : 64) * hash2(chunk * 20 + i, axis, 9) + (axis === 1 ? 0 : 64 * Math.floor(8 * hash2(chunk, axis, 8) - 4)))
        const grid = buildLodGrid(spot(0), spot(1), spot(2), rockLodSettings.cell)
        const variant = { count: 12, maxScale: 1.5, grid } as RockVariantData
        const seen = Array.from(grid.xs).some((x, i) => visible.includes(x, grid.ys[i], grid.zs[i], reach * variant.maxScale))
        const may = visible.mayInclude(rockBall([variant], [reach]))
        if (seen) expect(may).toBe(true)
        if (!may) passed += 1
      }
    }
    expect(passed).toBeGreaterThan(300)
  })
})
