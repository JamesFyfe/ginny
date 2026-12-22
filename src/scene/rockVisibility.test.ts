import { DirectionalLight, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'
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
})
