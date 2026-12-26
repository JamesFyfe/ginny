import { Texture } from 'three'
import { expect, it } from 'vitest'
import { buildBasalt } from './basalt.ts'

it('admits daylight under all three lips while keeping the covered reaches dark', () => {
  const grain = new Texture()
  const rock = buildBasalt(grain)
  function exposure(x: number, north: number) {
    const samples: number[] = []
    for (const piece of rock.pieces) {
      const position = piece.getAttribute('position')
      const sky = piece.getAttribute('cave')
      for (let i = 0; i < position.count; i++) {
        if (position.getX(i) === x && position.getZ(i) === -north) samples.push(sky.getX(i))
      }
    }
    expect(samples.length).toBeGreaterThanOrEqual(2)
    return samples
  }

  try {
    // Floor and vault roughly ten metres past the rim along the flight path.
    for (const [x, north] of [[2542, 768], [2718, 1032], [3017, 1158]]) {
      expect(Math.min(...exposure(x, north))).toBeGreaterThan(0.2)
    }
    // Light still reaches both surfaces 45–55 m under the roof.
    for (const [x, north] of [[2548, 800], [2748, 1058], [3055, 1167]]) {
      expect(Math.min(...exposure(x, north))).toBeGreaterThan(0.02)
      expect(Math.max(...exposure(x, north))).toBeLessThan(0.2)
    }
    for (const [x, north] of [[2640, 900], [2835, 1080], [3110, 1200]]) {
      expect(Math.max(...exposure(x, north))).toBeLessThan(0.002)
    }
  } finally {
    rock.dispose()
    grain.dispose()
  }
})
