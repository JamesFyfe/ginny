import { describe, expect, it } from 'vitest'
import { heatingWatts } from './cold.ts'

describe('heatingWatts', () => {
  it('never draws: the pack stays warm overnight with no drain', () => {
    expect(heatingWatts([], 0, { x: 0, z: 0 })).toBe(0)
    expect(heatingWatts(['battery-solid'], 20_000, { x: 5100, z: -1700 })).toBe(0)
    expect(heatingWatts([], 20_000, null)).toBe(0)
  })
})
