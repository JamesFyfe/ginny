import { describe, expect, it } from 'vitest'
import missions from './missions.json'
import storms from './storms.json'
import upgrades from './upgrades.json'

describe('content files', () => {
  it('loads missions and keeps upgrades and storms empty for now', () => {
    expect(upgrades).toEqual([])
    expect(storms).toEqual([])
    expect(missions).toHaveLength(1)
    expect(missions[0]).toMatchObject({
      id: 'test-flight',
      kind: 'photo',
      minAgl: 10,
      photoBytes: 1_600_000,
      insight: 10,
      bonusInsight: 5,
      targetSol: 2,
    })
  })
})