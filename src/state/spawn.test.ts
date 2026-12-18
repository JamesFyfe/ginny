import { beforeEach, describe, expect, it } from 'vitest'
import { cloneCampaign, createCampaign } from '../game/campaign.ts'
import { useCampaign } from './campaign.ts'
import { saveFromCampaign, useSave } from './save.ts'

describe('rover save point and respawn', () => {
  beforeEach(() => {
    useSave.persist.clearStorage()
    const fresh = createCampaign()
    useCampaign.setState({ live: fresh, savePoint: cloneCampaign(fresh), flightStart: null, spoolDown: false })
    useSave.setState(saveFromCampaign(fresh))
  })

  it('stores where Ginny is parked beside the rover', () => {
    useCampaign.getState().noteVisit(5, true, { x: 3, z: -2, yaw: 0.4 })
    expect(useCampaign.getState().savePoint.spawn).toEqual({ x: 3, z: -2, yaw: 0.4 })
    expect(useSave.getState().spawn).toEqual({ x: 3, z: -2, yaw: 0.4 })
  })

  it('ignores a spot in the air or away from the rover', () => {
    useCampaign.getState().noteVisit(5, false, { x: 3, z: -2, yaw: 0.4 })
    useCampaign.getState().noteVisit(30, true, { x: 30, z: -2, yaw: 0.4 })
    expect(useCampaign.getState().savePoint.spawn).toBeNull()
  })

  it('puts the spot and the rover back on restore', () => {
    const live = useCampaign.getState().live
    useCampaign.setState({ live: { ...live, rover: { distance: 120, stop: 0 } } })
    useCampaign.getState().noteVisit(6, true, { x: 50, z: 30, yaw: 1 })
    const moved = useCampaign.getState().live
    useCampaign.setState({ live: { ...moved, rover: { distance: 150, stop: 0 }, spawn: null } })
    useCampaign.getState().restore()
    const back = useCampaign.getState().live
    expect(back.spawn).toEqual({ x: 50, z: 30, yaw: 1 })
    expect(back.rover).toEqual({ distance: 120, stop: 0 })
  })
})
