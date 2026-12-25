import { MathUtils, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { milkyWayLook } from '../config/sky.ts'
import { galacticDirection, galacticSpot } from './galaxy.ts'
import { scatterStars } from './starDust.ts'
import { starDirection } from './stars.ts'

describe('The Milky Way', () => {
  it('has its picture the right way round among the stars', () => {
    // The middle of the galaxy, Deneb and Acrux by their galactic longitude and latitude.
    for (const [ra, dec, along, up] of [[266.405, -28.936, 0, 0], [310.358, 45.28, 84.28, 2], [186.65, -63.099, -59.87, -0.36]]) {
      const [u, v] = galacticSpot(starDirection(ra, dec))
      expect((0.5 - u) * 360).toBeCloseTo(along, 0)
      expect((v - 0.5) * 2 * milkyWayLook.halfWidth).toBeCloseTo(up, 0)
      expect(galacticDirection(u, v, new Vector3()).angleTo(starDirection(ra, dec))).toBeLessThan(1e-3)
    }
  })

  it('crowds its stars where the picture is bright', () => {
    // Bright in the left half of the middle rows, black elsewhere.
    const [width, height] = [64, 16]
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 6; y < 10; y += 1) for (let x = 0; x < 32; x += 1) data.fill(200, (y * width + x) * 4, (y * width + x) * 4 + 3)
    const { spots, tints } = scatterStars({ width, height, data })
    expect(spots.length / 3).toBe(milkyWayLook.skyStars + milkyWayLook.bandStars)
    for (let i = milkyWayLook.skyStars; i < spots.length / 3; i += 97) {
      const [u, v] = galacticSpot(new Vector3().fromArray(spots, i * 3))
      expect(MathUtils.euclideanModulo(u, 1)).toBeLessThan(0.501)
      expect(Math.abs(v - 0.5)).toBeLessThan(0.126)
    }
    expect(Math.max(...tints.subarray(0, 3000))).toBeLessThanOrEqual(milkyWayLook.brightest)
  })
})
