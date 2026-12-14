import { beforeEach, describe, expect, it } from 'vitest'
import { saveConfig } from '../config/tuning.ts'
import { useSave } from './save.ts'

describe('save store', () => {
  beforeEach(() => {
    useSave.persist.clearStorage()
  })

  it('writes the schema version to browser storage', () => {
    useSave.setState({ schemaVersion: saveConfig.schemaVersion })

    const stored = useSave.persist.getOptions().storage?.getItem(saveConfig.key)

    expect(stored).toEqual({
      state: { schemaVersion: saveConfig.schemaVersion },
      version: saveConfig.schemaVersion,
    })
  })
})
