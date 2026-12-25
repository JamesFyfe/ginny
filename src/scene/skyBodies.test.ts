import type { Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { nextCrossing } from '../game/phobosSun.ts'
import { createSkyBodies } from './skyBodies.ts'
import { skyUniforms } from './skyNodes.ts'

describe('Phobos in front of the sun', () => {
  const bodies = createSkyBodies(1800)
  const phobos = bodies.group.getObjectByName('phobos') as Mesh
  const dark = bodies.group.getObjectByName('phobos-silhouette') as Mesh
  const crossing = nextCrossing(0)!

  it('is a dark shape over the disc, which dims under it', () => {
    bodies.update(crossing.middle)
    expect(dark.visible).toBe(true)
    expect(dark.position.distanceTo(phobos.position)).toBe(0)
    expect(dark.scale.x).toBe(phobos.scale.x)
    // Over the sky and its disc, under anything nearer.
    expect(dark.renderOrder).toBeGreaterThan(-2)
    expect(dark.renderOrder).toBeLessThan(phobos.renderOrder)
    expect(skyUniforms.sunCovered.value).toBe(1)
  })

  it('is as it always was the rest of the day', () => {
    bodies.update(crossing.end + 120)
    expect(dark.visible).toBe(false)
    expect(phobos.visible).toBe(true)
    expect(skyUniforms.sunCovered.value).toBe(0)
  })
})
