import { beforeEach, describe, expect, it } from 'vitest'
import { saveConfig } from '../config/tuning.ts'
import { campaignFromSave, createCampaign } from '../game/campaign.ts'
import type { Waypoint } from '../game/waypoints.ts'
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
  it('keeps waypoints on the ground and on deposits, and loads older saves with only deposits', () => {
    const waypoints: Waypoint[] = [{ deposit: 'gate-opal', color: 0 }, { x: 120.5, z: -340, color: 1 }]
    const saved = JSON.parse(JSON.stringify(saveFromCampaign({ ...createCampaign(), waypoints })))
    expect(campaignFromSave(saved).waypoints).toEqual(waypoints)
    expect(campaignFromSave({ ...saved, waypoints: [{ deposit: 'gate-opal', color: 2 }] }).waypoints).toEqual([{ deposit: 'gate-opal', color: 2 }])
    // A deposit that no longer exists is dropped; a save from before waypoints has none.
    expect(campaignFromSave({ ...saved, waypoints: [{ deposit: 'gone', color: 0 }] }).waypoints).toEqual([])
    expect(campaignFromSave({ ...saved, waypoints: undefined }).waypoints).toEqual([])
  })
})
