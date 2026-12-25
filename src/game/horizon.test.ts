import { describe, expect, it } from 'vitest'
import { horizonTuning } from '../config/horizon.ts'
import { skyPalette } from '../config/skyPalette.ts'
import { buildHorizon, peakAt, shieldElevation } from './horizon.ts'

const relief = buildHorizon(horizonTuning)
const { columns, rows, crest, texels } = relief
const crestAt = (bearing: number) => crest[Math.floor(((bearing % 360) / 360) * columns)]!

describe('horizon', () => {
  it('is one unbroken belt with no gaps and no sudden ends, north included', () => {
    let largest = 0
    for (let i = 0; i < columns; i += 1) {
      expect(crest[i]).toBeGreaterThan(0.15)
      largest = Math.max(largest, Math.abs(crest[i]! - crest[(i + 1) % columns]!))
    }
    // A column is under a fifth of a degree wide: this is a steep slope, not a cliff.
    expect(largest).toBeLessThan(0.25)
  })

  it('holds real slopes that face the viewer, farther back the higher up they show', () => {
    expect(texels).toHaveLength(columns * rows * 4)
    for (let i = 0; i < columns; i += 7) {
      const bearing = ((i + 0.5) / columns) * 2 * Math.PI
      let back = 0
      for (let j = 0; j < rows; j += 1) {
        const [x, z, depth, top] = texels.subarray((j * columns + i) * 4)
        expect(Math.hypot(x!, z!)).toBeLessThan(1)
        expect(depth).toBeGreaterThanOrEqual(back)
        expect(depth).toBeLessThanOrEqual(1)
        expect(top).toBeCloseTo(Math.tan((crest[i]! * Math.PI) / 180), 5)
        back = depth!
      }
      // The lowest slopes rise away from the middle, so they lean back toward it.
      const [x, z] = texels.subarray(i * 4)
      expect(x! * Math.sin(bearing) - z! * Math.cos(bearing)).toBeLessThan(0)
    }
  })

  it('stands Olympus Mons over the ranges beside it, a broad shield with a caldera', () => {
    const { shield } = horizonTuning
    expect(crestAt(shield.bearing + shield.halfWidth * 0.3)).toBeGreaterThan(horizonTuning.peak * 1.5)
    expect(shieldElevation(shield, shield.bearing)).toBeLessThan(shieldElevation(shield, shield.bearing + shield.halfWidth * 0.15))
    expect(shieldElevation(shield, shield.bearing + 90)).toBe(0)
  })

  it('keeps hazed ground in front of the ring, and never lets go of it before the haze is full', () => {
    expect(horizonTuning.reach).toBeLessThan(horizonTuning.radius)
    for (const { sky } of skyPalette) expect(horizonTuning.reach).toBeGreaterThanOrEqual(sky.fogFar)
  })

  it('raises the massifs over the rest of the belt', () => {
    for (const massif of horizonTuning.massifs) expect(peakAt(horizonTuning, massif.bearing)).toBeCloseTo(massif.peak, 5)
    expect(peakAt(horizonTuning, 240)).toBeCloseTo(horizonTuning.peak, 1)
  })
})
