import { describe, expect, it } from 'vitest'
import { depositById, type Deposit } from '../config/deposits.ts'
import { waypointTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createCampaign, takeSampleNow, type Campaign } from './campaign.ts'
import { depositSubject } from './deposits.ts'
import { groundInView } from './groundInView.ts'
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
  waypointKey,
  waypointLabel,
  waypointPoint,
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
    let list = addWaypoint([], { deposit: 'a' })
    expect(list).toMatchObject({ ok: true, color: 0 })
    if (!list.ok) throw new Error('refused')
    const two = addWaypoint(list.waypoints, { deposit: 'b' })
    if (!two.ok) throw new Error('refused')
    const three = addWaypoint(two.waypoints, { deposit: 'c' })
    if (!three.ok) throw new Error('refused')
    expect(three.waypoints.map((item) => item.color)).toEqual([0, 1, 2])
    expect(new Set(three.waypoints.map((item) => waypointColor(item.color))).size).toBe(waypointTuning.max)
    expect(addWaypoint(three.waypoints, { deposit: 'd' })).toMatchObject({ ok: false, reason: 'full', message: waypointsFullHint })
    expect(addWaypoint(three.waypoints, { deposit: 'b' })).toMatchObject({ ok: false, reason: 'already' })
    // Removing one frees its colour for the next.
    list = addWaypoint(removeWaypoint(three.waypoints, 'b'), { deposit: 'd' })
    expect(list).toMatchObject({ ok: true, color: 1 })
    expect(waypointsFullHint).toBe('3 waypoints set: press T on one, or click it on the map (M), to remove it.')
  })

  it('drops the waypoint of a deposit sampled out', () => {
    const campaign: Campaign = { ...createCampaign(), waypoints: [{ deposit: glass.id, color: 0 }], owned: ['scoop-1'] }
    expect(liveWaypoints(campaign)).toHaveLength(1)
    expect(liveWaypoints({ ...campaign, deposits: { [glass.id]: 1 } })).toEqual([])
    // Taking the last sample removes it from the campaign too.
    const at: ShutterContext = { x: glass.x, z: glass.z, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover: { x: 0, z: 0 } }
    const last = takeSampleNow({ ...campaign, deposits: { [glass.id]: 0 } }, at)
    expect(last.carried).toHaveLength(1)
    expect(last.waypoints).toEqual([])
  })

  it('removes one from the map', () => {
    const campaign: Campaign = { ...createCampaign(), waypoints: [{ deposit: glass.id, color: 0 }] }
    expect(dropWaypoint(campaign, glass.id).waypoints).toEqual([])
    expect(dropWaypoint(campaign, 'nowhere')).toBe(campaign)
    const spots: Campaign = { ...campaign, waypoints: [{ x: 10, z: -20, color: 0 }, { x: 10, z: 20, color: 1 }] }
    expect(dropWaypoint(spots, waypointKey(spots.waypoints[0])).waypoints).toEqual([spots.waypoints[1]])
  })
})

describe('T in the onboard camera', () => {
  /** A camera at (x, z), `up` metres over the ground, looking `down` radians below level toward `bearing` (0 north, east positive). */
  function lookDown(x: number, z: number, up: number, down: number, bearing = 0, zoom = 1): CameraView {
    return {
      x,
      y: terrainHeight(x, z, terrainTuning) + up,
      z,
      dx: Math.sin(bearing) * Math.cos(down),
      dy: -Math.sin(down),
      dz: -Math.cos(bearing) * Math.cos(down),
      zoom,
    }
  }
  const bare = lookDown(60, 60, 20, 0.35, Math.PI)

  it('reaches farther with zoom when identifying', () => {
    expect(identifyRange(glass, 1)).toBe(100)
    expect(identifyRange(glass, 2)).toBe(200)
    expect(identifyRange(glass, 4)).toBe(400)
  })

  it('finds the ground in the middle of the picture', () => {
    const hit = groundInView(bare)!
    // 20 m up at 20° down on the flats: about 55 m out.
    expect(hit.metres).toBeGreaterThan(40)
    expect(hit.metres).toBeLessThan(75)
    // On the line of sight, and on the ground.
    expect(hit.x).toBeCloseTo(bare.x, 0)
    expect(hit.z).toBeGreaterThan(bare.z)
    expect(terrainHeight(hit.x, hit.z, terrainTuning)).toBeCloseTo(bare.y + bare.dy * hit.metres, 0)
  })

  it('finds no ground in the sky, past the range or with the camera off', () => {
    expect(groundInView({ ...bare, dy: 0.3 })).toBeNull()
    // Almost level from very high up: the ground is past the range.
    expect(groundInView(lookDown(0, 0, 1000, 0.2))).toBeNull()
    const campaign = createCampaign()
    expect(judgeTag(campaign, { ...bare, dy: 0.3 })).toMatchObject({ kind: 'none', message: 'No ground within 2 km in the middle of the picture.' })
    expect(judgeTag(campaign, undefined)).toMatchObject({ kind: 'none', message: expect.stringMatching(/onboard camera/) })
    const nothing = tagDeposit(campaign, { ...bare, dy: 0.3 })
    expect(nothing.waypoints).toEqual([])
    expect(nothing.hintId).toBe(campaign.hintId + 1)
  })

  it('sets a waypoint on bare ground, and T again on it takes it off', () => {
    const campaign = createCampaign()
    const spot = groundInView(bare)!
    const set = tagDeposit(campaign, bare)
    expect(set.waypoints).toEqual([{ x: spot.x, z: spot.z, color: 0 }])
    expect(set.identified).toEqual([])
    expect(set.hint).toMatch(/^Waypoint set, \d+ m away\.$/)
    expect(waypointLabel(set.waypoints[0], set)).toBe('Waypoint 1')
    const off = tagDeposit(set, bare)
    expect(off.waypoints).toEqual([])
    expect(off.hint).toBe('Waypoint 1: waypoint removed.')
  })

  it('takes off a waypoint aimed at roughly from far away, not one well off the middle', () => {
    const spot = { x: 60, z: 700, color: 2 }
    const campaign: Campaign = { ...createCampaign(), waypoints: [spot] }
    const at = waypointPoint(spot)!
    const from = { x: 60, y: at.y + 40, z: 60 }
    const aim = (offDegrees: number): CameraView => {
      const bearing = Math.PI + (offDegrees * Math.PI) / 180
      const flat = Math.hypot(at.x - from.x, at.z - from.z)
      const down = Math.atan((from.y - at.y) / flat)
      return { ...from, dx: Math.sin(bearing) * Math.cos(down), dy: -Math.sin(down), dz: -Math.cos(bearing) * Math.cos(down), zoom: 1 }
    }
    expect(judgeTag(campaign, aim(0))).toEqual({ kind: 'remove', waypoint: spot })
    expect(judgeTag(campaign, aim(3))).toEqual({ kind: 'remove', waypoint: spot })
    expect(judgeTag(campaign, aim(9)).kind).not.toBe('remove')
    // Zoomed in, the same few degrees are far across the picture.
    expect(judgeTag(campaign, { ...aim(3), zoom: 4 }).kind).not.toBe('remove')
  })

  it('tags a deposit in the middle of the picture, in range and in sight', () => {
    expect(judgeTag(createCampaign(), viewOf(glass, 60))).toEqual({ kind: 'deposit', deposit: glass })
  })

  it('snaps just outside the edge of a patch at close range and takes the same tag off again', () => {
    const beside = lookDown(glass.x + glass.radius + 2, glass.z, 12, Math.PI / 2)
    const tagged = tagDeposit(createCampaign(), beside)
    expect(tagged.waypoints).toEqual([{ deposit: glass.id, color: 0 }])
    expect(waypointLabel(tagged.waypoints[0], tagged)).toBe('Unknown deposit')
    expect(tagDeposit(tagged, beside).waypoints).toEqual([])
    const beyond = { ...beside, x: glass.x + glass.radius + waypointTuning.snapMetres + 1 }
    expect(judgeTag(createCampaign(), beyond).kind).toBe('ground')
  })

  it('names a scan near the reticle beyond camera range and keeps the tag when the label fades', () => {
    const campaign = { ...createCampaign(), store: { [glass.material]: 1 } }
    const view = viewOf(glass, 150)
    const near = { ...view, dx: Math.sin(0.03), dy: view.dy * Math.cos(0.03), dz: view.dz * Math.cos(0.03) }
    const scanned = new Set([glass.id])
    expect(judgeTag(campaign, near).kind).toBe('ground')
    const tagged = tagDeposit(campaign, near, scanned)
    expect(tagged.waypoints).toEqual([{ deposit: glass.id, color: 0 }])
    expect(liveWaypoints(tagged).map((item) => waypointLabel(item, tagged))).toEqual(['Spherule glass'])
    expect(tagDeposit(tagged, near).waypoints).toEqual([])
    expect(judgeTag({ ...campaign, deposits: { [glass.id]: 1 } }, near, scanned).kind).toBe('ground')
    expect(judgeTag(campaign, { ...view, dx: 0.2, dz: view.dz * Math.sqrt(0.96) }, scanned).kind).toBe('ground')
  })

  it('marks the ground at a deposit too far to make out, and says how to tag it', () => {
    const campaign = createCampaign()
    const far = judgeTag(campaign, viewOf(glass, 150))
    expect(far).toMatchObject({ kind: 'ground', unnamed: 100 })
    if (far.kind !== 'ground') throw new Error('no ground')
    expect(Math.hypot(far.x - glass.x, far.z - glass.z)).toBeLessThan(5)
    expect(tagDeposit(campaign, viewOf(glass, 150)).hint).toMatch(/Get within 100 m to tag the deposit/)
    // Zooming in is only offered with a camera that can.
    const zooms = { ...campaign, owned: [...campaign.owned, 'camera-tele'] }
    expect(tagDeposit(zooms, viewOf(glass, 150)).hint).toMatch(/Get within 100 m or zoom in to tag the deposit/)
    expect(judgeTag(campaign, viewOf(glass, 150, 15, 2))).toEqual({ kind: 'deposit', deposit: glass })
  })

  it('marks the ground when the deposit is off to the side', () => {
    // Aimed about 11° to the side of it.
    const view = viewOf(glass, 60)
    const turned = 0.2
    const aside = { ...view, dx: view.dx * Math.cos(turned) - view.dz * Math.sin(turned), dz: view.dx * Math.sin(turned) + view.dz * Math.cos(turned) }
    expect(judgeTag(createCampaign(), aside).kind).toBe('ground')
  })

  it('skips deposits with nothing left', () => {
    const campaign = { ...createCampaign(), deposits: { [glass.id]: 1 } }
    expect(judgeTag(campaign, viewOf(glass, 60)).kind).toBe('ground')
  })

  it('keeps a tag anonymous until analysis, and T again removes it', () => {
    const campaign = createCampaign()
    const tagged = tagDeposit(campaign, viewOf(glass, 60))
    expect(tagged.waypoints).toEqual([{ deposit: glass.id, color: 0 }])
    expect(tagged.identified).toEqual([])
    expect(tagged.hint).toBe('Unknown deposit. Waypoint set.')
    expect(waypointLabel(tagged.waypoints[0], { ...tagged, analysed: ['spherule-glass'] })).toBe('Spherule glass')
    expect(tagged.hintId).toBe(campaign.hintId + 1)
    expect(materialFound(tagged, glass.material)).toBe(false)
    expect(materialIdentified(tagged, glass.material, false)).toBe(false)
    const again = tagDeposit(tagged, viewOf(glass, 60))
    expect(again.waypoints).toEqual([])
    expect(again.identified).toEqual([])
    expect(again.hint).toMatch(/waypoint removed/)
  })

  it('refuses a fourth waypoint with a hint, on a deposit or the ground', () => {
    const full: Campaign = {
      ...createCampaign(),
      waypoints: [
        { deposit: 'quarry-nodules', color: 0 },
        { deposit: 'gate-opal', color: 1 },
        { x: 3000, z: -1200, color: 2 },
      ],
    }
    for (const view of [viewOf(glass, 60), bare]) {
      const refused = tagDeposit(full, view)
      expect(refused.waypoints).toEqual(full.waypoints)
      expect(refused.identified).toEqual([])
      expect(refused.hint).toBe(waypointsFullHint)
    }
  })
})

describe('Multispectral filter outlines', () => {
  it('outlines deposits in range and ahead, not those sampled out', () => {
    expect(filterOutlines(createCampaign(), viewOf(glass, 60))).not.toContain(glass)
    const campaign = { ...createCampaign(), analysed: ['spherule-glass'] }
    expect(filterOutlines(campaign, viewOf(glass, 60)).map((deposit) => deposit.id)).toContain(glass.id)
    expect(filterOutlines(campaign, viewOf(glass, 150)).map((deposit) => deposit.id)).not.toContain(glass.id)
    expect(filterOutlines(campaign, viewOf(glass, 150, 15, 2)).map((deposit) => deposit.id)).toContain(glass.id)
    const behind = { ...viewOf(glass, 60), dz: 1, dy: 0, dx: 0 }
    expect(filterOutlines(campaign, behind).map((deposit) => deposit.id)).not.toContain(glass.id)
    expect(filterOutlines({ ...campaign, deposits: { [glass.id]: 1 } }, viewOf(glass, 60)).map((deposit) => deposit.id)).not.toContain(glass.id)
  })
})
