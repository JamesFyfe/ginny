import { describe, expect, it } from 'vitest'
import { sampleArmReach, sampleArmTiming, startSampleArm } from './sampleArm.ts'

describe('sample arm', () => {
  it('slides out, holds on the ground, and folds back', () => {
    const { out, hold, back } = sampleArmTiming
    expect(sampleArmReach(0)).toBe(0)
    startSampleArm(10)
    expect(sampleArmReach(10)).toBe(0)
    expect(sampleArmReach(10 + out / 2)).toBeCloseTo(0.5)
    expect(sampleArmReach(10 + out + hold / 2)).toBe(1)
    expect(sampleArmReach(10 + out + hold + back / 2)).toBeCloseTo(0.5)
    expect(sampleArmReach(10 + out + hold + back + 0.1)).toBe(0)
    expect(sampleArmReach(20)).toBe(0)
  })
})
