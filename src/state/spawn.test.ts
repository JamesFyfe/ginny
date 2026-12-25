import { beforeEach, describe, expect, it } from 'vitest'
import { cloneCampaign, createCampaign } from '../game/campaign.ts'
import { useCampaign } from './campaign.ts'
import { readResume, saveFromCampaign, useSave, writeResume } from './save.ts'

describe('rover save point and respawn', () => {
  beforeEach(() => {
    useSave.persist.clearStorage()
    const fresh = createCampaign()
    useCampaign.setState({ live: fresh, savePoint: cloneCampaign(fresh), flightStart: null, spoolDown: false })
    useSave.setState(saveFromCampaign(fresh))
  })

  it("stores where Ginny is parked on Percy's pad", () => {
    useCampaign.getState().noteVisit(true, true, { x: 3, z: -2, yaw: 0.4, padYaw: 0.2 })
    expect(useCampaign.getState().savePoint.spawn).toEqual({ x: 3, z: -2, yaw: 0.4, padYaw: 0.2 })
    expect(useSave.getState().spawn).toEqual({ x: 3, z: -2, yaw: 0.4, padYaw: 0.2 })
  })

  it('ignores a spot in the air or off the pad', () => {
    useCampaign.getState().noteVisit(true, false, { x: 3, z: -2, yaw: 0.4 })
    useCampaign.getState().noteVisit(false, true, { x: 30, z: -2, yaw: 0.4 })
    expect(useCampaign.getState().savePoint.spawn).toBeNull()
  })

  it('puts the rover back on restore, with Ginny on its pad', () => {
    const live = useCampaign.getState().live
    useCampaign.setState({ live: { ...live, rover: { distance: 120, stop: 0 } } })
    useCampaign.getState().noteVisit(true, true, { x: 50, z: 30, yaw: 1, padYaw: 0.5 })
    const moved = useCampaign.getState().live
    useCampaign.setState({ live: { ...moved, rover: { distance: 150, stop: 0 }, spawn: null } })
    useCampaign.getState().restore()
    const back = useCampaign.getState().live
    expect(back.spawn).toEqual({ x: 50, z: 30, yaw: 1, padYaw: 0.5 })
    expect(back.rover).toEqual({ distance: 120, stop: 0 })
  })

  it('goes on from the clear spot she was given when the one she left was blocked', () => {
    const { noteLiftoff, moveSpawn, restore } = useCampaign.getState()
    noteLiftoff({ x: 12, y: 1.6, z: -7, yaw: 0.5 })
    restore()
    const clear = { x: 15, y: 0.2, z: -9, yaw: 0.5 }
    moveSpawn(clear)
    expect(useCampaign.getState().live.spawn).toEqual(clear)
    // A reload finds her there, and so does the next restart.
    expect(readResume()?.craft).toEqual(clear)
    useCampaign.getState().restore()
    expect(useCampaign.getState().live.spawn).toEqual(clear)
  })

  it('corrects the stored save too when there has been no flight since it', () => {
    useCampaign.getState().noteVisit(true, true, { x: 3, z: -2, yaw: 0.4 })
    useCampaign.setState({ flightStart: null })
    const clear = { x: 6, y: 0.1, z: -2, yaw: 0.4 }
    useCampaign.getState().moveSpawn(clear)
    expect(useSave.getState().spawn).toEqual(clear)
    expect(useCampaign.getState().savePoint.spawn).toEqual(clear)
  })

  it('reads a stored spot from before heights were kept, and turns down one that is not numbers', () => {
    writeResume(createCampaign(), { x: 1, z: 2, yaw: 3 })
    expect(readResume()?.craft).toEqual({ x: 1, z: 2, yaw: 3 })
    // NaN is stored as null.
    writeResume(createCampaign(), { x: Number.NaN, z: 2, yaw: 3 })
    expect(readResume()).toBeNull()
  })
})
