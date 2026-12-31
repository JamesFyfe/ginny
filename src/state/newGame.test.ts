import { describe, expect, it } from 'vitest'
import { saveConfig } from '../config/tuning.ts'
import { createCampaign } from '../game/campaign.ts'
import { isNewGame } from './newGame.ts'
import { saveFromCampaign } from './save.ts'

const { key, resumeKey, schemaVersion } = saveConfig
const stored = (entries: Record<string, unknown>) => (name: string) => (name in entries ? JSON.stringify(entries[name]) : null)

describe('new game', () => {
  const fresh = saveFromCampaign(createCampaign())

  it('is one with nothing stored, or only the save a first visit leaves', () => {
    expect(isNewGame(stored({}))).toBe(true)
    expect(isNewGame(stored({ [key]: { version: schemaVersion, state: fresh } }))).toBe(true)
    expect(isNewGame(() => 'not JSON')).toBe(true)
  })

  it('is not one once time has passed, Ginny has been parked, or there is a flight to resume', () => {
    expect(isNewGame(stored({ [key]: { version: schemaVersion, state: { ...fresh, absSeconds: fresh.absSeconds + 60 } } }))).toBe(false)
    expect(isNewGame(stored({ [key]: { version: schemaVersion, state: { ...fresh, spawn: { x: 1, z: 2, yaw: 0 } } } }))).toBe(false)
    expect(isNewGame(stored({ [resumeKey]: { schemaVersion } }))).toBe(false)
    // A version 4 save is carried over, so it is not a new game either.
    expect(isNewGame(stored({ [resumeKey]: { schemaVersion: 4 } }))).toBe(false)
    expect(isNewGame(stored({ [key]: { version: 4, state: { ...fresh, absSeconds: fresh.absSeconds + 60 } } }))).toBe(false)
  })

  it('takes a save the game cannot read for none', () => {
    const old = { ...fresh, absSeconds: fresh.absSeconds + 60 }
    expect(isNewGame(stored({ [key]: { version: -1, state: old }, [resumeKey]: { schemaVersion: -1 } }))).toBe(true)
  })
})
