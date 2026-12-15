import { describe, expect, it } from 'vitest'
import { flightTuning, physics, saveConfig } from './tuning.ts'

describe('physics tuning', () => {
  it('uses Mars surface gravity', () => {
    expect(physics.gravity).toBe(3.72)
    expect(flightTuning.gravity).toBe(physics.gravity)
  })

  it('keeps air thin relative to Earth', () => {
    expect(physics.airDensityRatio).toBe(0.01)
    expect(flightTuning.airDensity).toBeCloseTo(1.225 * physics.airDensityRatio)
  })
})

describe('save config', () => {
  it('starts at schema version 1', () => {
    expect(saveConfig.schemaVersion).toBe(2)
    expect(saveConfig.key).toBe('ginny-save')
  })
})
