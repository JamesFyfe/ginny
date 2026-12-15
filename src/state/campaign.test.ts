import { beforeEach, describe, expect, it } from 'vitest'
import { createCampaign, takePhoto, acceptTestFlight } from '../game/campaign.ts'
import { useCampaign } from './campaign.ts'
import { saveFromCampaign, useSave } from './save.ts'

describe('campaign save point', () => {
  beforeEach(() => {
    useSave.persist.clearStorage()
    const fresh = createCampaign()
    useCampaign.setState({
      live: fresh,
      savePoint: { ...fresh, missions: fresh.missions.map((mission) => ({ ...mission })) },
      spoolDown: false,
    })
    useSave.setState(saveFromCampaign(fresh))
  })

  it('keeps an accepted mission when the visit is committed', () => {
    useCampaign.getState().accept(4)
    expect(useSave.getState().missions[0]?.status).toBe('active')
    expect(useCampaign.getState().savePoint.missions[0]?.status).toBe('active')
  })

  it('drops an in-air picture when the flight restarts from the save', () => {
    useCampaign.getState().accept(4)
    const shot = takePhoto(useCampaign.getState().live, 12, true, true)
    useCampaign.setState({ live: shot })
    useCampaign.getState().restore()
    const live = useCampaign.getState().live
    expect(live.files).toEqual([])
    expect(live.missions[0]?.status).toBe('active')
    expect(live.notice).toMatch(/last save/)
    expect(useCampaign.getState().spoolDown).toBe(true)
  })

  it('writes a picture into the save once the helicopter is on the ground beside the rover', () => {
    useCampaign.getState().accept(4)
    const shot = takePhoto(acceptTestFlight(createCampaign()), 12, true, true)
    useCampaign.setState({ live: shot })
    useCampaign.getState().noteVisit(4, true)
    expect(useSave.getState().files).toHaveLength(1)
    expect(useSave.getState().missions[0]?.status).toBe('captured')
  })

  it('does not commit a landing that is still out by the rocks', () => {
    const shot = takePhoto(acceptTestFlight(createCampaign()), 12, true, true)
    useCampaign.setState({ live: shot })
    useCampaign.getState().noteVisit(40, true)
    expect(useSave.getState().files).toEqual([])
  })
})
