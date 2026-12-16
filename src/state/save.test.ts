import { beforeEach, describe, expect, it } from 'vitest'
import { saveConfig } from '../config/tuning.ts'
import { createCampaign } from '../game/campaign.ts'
import { saveFromCampaign, useSave } from './save.ts'

describe('save store', () => {
  beforeEach(() => {
    useSave.persist.clearStorage()
  })

  it('writes the campaign snapshot to browser storage', () => {
    const fresh = createCampaign()
    useSave.setState(saveFromCampaign(fresh))

    const stored = useSave.persist.getOptions().storage?.getItem(saveConfig.key)

    expect(stored).toMatchObject({
      version: saveConfig.schemaVersion,
      state: {
        schemaVersion: saveConfig.schemaVersion,
        insight: 0,
        batteryWh: fresh.batteryWh,
        missions: expect.arrayContaining([expect.objectContaining({ id: 'test-flight', status: 'available' })]),
      },
    })
  })

  it('replaces a phase-1 save with a new campaign', () => {
    const migrated = useSave.persist.getOptions().migrate?.(
      { schemaVersion: 1 },
      1,
    )

    expect(migrated).toMatchObject({
      schemaVersion: saveConfig.schemaVersion,
      insight: 0,
      missions: expect.arrayContaining([expect.objectContaining({ id: 'test-flight', status: 'available' })]),
    })
  })
})