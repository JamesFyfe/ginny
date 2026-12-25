import { describe, expect, it } from 'vitest'
import constellations from '../content/constellations.json'
import starClusters from '../content/starClusters.json'
import starNames from '../content/starNames.json'
import stars from '../content/stars.json'
import { starDirection } from './stars.ts'

const sky = stars.map(([ra, dec, magnitude]) => ({ at: starDirection(ra, dec), magnitude }))
const near = (ra: number, dec: number, magnitude: number) => {
  const at = starDirection(ra, dec)
  return sky.some((star) => star.magnitude <= magnitude && star.at.angleTo(at) < 0.01)
}

describe('The star chart', () => {
  it('names bright stars that are in the sky', () => {
    for (const [name, ra, dec] of starNames as [string, number, number][]) expect(near(ra, dec, 2.6), name).toBe(true)
  })

  it('names clusters that show as several stars', () => {
    for (const { name, at, radius } of starClusters) {
      const middle = starDirection(at[0], at[1])
      const members = sky.filter((star) => star.at.angleTo(middle) < (radius * 1.3 * Math.PI) / 180)
      expect(members.length, name).toBeGreaterThanOrEqual(6)
    }
  })

  it('draws each constellation between its stars', () => {
    const points = constellations.flatMap(({ lines }) => lines.flat())
    const onStars = points.filter(([ra, dec]) => near(ra, dec, 6))
    expect(onStars.length / points.length).toBeGreaterThan(0.85)
  })
})
