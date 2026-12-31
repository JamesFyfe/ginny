import { beforeEach, describe, expect, it } from 'vitest'
import { saveConfig } from '../config/tuning.ts'
import { campaignFromSave, createCampaign } from '../game/campaign.ts'
import type { Waypoint } from '../game/waypoints.ts'
import { roverRoute } from '../game/rover.ts'
import { missions } from '../game/mission.ts'
import { renamedMissions } from './missionIds.ts'
import { onCurrentRoute, saveFromCampaign, useSave, type SaveState } from './save.ts'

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
        missions: expect.arrayContaining([expect.objectContaining({ id: 'check-on-percy', status: 'available' })]),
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
      missions: expect.arrayContaining([expect.objectContaining({ id: 'check-on-percy', status: 'available' })]),
    })
  })

  it('carries a version 4 save over to mission ids that follow the titles', () => {
    const old = {
      ...JSON.parse(JSON.stringify(saveFromCampaign(createCampaign()))),
      schemaVersion: 4,
      missions: [{ id: 'test-flight', status: 'complete', taken: [0], availableAt: 0 }, { id: 'five-metre-hop', status: 'complete', taken: [0, 1], availableAt: 0 }, { id: 'first-hop', status: 'active', taken: [], availableAt: 5 }, { id: 'land-on-pad', status: 'locked', taken: [], availableAt: null }, { id: 'float-rock', status: 'captured', taken: [0, 1], availableAt: 6 }],
      files: [{ id: 'photo-first-hop-0', missionId: 'first-hop', bytes: 1, agl: 0 }],
      seen: ['five-metre-hop', 'first-hop'],
      missionSpend: { 'first-hop': 2 },
      work: { 'float-rock/0': 1, 'phobos-sun/0/slip': 2 },
      carried: [{ sampleId: 'basalt-sand', missionId: 'basalt-sand' }, { sampleId: 'basalt-sand', missionId: '', depositId: 'pad-drift' }],
      photos: [{ id: 'g1', at: 0, x: 0, z: 0, agl: 0, on: 'air', sun: 0, used: ['ventifacts'], credited: ['ventifacts/1'] }],
    }
    const next = useSave.persist.getOptions().migrate?.(old, 4) as SaveState
    expect(next.missions.map((item) => [item.id, item.status])).toEqual([['check-on-percy', 'complete'], ['first-hop', 'complete'], ['land-on-the-hill', 'active'], ['percys-pad', 'locked'], ['the-black-boulder', 'active']])
    // Its new sample step is still to do, though its picture was in.
    expect(next.missions[4].taken).toEqual([0, 1])
    expect(next.files[0]).toMatchObject({ id: 'photo-land-on-the-hill-0', missionId: 'land-on-the-hill' })
    expect(next.seen).toEqual(['first-hop', 'land-on-the-hill'])
    expect(next.missionSpend).toEqual({ 'land-on-the-hill': 2 })
    expect(next.work).toEqual({ 'the-black-boulder/0': 1, 'phobos-crosses-the-sun/0/slip': 2 })
    expect(next.carried.map((item) => item.missionId)).toEqual(['black-sand', ''])
    expect(next.photos?.[0]).toMatchObject({ used: ['lines-in-the-sand'], credited: ['lines-in-the-sand/1'] })
    const loaded = campaignFromSave({ ...next, missions: next.missions.slice(0, 4) })
    expect(loaded.missions.filter((item) => item.status !== 'locked').map((item) => item.id)).toEqual(['check-on-percy', 'first-hop', 'land-on-the-hill'])
    // Every id a version 4 save can hold is a mission's.
    const ids = new Set(missions.map((def) => def.id))
    for (const id of Object.values(renamedMissions)) expect(ids.has(id), id).toBe(true)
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

  describe('Percy in a save from the graded route', () => {
    const d = roverRoute.stopDistances
    const saved = (stop: number, distance: number) => {
      const state = saveFromCampaign(createCampaign())
      return { ...state, rover: { ...state.rover, stop, distance }, routeLength: undefined }
    }

    it('stays parked at its stop, or the same share of the way to the next', () => {
      // Stop 7 was at 5674.98 m, further than it is now.
      expect(onCurrentRoute(saved(7, 5674.981)).rover.distance).toBe(d[7])
      expect(onCurrentRoute(saved(6, 2648.823)).rover.distance).toBe(d[6])
      expect(onCurrentRoute(saved(0, 0)).rover.distance).toBe(0)
      expect(onCurrentRoute(saved(10, 8154.404)).rover.distance).toBe(d[10])
      expect(onCurrentRoute(saved(6, (2648.82 + 5674.98) / 2)).rover.distance).toBeCloseTo((d[6] + d[7]) / 2, 3)
    })

    it('keeps its place from the route before the plateau had benches', () => {
      const before = (stop: number, distance: number) => ({ ...saved(stop, distance), routeLength: 7774.281 })
      expect(onCurrentRoute(before(7, 5308.17)).rover.distance).toBe(d[7])
      expect(onCurrentRoute(before(10, 7774.28)).rover.distance).toBe(d[10])
      expect(onCurrentRoute(before(8, (5996.54 + 6557.98) / 2)).rover.distance).toBeCloseTo((d[8] + d[9]) / 2, 3)
    })

    it('moves once, and leaves a save from this route alone', () => {
      const once = onCurrentRoute(saved(7, 5900))
      expect(onCurrentRoute(once)).toBe(once)
      expect(once.routeLength).toBe(d.at(-1))
    })

    it('is moved on loading the browser save', async () => {
      const old = JSON.parse(JSON.stringify(saved(7, 5674.981)))
      const options = useSave.persist.getOptions()
      await options.storage?.setItem(saveConfig.key, { state: old, version: saveConfig.schemaVersion })
      await useSave.persist.rehydrate()
      expect(useSave.getState().rover).toMatchObject({ stop: 7, distance: d[7] })
      expect(campaignFromSave(useSave.getState()).rover.distance).toBe(d[7])
    })
  })
})
