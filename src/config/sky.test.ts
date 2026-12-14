import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import { skyTuning, skyZenith } from './sky.ts'

describe('sky tuning', () => {
  it('matches the dusty horizon and the 200 m fog', () => {
    expect(skyTuning.horizon).toBe('#d3a078')
    expect(skyTuning.fogNear).toBeLessThan(skyTuning.fogFar)
    expect(skyTuning.fogFar).toBeGreaterThanOrEqual(120)
    expect(skyTuning.fogFar).toBeLessThanOrEqual(180)
    expect(skyTuning.sunGlow).toBeGreaterThanOrEqual(0)
    expect(skyTuning.sunGlow).toBeLessThanOrEqual(0.35)
  })

  it('lifts the zenith above the horizon colour', () => {
    const zenith = skyZenith(skyTuning.horizon)
    expect(typeof zenith).toBe('string')
    expect(zenith).not.toBe(skyTuning.horizon)
    const horizon = new Color(skyTuning.horizon)
    const overhead = new Color(zenith)
    expect(overhead.r + overhead.g + overhead.b).toBeGreaterThan(horizon.r + horizon.g + horizon.b)
  })
})
