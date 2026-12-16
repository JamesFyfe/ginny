import { describe, expect, it } from 'vitest'
import { parseMissions } from '../game/mission.ts'
import { parseUpgrades } from '../game/upgrades.ts'
import missions from './missions.json'
import storms from './storms.json'
import upgrades from './upgrades.json'

describe('content files', () => {
  it('lists the upgrades, and they parse', () => {
    expect(upgrades.map((upgrade) => upgrade.id)).toEqual([
      'battery-1',
      'antenna-1',
      'legs-1',
      'solar-1',
      'rotors-1',
      'coating-1',
      'blades-tough',
      'rotors-long',
      'gyro-1',
    ])
    const defs = parseUpgrades(upgrades)
    for (const def of defs) {
      expect(def.cost, def.id).toBeGreaterThan(0)
      expect(def.installMinutes, def.id).toBeGreaterThan(0)
    }
  })

  it('loads missions and keeps storms empty for now', () => {
    expect(storms).toEqual([])
    const defs = parseMissions(missions)
    expect(defs.map((def) => def.id)).toEqual([
      'test-flight',
      'first-hop',
      'rover-portrait',
      'percy-at-work',
      'ventifacts',
      'dust-devil-tracks',
      'spherule-patch',
      'pedestal-crater',
      'float-rock',
      'secondary-chain',
    ])
    for (const def of defs) expect(def.insight, def.id).toBeGreaterThan(0)
  })

  it('points missions only at upgrades that exist', () => {
    const upgradeIds = new Set(parseUpgrades(upgrades).map((def) => def.id))
    for (const def of parseMissions(missions)) {
      for (const id of def.upgrades) expect(upgradeIds.has(id), `${def.id} needs ${id}`).toBe(true)
    }
  })
})