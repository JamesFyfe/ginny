import { Euler } from 'three'
import { describe, expect, it } from 'vitest'
import { timeTuning } from '../config/time.ts'
import stars from '../content/stars.json'
import { starDirection, starRotation } from './stars.ts'

describe('northern night sky', () => {
  it('keeps Polaris within a degree of the pole at 45° above north', () => {
    const [ra, dec] = stars.find(([, dec]) => dec > 89)!
    for (const fraction of [0, 0.25, 0.5, 0.75]) {
      const pole = starDirection(ra, dec).applyEuler(starRotation(fraction * timeTuning.solSeconds, new Euler()))
      expect(Math.abs(pole.x)).toBeLessThan(0.018)
      expect(pole.y).toBeCloseTo(Math.SQRT1_2, 1)
      expect(pole.z).toBeCloseTo(-Math.SQRT1_2, 1)
    }
  })

  it('moves equatorial stars from east through south to west', () => {
    const at = (fraction: number) =>
      starDirection(90, 0).applyEuler(starRotation(fraction * timeTuning.solSeconds, new Euler()))
    expect(at(-0.25).x).toBeCloseTo(1)
    expect(at(0).y).toBeCloseTo(Math.SQRT1_2)
    expect(at(0).z).toBeCloseTo(Math.SQRT1_2)
    expect(at(0.25).x).toBeCloseTo(-1)
  })
})
