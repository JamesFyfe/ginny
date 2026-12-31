import { describe, expect, it } from 'vitest'
import { windTuning } from '../config/wind.ts'
import { windAt, windHeightFactor } from './wind.ts'

describe('wind', () => {
  it('is light, mostly from the north, and the same for the same time', () => {
    let speeds = 0
    let southward = 0
    const samples = 400
    for (let i = 0; i < samples; i += 1) {
      const wind = windAt(i * 97.3)
      expect(wind.speed).toBeGreaterThanOrEqual(0)
      expect(wind.speed).toBeLessThan(windTuning.meanSpeed + windTuning.swing + windTuning.gustSpeed + 0.01)
      expect(Math.hypot(wind.x, wind.z)).toBeCloseTo(wind.speed, 6)
      speeds += wind.speed
      southward += wind.z
    }
    expect(speeds / samples).toBeGreaterThan(0)
    // From the north means blowing south, +z.
    expect(southward).toBeGreaterThan(0)
    expect(windAt(12345)).toEqual(windAt(12345))
  })

  it('changes smoothly from one frame to the next', () => {
    const a = windAt(5000)
    const b = windAt(5000 + 1 / 60)
    expect(Math.abs(a.speed - b.speed)).toBeLessThan(0.05)
  })

  it('is weaker near the ground', () => {
    expect(windHeightFactor(0)).toBeCloseTo(windTuning.surfaceFraction)
    expect(windHeightFactor(windTuning.boundaryHeight * 2)).toBe(1)
    expect(windHeightFactor(2)).toBeLessThan(windHeightFactor(10))
  })
})
