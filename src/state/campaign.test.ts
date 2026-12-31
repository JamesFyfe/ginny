import { beforeEach, describe, expect, it } from 'vitest'
import { takePhoto } from '../game/campaign.ts'
import { hoppedCampaign as createCampaign } from '../test/campaigns.ts'
import type { ShutterContext } from '../game/mission.ts'
import { roverPose } from '../game/rover.ts'
import { isExplored } from '../game/explored.ts'
import { forgetResumeMark, useCampaign } from './campaign.ts'
import { clearResume, readResume, saveFromCampaign, useSave } from './save.ts'

const rover = roverPose(createCampaign().rover)
/** On the ground 6 m south of the rover, the camera on it: Check on Percy's picture. */
const unsaved: ShutterContext = {
  x: rover.x,
  z: rover.z + 6,
  yaw: 0,
  agl: 0,
  airborne: false,
  grounded: true,
  crashed: false,
  rover: { x: rover.x, z: rover.z, y: 1 },
  view: { x: rover.x, y: 1, z: rover.z + 6, dx: 0, dy: 0, dz: -1 },
}

describe('campaign save point', () => {
  beforeEach(() => {
    useSave.persist.clearStorage()
    const fresh = createCampaign()
    useCampaign.setState({
      live: fresh,
      savePoint: { ...fresh, missions: fresh.missions.map((mission) => ({ ...mission })) },
      flightStart: null,
      spoolDown: false,
    })
    useSave.setState(saveFromCampaign(fresh))
  })

  it('switches the focused mission without touching the save', () => {
    useCampaign.getState().focus('check-on-percy')
    expect(useCampaign.getState().live.focus).toBe('check-on-percy')
    useCampaign.getState().focus('the-black-boulder')
    expect(useCampaign.getState().live.focus).toBe('check-on-percy')
  })

  it('drops a picture not yet saved when the flight restarts from the save', () => {
    const shot = takePhoto(useCampaign.getState().live, unsaved)
    useCampaign.setState({ live: shot })
    useCampaign.getState().restore()
    const live = useCampaign.getState().live
    expect(live.files).toEqual([])
    expect(live.missions[0]?.status).toBe('available')
    expect(live.notice).toMatch(/last flight/)
    expect(useCampaign.getState().spoolDown).toBe(true)
  })

  it('puts a crash back to the last liftoff, keeping what was done before it', () => {
    const shot = takePhoto(useCampaign.getState().live, unsaved)
    useCampaign.setState({ live: shot })
    useCampaign.getState().noteLiftoff({ x: 12, z: -7, yaw: 0.5 })
    // In the air: something else changes, then she crashes.
    useCampaign.setState({ live: { ...useCampaign.getState().live, insight: 999 } })
    useCampaign.getState().restore()
    const live = useCampaign.getState().live
    expect(live.files).toHaveLength(1)
    expect(live.insight).toBe(shot.insight)
    // Ginny goes back to where she took off, on the ground here.
    expect(live.spawn).toEqual({ x: 12, z: -7, yaw: 0.5 })
    expect(live.notice).toMatch(/just before your last flight/)
    // A reload after the crash comes back to the same place.
    expect(readResume()?.craft).toEqual({ x: 12, z: -7, yaw: 0.5 })
  })

  it('a crash puts the explored map and the waypoints back as they were at liftoff', () => {
    useCampaign.getState().noteLiftoff({ x: 12, z: -7, yaw: 0.5 })
    const before = useCampaign.getState().live.explored
    useCampaign.getState().explore(2500, -1600, 120)
    useCampaign.setState({ live: { ...useCampaign.getState().live, waypoints: [{ deposit: 'gate-opal', color: 0 }] } })
    expect(isExplored(useCampaign.getState().live.explored, 2500, -1600)).toBe(true)
    useCampaign.getState().restore()
    expect(useCampaign.getState().live.explored).toBe(before)
    expect(isExplored(useCampaign.getState().live.explored, 2500, -1600)).toBe(false)
    expect(useCampaign.getState().live.waypoints).toEqual([])
  })

  it('a crash puts winch cargo back as it was at liftoff, and a reload finds it hanging and standing', () => {
    const cargo = { kind: 'marker', missionId: 'a-way-up', left: 2 } as const
    useCampaign.setState({ live: { ...useCampaign.getState().live, cargo } })
    // Percy hanging it on is worth a save by itself.
    useCampaign.getState().noteVisit(true, true, { x: 3, z: -2, yaw: 0 })
    expect(useSave.getState().cargo).toEqual(cargo)
    useCampaign.getState().noteLiftoff({ x: 12, z: -7, yaw: 0.5 })
    const placed = [{ kind: 'marker' as const, missionId: 'a-way-up', index: 0, x: 1, z: -1265, at: 5 }]
    useCampaign.setState({ live: { ...useCampaign.getState().live, cargo: { ...cargo, left: 1 }, placed } })
    useCampaign.getState().restore()
    expect(useCampaign.getState().live.cargo).toEqual(cargo)
    expect(useCampaign.getState().live.placed).toEqual([])
    // Landed after setting one: the resume point has one of each.
    useCampaign.setState({ live: { ...useCampaign.getState().live, cargo: { ...cargo, left: 1 }, placed } })
    forgetResumeMark()
    useCampaign.getState().autosave({ x: 40, z: -60, yaw: 0.5 })
    expect(readResume()).toMatchObject({ state: { cargo: { left: 1 }, placed } })
  })

  it('never goes back past a save made parked after the liftoff', () => {
    useCampaign.getState().noteLiftoff({ x: 12, z: -7, yaw: 0.5 })
    const shot = takePhoto(useCampaign.getState().live, unsaved)
    useCampaign.setState({ live: shot })
    useCampaign.getState().noteVisit(true, true, { x: 3, z: -2, yaw: 0.4, padYaw: 0.3 })
    useCampaign.getState().restore()
    expect(useCampaign.getState().live.files).toHaveLength(1)
    expect(useCampaign.getState().live.spawn).toEqual({ x: 3, z: -2, yaw: 0.4, padYaw: 0.3 })
  })

  it('puts a crash after a pad takeoff back on the pad, even if Percy has moved', () => {
    useCampaign.getState().noteLiftoff({ x: 3, z: -2, yaw: 0.4, padYaw: 0.3 })
    useCampaign.setState({ live: { ...useCampaign.getState().live, rover: { distance: 80, stop: 0 } } })
    useCampaign.getState().restore()
    expect(useCampaign.getState().live.spawn).toEqual({ x: 3, z: -2, yaw: 0.4, padYaw: 0.3 })
    expect(useCampaign.getState().live.rover.distance).toBe(0)
  })

  it('logs every update through the store, not hints, and keeps the log through a crash restart', () => {
    useCampaign.getState().notify('a hint')
    expect(useCampaign.getState().live.hint).toBe('a hint')
    expect(useCampaign.getState().live.log).toEqual([])
    useCampaign.getState().restore()
    expect(useCampaign.getState().live.log.map((item) => item.text)).toEqual([expect.stringMatching(/last flight/)])
    useCampaign.getState().dismiss('all')
    useCampaign.getState().restore()
    const log = useCampaign.getState().live.log
    expect(log).toHaveLength(2)
    expect(log.map((item) => item.read)).toEqual([true, false])
  })

  it("writes a picture into the save once the helicopter is on Percy's pad", () => {
    const shot = takePhoto(createCampaign(), unsaved)
    useCampaign.setState({ live: shot })
    useCampaign.getState().noteVisit(true, true)
    expect(useSave.getState().files).toHaveLength(1)
    expect(useSave.getState().missions[0]?.status).toBe('captured')
  })

  it('does not commit a landing off the pad, even right beside Percy', () => {
    const shot = takePhoto(createCampaign(), unsaved)
    useCampaign.setState({ live: shot })
    useCampaign.getState().noteVisit(false, true)
    expect(useSave.getState().files).toEqual([])
  })

  it('keeps progress made away from Percy in the resume point, with where Ginny landed', () => {
    clearResume()
    forgetResumeMark()
    const live = useCampaign.getState().live
    useCampaign.setState({ live: { ...live, insight: 17 } })
    useCampaign.getState().autosave({ x: 40, z: -60, yaw: 0.5 })
    const resume = readResume()
    expect(resume?.state.insight).toBe(17)
    expect(resume?.craft).toEqual({ x: 40, z: -60, yaw: 0.5 })
    // The save at Percy is untouched: a crash still goes back there.
    expect(useSave.getState().insight).toBe(0)
  })

  it('makes a crash stick across a reload: the resume point goes back to the save', () => {
    forgetResumeMark()
    useCampaign.setState({ live: { ...useCampaign.getState().live, insight: 17 } })
    useCampaign.getState().autosave({ x: 40, z: -60, yaw: 0.5 })
    useCampaign.getState().restore()
    expect(readResume()?.state.insight).toBe(0)
  })

  it('shutters through the store with a context', () => {
    useCampaign.getState().shutter(unsaved)
    const live = useCampaign.getState().live
    expect(live.files).toHaveLength(1)
    expect(live.missions[0]?.status).toBe('captured')
  })
})
