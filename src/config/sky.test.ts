import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import { shadowTuning, skyTuning, skyZenith } from './sky.ts'

describe('sky tuning', () => {
  it('starts the haze before it hides everything', () => {
    expect(skyTuning.fogNear).toBeLessThan(skyTuning.fogFar)
  })

  it('lifts the zenith above the horizon colour', () => {
    const zenith = skyZenith(skyTuning.horizon)
    expect(typeof zenith).toBe('string')
    expect(zenith).not.toBe(skyTuning.horizon)
    const horizon = new Color(skyTuning.horizon)
    const overhead = new Color(zenith)
    expect(overhead.r + overhead.g + overhead.b).toBeGreaterThan(horizon.r + horizon.g + horizon.b)
  })

  it('keeps the sun shadow frustum covering a high flight', () => {
    expect(shadowTuning.mapSize).toBeGreaterThanOrEqual(1024)
    expect(shadowTuning.maxExtent).toBeGreaterThan(shadowTuning.extent)
    expect(shadowTuning.far).toBeGreaterThan(shadowTuning.lightDistance)
  })
})
