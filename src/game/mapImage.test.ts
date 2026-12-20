import { describe, expect, it } from 'vitest'
import { terrainTuning } from '../config/tuning.ts'
import { buildMapImage, lowQualityImage } from './mapImage.ts'

describe('map images', () => {
  const bounds = { minX: -200, maxX: 200, minZ: -100, maxZ: 100 }

  it('draws the terrain from above, one pixel per step, opaque', () => {
    const image = buildMapImage(terrainTuning, bounds, 10, 0.5)
    expect(image).toMatchObject({ width: 40, height: 20 })
    expect(image.rgba).toHaveLength(40 * 20 * 4)
    expect(image.rgba.every((value, index) => index % 4 !== 3 || value === 255)).toBe(true)
  })

  it('makes a coarser, greyer, darker copy for unexplored ground', () => {
    const image = buildMapImage(terrainTuning, bounds, 10, 0.5)
    const low = lowQualityImage(image, 4, 0, 0.5)
    expect(low).toMatchObject({ width: 10, height: 5 })
    // No colour left: red, green and blue match.
    expect(Math.abs(low.rgba[0] - low.rgba[1])).toBeLessThanOrEqual(1)
    const mean = (data: Uint8ClampedArray) => data.reduce((sum, value, index) => (index % 4 === 0 ? sum + value : sum), 0) / (data.length / 4)
    expect(mean(low.rgba)).toBeLessThan(mean(image.rgba))
  })
})
