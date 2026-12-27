import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import type { Meteor } from '../game/meteors.ts'
import { createMeteors } from './meteors.ts'

it('draws each fragment from the flash on the parent line, including when another meteor is visible', () => {
  const sky = createMeteors(1)
  const { geometry } = sky.mesh
  const meteor: Meteor = {
    from: { x: 0, y: 1, z: 0 }, to: { x: 0.48, y: 0.8, z: -0.36 },
    size: 1, seconds: 3, age: 1, light: 8, tint: 0.5, fireball: true, flashAt: 1.5,
    fragments: [
      { size: 0.6, seconds: 1.3, light: 3, drag: 0.7 },
      { size: 0.4, seconds: 1, light: 1, drag: 2 },
    ],
  }
  const other = { ...meteor, from: meteor.to, to: meteor.from, fragments: [] }
  sky.draw([meteor, other])
  expect(geometry.drawRange.count).toBe(2 * 6)

  const from = new Vector3().copy(meteor.from)
  const path = new Vector3().copy(meteor.to).sub(from)
  // The centre of a strip at the point where its shader puts the head.
  const head = (strip: number) => {
    const { position, place } = geometry.attributes
    const i = strip * 4
    const middle = new Vector3().fromBufferAttribute(position, i)
      .lerp(new Vector3().fromBufferAttribute(position, i + 1), 0.5)
    return middle.addScaledVector(path.clone().normalize(), place.getX(i))
  }
  sky.draw([{ ...meteor, age: meteor.flashAt }, other])
  expect(geometry.drawRange.count).toBe(4 * 6)
  for (const i of [1, 2]) expect(head(i).distanceTo(head(0))).toBeLessThan(1e-6)

  sky.draw([{ ...meteor, age: 2 }, other])
  const line = path.clone().normalize()
  for (const i of [1, 2]) {
    const gap = head(i - 1).sub(head(i))
    expect(gap.dot(line)).toBeGreaterThan(0)
    expect(gap.cross(line).length()).toBeLessThan(1e-6)
  }
  sky.draw([other])
  expect(geometry.drawRange.count).toBe(6)
  sky.dispose()
})
