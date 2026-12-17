import { describe, expect, it } from 'vitest'
import { sampleArmReach, sampleArmTiming, startSampleArm, twoBoneAngles } from './sampleArm.ts'

describe('sample arm', () => {
  it('swings out, holds on the ground, and folds back', () => {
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

  it('bends two equal bones to reach a point, straight at full reach', () => {
    const half = twoBoneAngles(1, 1, Math.SQRT2)
    expect(half.shoulder).toBeCloseTo(Math.PI / 4)
    expect(half.elbow).toBeCloseTo(Math.PI / 2)
    const straight = twoBoneAngles(1, 1, 5)
    expect(straight.shoulder).toBeCloseTo(0, 1)
    expect(straight.elbow).toBeCloseTo(0, 1)
  })
})
