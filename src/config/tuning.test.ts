import { describe, expect, it } from 'vitest'
import { physics, saveConfig } from './tuning.ts'

describe('physics tuning', () => {
  it('uses Mars surface gravity', () => {
    expect(physics.gravity).toBe(3.72)
  })

  it('keeps air thin relative to Earth', () => {
    expect(physics.airDensityRatio).toBe(0.01)
  })
})

describe('save config', () => {
  it('starts at schema version 1', () => {
    expect(saveConfig.schemaVersion).toBe(1)
    expect(saveConfig.key).toBe('ginny-save')
  })
})
