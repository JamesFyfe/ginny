import { describe, expect, it } from 'vitest'
import { depositById, type Deposit } from '../config/deposits.ts'
import { waypointTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createCampaign, takeSampleNow, type Campaign } from './campaign.ts'
import { depositSubject } from './deposits.ts'
import { materialFound } from './lab.ts'
import type { CameraView, ShutterContext } from './mission.ts'
import { terrainHeight } from './terrain.ts'
import {
  addWaypoint,
  dropWaypoint,
  filterOutlines,
  identifyRange,
  judgeTag,
  liveWaypoints,
  materialIdentified,
  removeWaypoint,
  tagDeposit,
  waypointColor,
  waypointsFullHint,
} from './waypoints.ts'

const glass = depositById('flats-glass-west') as Deposit

/** The onboard camera `south` metres south of a deposit, `up` metres over the ground, looking straight at it. */
function viewOf(deposit: Deposit, south: number, up = 15, zoom = 1, aside = 0): CameraView {
  const x = deposit.x + aside
  const z = deposit.z + south
  const y = terrainHeight(x, z, terrainTuning) + up
  const subject = depositSubject(deposit)
  const length = Math.hypot(subject.x - x, subject.y - y, subject.z - z)
  return { x, y, z, dx: (subject.x - x) / length, dy: (subject.y - y) / length, dz: (subject.z - z) / length, zoom }
}

describe('waypoint rules', () => {
  it('sets up to three, each in its own colour, and refuses a fourth', () => {
    let list = addWaypoint([], 'a')
    expect(list).toMatchObject({ ok: true, color: 0 })
    if (!list.ok) throw new Error('refused')
    const two = addWaypoint(list.waypoints, 'b')
    if (!two.ok) throw new Error('refused')
    const three = addWaypoint(two.waypoints, 'c')
    if (!three.ok) throw new Error('refused')
    expect(three.waypoints.map((item) => item.color)).toEqual([0, 1, 2])
    expect(new Set(three.waypoints.map((item) => waypointColor(item.color))).size).toBe(waypointTuning.max)
    expect(addWaypoint(three.waypoints, 'd')).toMatchObject({ ok: false, reason: 'full', message: waypointsFullHint })
    expect(addWaypoint(three.waypoints, 'b')).toMatchObject({ ok: false, reason: 'already' })
    // Removing one frees its colour for the next.
    list = addWaypoint(removeWaypoint(three.waypoints, 'b'), 'd')
    expect(list).toMatchObject({ ok: true, color: 1 })
    expect(waypointsFullHint).toBe('3 waypoints set: remove one on the map (M).')
  })

  it('drops the waypoint of a deposit sampled out', () => {
    const campaign: Campaign = { ...createCampaign(), waypoints: [{ deposit: glass.id, color: 0 }], owned: ['scoop-1'] }
    expect(liveWaypoints(campaign)).toHaveLength(1)
    expect(liveWaypoints({ ...campaign, deposits: { [glass.id]: glass.uses } })).toEqual([])
    // Taking the last sample removes it from the campaign too.
    const at: ShutterContext = { x: glass.x, z: glass.z, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover: { x: 0, z: 0 } }
    const last = takeSampleNow({ ...campaign, deposits: { [glass.id]: glass.uses - 1 } }, at)
    expect(last.carried).toHaveLength(1)
    expect(last.waypoints).toEqual([])
  })

  it('removes one from the map', () => {
    const campaign: Campaign = { ...createCampaign(), waypoints: [{ deposit: glass.id, color: 0 }] }
    expect(dropWaypoint(campaign, glass.id).waypoints).toEqual([])
    expect(dropWaypoint(campaign, 'nowhere')).toBe(campaign)
  })
})

describe('tagging a deposit from the onboard camera', () => {
  it('reaches farther with zoom', () => {
    expect(identifyRange(glass, 1)).toBe(100)
    expect(identifyRange(glass, 2)).toBe(200)
    expect(identifyRange(glass, 4)).toBe(400)
  })

  it('tags a deposit in the middle of the picture, in range and in sight', () => {
    const campaign = createCampaign()
    expect(judgeTag(campaign, viewOf(glass, 60))).toEqual({ ok: true, deposit: glass })
    expect(judgeTag(campaign, undefined)).toMatchObject({ ok: false, message: expect.stringMatching(/onboard camera/) })
  })

  it('says to come closer or zoom in when it is out of range', () => {
    const campaign = createCampaign()
    const far = judgeTag(campaign, viewOf(glass, 150))
    expect(far).toMatchObject({ ok: false, message: expect.stringMatching(/get within 100 m, or zoom in/) })
    expect(judgeTag(campaign, viewOf(glass, 150, 15, 2))).toEqual({ ok: true, deposit: glass })
  })

  it('needs the deposit near the middle of the picture, and narrower when zoomed', () => {
    const campaign = createCampaign()
    // Looking level and due north from 12 m to the side: the deposit is about 18° off the axis.
    const offAxis = { ...viewOf(glass, 60), dx: 0, dy: 0, dz: -1 }
    expect(judgeTag(campaign, { ...offAxis, x: glass.x + 12 })).toMatchObject({ ok: true })
    expect(judgeTag(campaign, { ...offAxis, x: glass.x + 12, zoom: 3 })).toMatchObject({ ok: false })
    expect(judgeTag(campaign, { ...offAxis, dx: 0, dz: 1 })).toMatchObject({ ok: false, message: expect.stringMatching(/No deposit/) })
  })

  it('skips deposits with nothing left', () => {
    const campaign = { ...createCampaign(), deposits: { [glass.id]: glass.uses } }
    expect(judgeTag(campaign, viewOf(glass, 60))).toMatchObject({ ok: false })
  })

  it('identifies the material without finding it, and sets a waypoint', () => {
    const campaign = createCampaign()
    const tagged = tagDeposit(campaign, viewOf(glass, 60))
    expect(tagged.waypoints).toEqual([{ deposit: glass.id, color: 0 }])
    expect(tagged.identified).toEqual([glass.material])
    expect(tagged.hint).toMatch(/New material: Spherule glass/)
    expect(tagged.hintId).toBe(campaign.hintId + 1)
    expect(materialFound(tagged, glass.material)).toBe(false)
    expect(materialIdentified(tagged, glass.material, false)).toBe(true)
    // Again: already a waypoint, nothing changes but the hint.
    const again = tagDeposit(tagged, viewOf(glass, 60))
    expect(again.waypoints).toEqual(tagged.waypoints)
    expect(again.hint).toMatch(/already a waypoint/)
  })

  it('refuses a fourth waypoint with a hint', () => {
    const full: Campaign = {
      ...createCampaign(),
      waypoints: [
        { deposit: 'quarry-nodules', color: 0 },
        { deposit: 'gate-opal', color: 1 },
        { deposit: 'tube-ice', color: 2 },
      ],
    }
    const refused = tagDeposit(full, viewOf(glass, 60))
    expect(refused.waypoints).toEqual(full.waypoints)
    expect(refused.identified).toEqual([])
    expect(refused.hint).toBe(waypointsFullHint)
  })
})

describe('Multispectral filter outlines', () => {
  it('outlines deposits in range and ahead, not those sampled out', () => {
    const campaign = createCampaign()
    expect(filterOutlines(campaign, viewOf(glass, 60)).map((deposit) => deposit.id)).toContain(glass.id)
    expect(filterOutlines(campaign, viewOf(glass, 150)).map((deposit) => deposit.id)).not.toContain(glass.id)
    expect(filterOutlines(campaign, viewOf(glass, 150, 15, 2)).map((deposit) => deposit.id)).toContain(glass.id)
    const behind = { ...viewOf(glass, 60), dz: 1, dy: 0, dx: 0 }
    expect(filterOutlines(campaign, behind).map((deposit) => deposit.id)).not.toContain(glass.id)
    expect(filterOutlines({ deposits: { [glass.id]: glass.uses } }, viewOf(glass, 60)).map((deposit) => deposit.id)).not.toContain(glass.id)
  })
})
