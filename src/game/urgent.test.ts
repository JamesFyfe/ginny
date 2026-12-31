/**
 * Urgent missions (docs/missions.md): rescues that hold Percy, fleeting events on a
 * short timer, the side-of-Percy shot condition, and the dust devil.
 */
import { describe, expect, it } from 'vitest'
import { dustDevilTuning, urgentEvents } from '../config/urgent.ts'
import { sites } from '../config/sites.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { terrainHeight } from './terrain.ts'
import { timeTuning } from '../config/time.ts'
import {
  campaignFromSave,
  completeMissionNow,
  createCampaign,
  equipContext,
  refreshMissions,
  shutterHit,
  sleepStep,
  stepCampaign,
  urgentMissions,
  waitSeconds,
  type Campaign,
  type SleepRun,
} from './campaign.ts'
import { devilBriefing, devilDistance, devilLean, devilMark, devilTrackMetres, dustDevilAt, dustDevilSubject, dustDevilWind, insideDustDevil, throwFromDevil, withDustDevil } from './dustDevil.ts'
import { devilLine } from './devilPath.ts'
import { createFlightState, flightFixedDt, stepFlight, zeroFlightInput, type FlightConfig } from './flight.ts'
import {
  expireMissions,
  expiresAt,
  judgeShot,
  judgeSide,
  missionById,
  missions,
  parseMissions,
  recordShot,
  refreshAvailability,
  sideDirection,
  type MissionState,
  type RoverSide,
  type ShutterContext,
} from './mission.ts'
import {
  buildRoverRoute,
  roverArrivalSeconds,
  roverNextPark,
  roverPoseAt,
  roverRoute,
  stepRover,
  type RoverState,
} from './rover.ts'

const sol = timeTuning.solSeconds
const hr = sol / 24
const at = (solIndex: number, hour: number) => (solIndex - 1) * sol + hour * hr
const base = { id: 'x', title: 'X', briefing: 'b', insight: 1, shots: [{ label: 'l', bytes: 1 }] }

describe('parsing urgent missions', () => {
  it('needs a find, and a rescue pays nothing and never expires', () => {
    expect(() => parseMissions([{ ...base, urgent: 'rescue', insight: 0 }])).toThrow(/needs "finds"/)
    expect(() => parseMissions([{ ...base, urgent: 'rescue', finds: ['f'] }])).toThrow(/no Insight/)
    expect(() => parseMissions([{ ...base, urgent: 'rescue', finds: ['f'], insight: 0, lifeSols: 0.1 }])).toThrow(/never expires/)
    expect(parseMissions([{ ...base, urgent: 'rescue', finds: ['f'], insight: 0 }])[0].urgent).toBe('rescue')
  })

  it('makes a fleeting event a short life', () => {
    expect(() => parseMissions([{ ...base, urgent: 'fleeting', finds: ['f'] }])).toThrow(/"lifeSols"/)
    expect(parseMissions([{ ...base, urgent: 'fleeting', finds: ['f'], lifeSols: 0.1 }])[0].urgent).toBe('fleeting')
    expect(() => parseMissions([{ ...base, urgent: 'other', finds: ['f'] }])).toThrow(/"rescue", "fleeting" or "lasting"/)
  })

  it('makes a lasting event stay, and pay', () => {
    expect(() => parseMissions([{ ...base, urgent: 'lasting' }])).toThrow(/"finds"/)
    expect(() => parseMissions([{ ...base, urgent: 'lasting', finds: ['f'], lifeSols: 0.1 }])).toThrow(/only a fleeting event expires/)
    expect(parseMissions([{ ...base, urgent: 'lasting', finds: ['f'], insight: 20 }])[0]).toMatchObject({ urgent: 'lasting', insight: 20, percyHold: false })
  })

  it('takes a side only on pictures of Percy, and the dust devil only without a site', () => {
    expect(() => parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, side: 'rear' }] }])).toThrow(/pictures of Percy/)
    expect(() => parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'rover', side: 'aft' }] }])).toThrow(/"side" must be/)
    expect(parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'rover', side: 'front-left' }] }])[0].shots[0].side).toBe('front-left')
    expect(() =>
      parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'dust-devil', site: 'stair-2' }] }]),
    ).toThrow(/drifts/)
  })
})

describe('shots from one side of Percy', () => {
  const percy = { x: 10, z: -20, y: 1, yaw: 0.9 }
  function from(side: RoverSide, metres = 6) {
    const dir = sideDirection(percy.yaw, side)
    return { x: percy.x + dir.x * metres, z: percy.z + dir.z * metres, rover: percy }
  }

  it('puts the front ahead of Percy\'s nose and the left on its left', () => {
    // At yaw 0 the nose is -z (north) and the left is -x (west).
    expect(sideDirection(0, 'front').z).toBeCloseTo(-1)
    expect(sideDirection(0, 'left').x).toBeCloseTo(-1)
    expect(sideDirection(0, 'rear-right').x).toBeGreaterThan(0)
    expect(sideDirection(0, 'rear-right').z).toBeGreaterThan(0)
  })

  it('passes from the side asked for and refuses the others', () => {
    const sides: RoverSide[] = ['front', 'front-left', 'left', 'rear-left', 'rear', 'rear-right', 'right', 'front-right']
    for (const side of sides) {
      expect(judgeSide(side, from(side)).ok, side).toBe(true)
      const opposite = sides[(sides.indexOf(side) + 4) % 8]
      expect(judgeSide(side, from(opposite)).ok, `${side} from ${opposite}`).toBe(false)
    }
    // A neighbouring side 45° away is outside the 35° allowance.
    expect(judgeSide('front-left', from('left')).ok).toBe(false)
  })

  it('refuses from right over Percy, and passes without a heading to judge by', () => {
    expect(judgeSide('rear', { x: percy.x + 0.5, z: percy.z, rover: percy })).toMatchObject({ ok: false, reason: 'wrong-side' })
    expect(judgeSide('rear', { x: 0, z: 0, rover: { x: 10, z: 10 } }).ok).toBe(true)
  })

  it('is judged with the frame: the picture must still have Percy in it', () => {
    const shot = parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'rover', side: 'rear' }] }])[0].shots[0]
    const eye = from('rear')
    const ctx: ShutterContext = {
      ...eye,
      yaw: 0,
      agl: 3,
      airborne: true,
      grounded: false,
      crashed: false,
      view: { x: eye.x, y: 4, z: eye.z, dx: (percy.x - eye.x) / 6, dy: -3 / 6, dz: (percy.z - eye.z) / 6 },
    }
    // Flat test ground is not guaranteed here, so only the side is checked: looking away fails the frame, not the side.
    const away = judgeShot(shot, { ...ctx, view: { ...ctx.view!, dx: -ctx.view!.dx, dz: -ctx.view!.dz } })
    expect(away.ok).toBe(false)
    if (!away.ok) expect(away.reason).not.toBe('wrong-side')
    const front = from('front')
    const wrong = judgeShot(shot, { ...ctx, ...front, view: { ...ctx.view!, x: front.x, z: front.z } })
    expect(wrong).toMatchObject({ ok: false, reason: 'wrong-side' })
  })
})

describe('urgent events on the route', () => {
  const points = [
    { x: 0, z: 0 },
    { x: 0, z: -1000 },
    { x: 0, z: -2000 },
  ]
  const stops = [
    { name: 'A', at: null, departAfter: [] },
    { name: 'B', at: [0, 1000] as [number, number], departAfter: [] },
    { name: 'C', at: [0, 2000] as [number, number], departAfter: null },
  ]
  const route = buildRoverRoute(points, stops, 0, 2.5, [], undefined, 0, [
    { find: 'devil', leg: 0, at: 0.3 },
    { find: 'stuck', leg: 1, at: 0.5, stuck: true },
  ])

  it('places each on its leg', () => {
    expect(route.urgent.map((item) => [item.find, Math.round(item.distance), item.stuck])).toEqual([
      ['devil', 300, false],
      ['stuck', 1500, true],
    ])
  })

  it('makes a fleeting event\'s find and drives on', () => {
    const result = stepRover({ distance: 0, stop: 0 }, 3 * sol, at(1, 6), true, Infinity, route)
    expect(result.events.filter((event) => event.kind === 'find')).toEqual([{ kind: 'find', id: 'devil' }])
    expect(result.rover.stop).toBe(1)
    expect(result.rover.stuck).toBeUndefined()
  })

  it('stops Percy at a rescue, by day, and holds it however long until freed', () => {
    const result = stepRover({ distance: 1000, stop: 1 }, 3 * sol, at(1, 0), true, Infinity, route)
    expect(result.events).toContainEqual({ kind: 'find', id: 'stuck' })
    expect(result.rover.stuck).toBe('stuck')
    expect(result.rover.distance).toBeCloseTo(1500)
    const later = stepRover(result.rover, 10 * sol, at(4, 0), true, Infinity, route)
    expect(later.rover).toBe(result.rover)
    // No estimate says it is going anywhere.
    expect(roverArrivalSeconds(result.rover, at(4, 0), true, route)).toBeNull()
    expect(roverNextPark(result.rover, at(4, 0), true, route)).toBeNull()
    // Freed, it drives on from the same spot and does not get stuck there again.
    const { stuck: _gone, ...free } = result.rover
    const on = stepRover(free, 3 * sol, at(4, 0), true, Infinity, route)
    expect(on.rover.stop).toBe(2)
    expect(on.events.some((event) => event.kind === 'find')).toBe(false)
  })

  it('places the shipped events on their legs, the rescue on the ramp', () => {
    const d = roverRoute.stopDistances
    for (const def of urgentEvents) {
      const site = roverRoute.urgent.find((item) => item.find === def.find)!
      expect(site.distance, def.find).toBeGreaterThan(d[def.leg])
      expect(site.distance, def.find).toBeLessThan(d[def.leg + 1])
      expect(site.stuck, def.find).toBe(def.stuck === true)
    }
    const stair = roverPoseAt(roverRoute.urgent.find((item) => item.find === 'stuck-stair')!.distance)
    expect(Math.hypot(stair.x - sites['stair-2'].x, stair.z - sites['stair-2'].z)).toBeLessThan(30)
  })
})

/** Percy just short of an urgent event, earlier chain missions done, midday so Percy drives. */
function shortOfEvent(find: string): Campaign {
  const event = urgentEvents.find((item) => item.find === find)!
  const site = roverRoute.urgent.find((item) => item.find === find)!
  const science = roverRoute.science.filter((item) => item.distance < site.distance).length
  const rover: RoverState = { distance: site.distance - 5, stop: event.leg, science }
  const start = createCampaign()
  const missionsDone = start.missions.map((state) => {
    const def = missionById(missions, state.id)!
    return def.stop < event.leg ? { ...state, status: 'complete' as const } : state
  })
  return refreshMissions({ ...start, rover, missions: missionsDone, absSeconds: at(3, 12), landed: true })
}

/** The campaign with Percy just short of an urgent event's point, its find made by driving there. */
function reachEvent(find: string): Campaign {
  return waitSeconds(shortOfEvent(find), 600, 2000)
}

function statusOf(campaign: Campaign, id: string) {
  return campaign.missions.find((state) => state.id === id)?.status
}

function startChain(campaign: Campaign, id: string): Campaign {
  const def = missionById(missions, id)!
  return { ...campaign, missions: recordShot(campaign.missions, def, 0) }
}

describe('a rescue in the campaign', () => {
  it('opens pinned as urgent when Percy gets stuck, and frees Percy when done', () => {
    const stuck = reachEvent('stuck-stair')
    expect(stuck.rover.stuck).toBe('stuck-stair')
    expect(stuck.finds).toContain('stuck-stair')
    expect(stuck.messages.some((item) => item.id === 'find-stuck-stair')).toBe(true)
    expect(urgentMissions(stuck).map((item) => item.def.id)).toEqual(['stuck-on-the-ramp'])
    // Hours later it has not moved.
    const waited = waitSeconds(stuck, 6 * 3600, 2000)
    expect(waited.rover.distance).toBe(stuck.rover.distance)
    const freed = completeMissionNow(waited, 'stuck-on-the-ramp')
    expect(freed.rover.stuck).toBeUndefined()
    expect(freed.insight).toBe(waited.insight)
    expect(freed.notice).toMatch(/Percy is free/)
    const driving = waitSeconds({ ...freed, absSeconds: at(10, 8) }, 600, 2000)
    expect(driving.rover.distance).toBeGreaterThan(freed.rover.distance)
  })

  it('counts a picture that fits a rescue and another mission for the rescue', () => {
    const reached = reachEvent('stuck-stair')
    // Percy on the ramp is open too, and a picture of Percy there fits it as well.
    const stuck: Campaign = {
      ...reached,
      focus: null,
      missions: reached.missions.map((state) => (state.id === 'percy-on-the-ramp' ? { ...state, status: 'available', availableAt: reached.absSeconds } : state)),
    }
    const percy = roverPoseAt(stuck.rover.distance)
    const roverY = terrainHeight(percy.x, percy.z, terrainTuning) + 1
    const def = missionById(missions, 'stuck-on-the-ramp')!
    const shot = def.shots.findIndex((item) => item.side === 'rear')
    const dir = sideDirection(percy.yaw, 'rear')
    const eye = { x: percy.x + dir.x * 3, z: percy.z + dir.z * 3 }
    const y = terrainHeight(eye.x, eye.z, terrainTuning) + 3.3
    const dx = percy.x - eye.x
    const dy = roverY - y
    const dz = percy.z - eye.z
    const length = Math.hypot(dx, dy, dz)
    const ctx: ShutterContext = {
      ...eye,
      yaw: 0,
      agl: 3,
      airborne: true,
      grounded: false,
      crashed: false,
      rover: { x: percy.x, z: percy.z, y: roverY },
      view: { x: eye.x, y, z: eye.z, dx: dx / length, dy: dy / length, dz: dz / length },
    }
    expect(equipContext(stuck, ctx).rover.yaw).toBeCloseTo(percy.yaw)
    const percyStair = missionById(missions, 'percy-on-the-ramp')!
    expect(judgeShot(percyStair.shots[0], equipContext(stuck, ctx)).ok).toBe(true)
    const hit = shutterHit(stuck, ctx)
    expect(hit?.def.id).toBe('stuck-on-the-ramp')
    expect(hit?.index).toBe(shot)
  })
})

describe('a fleeting event', () => {
  const def = missionById(missions, 'dust-devil')!

  it('expires on its short clock unless every shot is in', () => {
    const opened = refreshAvailability(
      missions.map((item) => ({ id: item.id, status: 'locked' as const, taken: [], availableAt: null })) as MissionState[],
      missions,
      def.stop,
      [],
      0,
      ['dust-devil'],
    ).states
    const life = (def.lifeSols ?? 0) * sol
    // About 5 real minutes at 30× (docs/missions.md): 0.1 sol is 4.93.
    expect(Math.abs(life / timeTuning.clockRate / 60 - 5)).toBeLessThan(0.25)
    const state = opened.find((item) => item.id === def.id)!
    expect(expiresAt(def, state, sol)).toBeCloseTo(life)
    expect(expireMissions(opened, missions, def.stop, life - 1, sol).expired).toEqual([])
    expect(expireMissions(opened, missions, def.stop, life, sol).expired.map((item) => item.id)).toEqual(['dust-devil'])
    const captured = recordShot(opened, def, 0)
    expect(expireMissions(captured, missions, def.stop, life + 1, sol).expired).toEqual([])
  })

  it('wakes a sleep when it opens', () => {
    const before = reachEvent('dust-devil')
    expect(urgentMissions(before).map((item) => item.def.id)).toEqual(['dust-devil'])
    // Back up to just short of the event and sleep through it.
    const site = roverRoute.urgent.find((item) => item.find === 'dust-devil')!
    const short: Campaign = {
      ...before,
      rover: { ...before.rover, distance: site.distance - 3 },
      finds: before.finds.filter((id) => id !== 'dust-devil'),
      missions: before.missions.map((state) => (state.id === 'dust-devil' ? { ...state, status: 'locked', availableAt: null } : state)),
    }
    const run: SleepRun = { goal: 'sunrise', seconds: sol, elapsed: 0, insight: short.insight, noticeId: short.noticeId, roverStop: short.rover.stop }
    const step = sleepStep(short, run, 3600, 2000)
    expect(step.done).toBe(true)
    expect(urgentMissions(step.campaign).length).toBe(1)
  })

  it('does not open in flight, and opens once Ginny is landed between missions', () => {
    const short = shortOfEvent('dust-devil')
    const flying = stepCampaign(short, {
      dt: 30,
      drawWatts: 0,
      roverDistance: 2000,
      airborne: true,
      grounded: false,
      clockRate: 20,
    })
    expect(flying.finds).toContain('dust-devil')
    expect(statusOf(flying, 'dust-devil')).toBe('locked')
    expect(dustDevilAt(flying.missions, flying.absSeconds)).toBeNull()
    expect(flying.messages.some((item) => item.id === 'find-dust-devil')).toBe(false)
    const landed = stepCampaign(flying, {
      dt: 0.1,
      drawWatts: 0,
      roverDistance: 2000,
      airborne: false,
      grounded: true,
    })
    expect(statusOf(landed, 'dust-devil')).toBe('available')
    const opened = landed.missions.find((state) => state.id === 'dust-devil')!
    expect(opened.availableAt).toBe(landed.absSeconds)
    expect(landed.messages.filter((item) => item.id === 'find-dust-devil')).toEqual([
      expect.objectContaining({ at: landed.absSeconds, read: false }),
    ])
    const life = (def.lifeSols ?? 0) * sol
    expect(dustDevilAt(landed.missions, opened.availableAt!)).not.toBeNull()
    expect(dustDevilAt(landed.missions, opened.availableAt! + life + 1)).toBeNull()
  })

  it('does not open after the next chain mission has started, and opens when that mission is done', () => {
    const started = startChain(shortOfEvent('dust-devil'), 'the-crater-wall')
    expect(statusOf(started, 'the-crater-wall')).toBe('active')
    const found = waitSeconds(started, 600, 2000)
    expect(found.finds).toContain('dust-devil')
    expect(statusOf(found, 'dust-devil')).toBe('locked')
    const done = completeMissionNow(found, 'the-crater-wall')
    expect(statusOf(done, 'dust-devil')).toBe('available')
  })

  it('keeps the find pending through a save while the last file is waiting to send', () => {
    const start = shortOfEvent('dust-devil')
    const captured = start.missions.map((state) => state.id === 'the-crater-wall'
      ? { ...state, taken: [0, 1, 2], status: 'captured' as const }
      : state)
    const held = waitSeconds({ ...start, missions: captured }, 600, 2000)
    const loaded = campaignFromSave({ ...held, explored: undefined })
    expect(loaded.finds).toContain('dust-devil')
    expect(statusOf(loaded, 'dust-devil')).toBe('locked')
    expect(loaded.messages.some((item) => item.id === 'find-dust-devil')).toBe(false)
    const done = completeMissionNow(loaded, 'the-crater-wall')
    const reopened = campaignFromSave({ ...done, explored: undefined })
    expect(statusOf(reopened, 'dust-devil')).toBe('available')
    expect(reopened.messages.filter((item) => item.id === 'find-dust-devil')).toHaveLength(1)
  })

  it('stays open once it has opened, even if Ginny lifts off', () => {
    const opened = reachEvent('dust-devil')
    expect(statusOf(opened, 'dust-devil')).toBe('available')
    const flying = stepCampaign(opened, {
      dt: 1,
      drawWatts: 300,
      roverDistance: 2000,
      airborne: true,
      grounded: false,
    })
    expect(statusOf(flying, 'dust-devil')).toBe('available')
  })

  it('does not wake a sleep for a held dust devil while a chain mission is under way', () => {
    const started = startChain(shortOfEvent('dust-devil'), 'the-crater-wall')
    const run: SleepRun = {
      goal: 'sunrise',
      seconds: 3600,
      elapsed: 0,
      insight: started.insight,
      noticeId: started.noticeId,
      roverStop: started.rover.stop,
    }
    const step = sleepStep(started, run, 600, 2000)
    expect(step.done).toBe(false)
    expect(step.campaign.finds).toContain('dust-devil')
    expect(statusOf(step.campaign, 'dust-devil')).toBe('locked')
    expect(urgentMissions(step.campaign)).toEqual([])
  })
})

describe('a rescue mid-mission', () => {
  it('opens while another mission is active, and Percy stays stuck until the rescue is done', () => {
    const started = startChain(shortOfEvent('stuck-stair'), 'the-canyon-mouth')
    expect(['active', 'captured']).toContain(statusOf(started, 'the-canyon-mouth'))
    const stuck = waitSeconds(started, 600, 2000)
    expect(stuck.rover.stuck).toBe('stuck-stair')
    expect(statusOf(stuck, 'stuck-on-the-ramp')).toBe('available')
    expect(['active', 'captured']).toContain(statusOf(stuck, 'the-canyon-mouth'))
    expect(urgentMissions(stuck).map((item) => item.def.id)).toEqual(['stuck-on-the-ramp'])
    const still = waitSeconds(stuck, 3600, 2000)
    expect(still.rover.stuck).toBe('stuck-stair')
    const afterChain = completeMissionNow(still, 'the-canyon-mouth')
    expect(afterChain.rover.stuck).toBe('stuck-stair')
    const freed = completeMissionNow(afterChain, 'stuck-on-the-ramp')
    expect(freed.rover.stuck).toBeUndefined()
    expect(freed.insight).toBe(afterChain.insight)
  })

  it('opens in flight, unlike the dust devil', () => {
    const flying = stepCampaign(shortOfEvent('stuck-stair'), {
      dt: 30,
      drawWatts: 0,
      roverDistance: 2000,
      airborne: true,
      grounded: false,
      clockRate: 20,
    })
    expect(flying.finds).toContain('stuck-stair')
    expect(statusOf(flying, 'stuck-on-the-ramp')).toBe('available')
    expect(flying.rover.stuck).toBe('stuck-stair')
  })
})

describe('The dust devil', () => {
  it('forms when its mission opens, drifts, and breaks up when its life is over', () => {
    const campaign = reachEvent('dust-devil')
    const opened = campaign.missions.find((state) => state.id === 'dust-devil')!
    expect(opened.availableAt).not.toBeNull()
    const born = opened.availableAt!
    const life = (missionById(missions, 'dust-devil')!.lifeSols ?? 0) * sol
    expect(dustDevilAt(campaign.missions, born - 1)).toBeNull()
    const early = dustDevilAt(campaign.missions, born + life * 0.2)!
    const late = dustDevilAt(campaign.missions, born + life * 0.8)!
    expect(early.strength).toBe(1)
    expect(Math.hypot(late.x - early.x, late.z - early.z)).toBeGreaterThan(100)
    expect(dustDevilAt(campaign.missions, born + life + 1)).toBeNull()
    // Near Percy when it forms.
    const first = dustDevilAt(campaign.missions, born)!
    const percy = roverPoseAt(roverRoute.urgent.find((item) => item.find === 'dust-devil')!.distance)
    expect(Math.hypot(first.x - percy.x, first.z - percy.z)).toBeLessThan(400)
    // The shutter sees it.
    const ctx = equipContext({ ...campaign, absSeconds: born + life * 0.5 }, {
      x: 0, z: 0, yaw: 0, agl: 10, airborne: true, grounded: false, crashed: false, rover: { x: 0, z: 0 },
    })
    expect(ctx.dustDevil).toBeDefined()
  })

  it('blows hard near the core, and nothing far off', () => {
    const devil = { x: 0, z: 0, strength: 1, age: 0, toward: { x: 1, z: 0 } }
    const edge = dustDevilWind(devil, dustDevilTuning.coreRadius, 0)
    expect(Math.hypot(edge.x, edge.z)).toBeGreaterThan(dustDevilTuning.swirl * 0.9)
    const far = dustDevilWind(devil, dustDevilTuning.reach + 1, 0)
    expect(far).toEqual({ x: 0, z: 0 })
    const mid = dustDevilWind(devil, 40, 0)
    // Inflow: some of it blows toward the core.
    expect(mid.x).toBeLessThan(0)
    expect(insideDustDevil(devil, 2, 2, 30)).toBe(true)
    expect(insideDustDevil(devil, 30, 0, 30)).toBe(false)
    expect(insideDustDevil(devil, 2, 2, dustDevilTuning.height + 1)).toBe(false)
    expect(insideDustDevil(null, 0, 0, 1)).toBe(false)
  })

  it('throws Ginny out far faster than she flies, once, and lets her fly on', () => {
    const devil = { x: 0, z: 0, strength: 1, age: 0, toward: { x: 1, z: 0 } }
    const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }
    const calm = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    for (const up of [3, 20, 90]) {
      const lean = devilLean(devil, up)
      let state = createFlightState({
        position: { x: lean.x + 40, y: up, z: lean.z + 1 }, velocity: { x: -15, y: 0, z: 0 }, yaw: Math.PI / 2, airborne: true, rotorSpeed: 0.89, collective: 0.89,
      })
      let throws = 0
      let fastest = 0
      for (let t = 0; t < 15; t += flightFixedDt) {
        if (throwFromDevil(devil, state, state.position.y)) throws += 1
        fastest = Math.max(fastest, Math.hypot(state.velocity.x, state.velocity.z))
        state = stepFlight(state, { ...zeroFlightInput(), controlMode: 'assisted' }, flightFixedDt, calm, flat)
      }
      expect(throws, `${up} m`).toBe(1)
      expect(fastest).toBeGreaterThan(60)
      expect(state.crashed).toBe(false)
      expect(Math.hypot(state.position.x - lean.x, state.position.z - lean.z)).toBeGreaterThan(100)
    }
  })

  it('leaves her alone on the ground', () => {
    const devil = { x: 0, z: 0, strength: 1, age: 0, toward: { x: 1, z: 0 } }
    const parked = createFlightState()
    expect(throwFromDevil(devil, parked, 0)).toBe(false)
    expect(parked.velocity).toEqual({ x: 0, y: 0, z: 0 })
  })

  it('is on the compass and in its briefing, wherever it has got to, for as long as it lasts', () => {
    const def = missionById(missions, 'dust-devil')!
    const devil = { x: 0, z: 210 }
    expect(devilBriefing(def.briefing!, devil, { x: 0, z: 0 })).toContain('about 200 metres south of Percy.')
    expect(devilBriefing(def.briefing!, devil, { x: 400, z: 210 })).toContain('about 400 metres west of Percy.')
    expect(devilBriefing(def.briefing!, null, { x: 0, z: 0 })).toBe('Film from a safe distance. The column will throw Ginny if you fly into it.')
    expect(devilMark(devil, 0, 0)).toEqual({ bearing: 180, metres: 210 })
    expect(devilMark(null, 0, 0)).toBeNull()
    for (const other of missions) if (other.id !== def.id) expect(other.briefing ?? '').not.toContain('{')
  })

  it('is heard from the side of its column, wherever that leans to', () => {
    const devil = { x: 0, z: 0, strength: 1, age: 0, toward: { x: 1, z: 0 } }
    const ground = terrainHeight(0, 0, terrainTuning)
    for (const up of [2, 60, 150]) {
      const lean = devilLean(devil, up)
      expect(devilDistance(devil, { x: lean.x, y: ground + up, z: lean.z })).toBe(0)
      const away = devilDistance(devil, { x: lean.x, y: ground + up, z: lean.z + 100 })
      expect(away).toBeGreaterThan(100 - dustDevilTuning.topRadius)
      expect(away).toBeLessThan(100)
    }
    expect(devilDistance(devil, { x: 0, y: ground + dustDevilTuning.height + 500, z: 0 })).toBeGreaterThan(499)
  })

  it('leaves its track behind it as it goes, and for good', () => {
    const { missions: states, absSeconds } = reachEvent('dust-devil')
    const born = states.find((state) => state.id === 'dust-devil')!.availableAt!
    const life = missionById(missions, 'dust-devil')!.lifeSols! * sol
    const { points, along } = devilLine()
    const total = along[along.length - 1]
    expect(devilTrackMetres([], absSeconds)).toBe(0)
    expect(devilTrackMetres(states, born - 1)).toBe(0)
    expect(devilTrackMetres(states, born + life * 20)).toBeCloseTo(total)
    // Its end is under the devil.
    for (const share of [0.1, 0.37, 0.8]) {
      const now = dustDevilAt(states, born + life * share)!
      const metres = devilTrackMetres(states, born + life * share)
      const end = points[along.findIndex((at) => at >= metres)]
      expect(Math.hypot(end.x - now.x, end.z - now.z)).toBeLessThan(3)
    }
  })

  it('is filmed from far off, at any height, with the camera on any part of it', () => {
    const campaign = reachEvent('dust-devil')
    const def = missionById(missions, 'dust-devil')!
    const now = { ...campaign, absSeconds: campaign.missions.find((state) => state.id === def.id)!.availableAt! + 3000 }
    const devil = dustDevilAt(now.missions, now.absSeconds)!
    const foot = dustDevilSubject(devil)!.y - dustDevilTuning.subjectHeight
    const verdict = (away: number, agl: number, up: number, aside = 0) => {
      const eye = { x: devil.x + away, y: foot + agl, z: devil.z }
      const lean = devilLean(devil, up)
      const [dx, dy, dz] = [devil.x + lean.x - eye.x, foot + up - eye.y, devil.z + lean.z + aside - eye.z]
      const length = Math.hypot(dx, dy, dz)
      return judgeShot(def.shots[0], equipContext(now, {
        x: eye.x, z: eye.z, yaw: 0, agl, airborne: true, grounded: false, crashed: false, rover: { x: 0, z: 0 },
        view: { ...eye, dx: dx / length, dy: dy / length, dz: dz / length },
      }))
    }
    for (const up of [25, 80, 140]) for (const away of [60, 120, 180]) expect(verdict(away, 60, up), `${up} m up, ${away} m away`).toEqual({ ok: true })
    expect(verdict(150, 60, 60, 400)).toMatchObject({ ok: false, reason: 'not-in-frame' })
    expect(verdict(230, 60, 60)).toMatchObject({ ok: false, reason: 'too-far' })
  })

  it('adds its wind on top of the breeze, pushing harder than the breeze', () => {
    const flight = { windX: 1, windZ: 0, windAccelX: 0.014, windAccelZ: 0 } as FlightConfig
    const out = withDustDevil(flight, { x: 10, z: 0 }, 1)
    expect(out.windX).toBe(11)
    expect(out.windAccelX - flight.windAccelX).toBeGreaterThan(10 * 0.014)
    expect(withDustDevil(flight, { x: 0, z: 0 }, 1)).toBe(flight)
  })

  it('refuses a picture once it has broken up', () => {
    const shot = missionById(missions, 'dust-devil')!.shots[0]
    const verdict = judgeShot(shot, { x: 0, z: 0, yaw: 0, agl: 10, airborne: true, grounded: false, crashed: false, rover: { x: 0, z: 0 } })
    expect(verdict).toMatchObject({ ok: false, reason: 'gone' })
  })
})
