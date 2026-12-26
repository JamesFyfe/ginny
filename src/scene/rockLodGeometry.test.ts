import { BufferAttribute, IcosahedronGeometry } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { describe, expect, it } from 'vitest'
import { simplifyLevels } from './rockLodGeometry.ts'

describe('simplified rocks', () => {
  it('reaches the asked size on a rock split along its creases', async () => {
    // A ball with every third face cut loose: the seams a creased rock has.
    const ball = mergeVertices(new IcosahedronGeometry(1, 7).deleteAttribute('uv').deleteAttribute('normal'))
    const index = Array.from(ball.index!.array)
    const points = Array.from(ball.attributes.position.array)
    for (let face = 0; face < index.length; face += 9) {
      for (let k = 0; k < 3; k += 1) {
        const from = index[face + k] * 3
        index[face + k] = points.length / 3
        points.push(points[from], points[from + 1], points[from + 2])
      }
    }
    ball.setIndex(index)
    ball.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
    ball.computeVertexNormals()
    const triangles = index.length / 3
    const levels = await simplifyLevels(ball, [0.2, 0.055], 24)
    const sizes = levels.map((level) => level.index!.count / 3)
    expect(sizes[0]).toBe(triangles)
    expect(sizes[1]).toBeLessThan(triangles * 0.23)
    expect(sizes[2]).toBeLessThan(triangles * 0.075)
    // Still a closed ball: a triangle for every one of its corners, twice over.
    for (const level of levels.slice(1)) {
      expect(level.index!.count / 3).toBe(2 * new Set(level.index!.array).size - 4)
      expect(level.getAttribute('normal')).toBeDefined()
    }
  })
})
