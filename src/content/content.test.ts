import { describe, expect, it } from 'vitest'
import missions from './missions.json'
import storms from './storms.json'
import upgrades from './upgrades.json'

describe('content files', () => {
  it('starts with empty mission, upgrade, and storm lists', () => {
    expect(missions).toEqual([])
    expect(upgrades).toEqual([])
    expect(storms).toEqual([])
  })
})
