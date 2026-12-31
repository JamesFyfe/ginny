import { describe, expect, it } from 'vitest'
import { hoppedCampaign, withPercyVisits } from '../test/campaigns.ts'
import { sites } from '../config/sites.ts'
import { timeTuning } from '../config/time.ts'
import { powerTuning } from '../config/power.ts'
import { radioTuning } from '../config/radio.ts'
import {
  campaignFromSave,
  logNotice,
  readLog,
  refreshMissions,
  toggleLight,
  completeMissionNow,
  departureNews,
  createCampaign as newCampaign,
  describeTransfer,
  focusMission,
  formatDuration,
  hasUnsavedProgress,
  newMissionsNotice,
  planSleep,
  skipLink,
  sleepStep,
  stepCampaign,
  takePhoto,
  waitSeconds,
  waitUntilCharged,
  wakeFromSleep,
  type Campaign,
  type SleepRun,
  chargeLinked,
  type CampaignTick,
} from './campaign.ts'
import { campaignTuning } from '../config/campaign.ts'
import { missions as missionDefs, type MissionState, type ShutterContext } from './mission.ts'
import { batteryFraction } from './power.ts'
import { roverPose, roverRoute } from './rover.ts'
import { clockAt, marsHourSeconds } from './time.ts'
import { roverStops, roverVisitTuning } from '../config/rover.ts'
import { terrainHeight } from './terrain.ts'
import { terrainTuning } from '../config/tuning.ts'
import { linkBytesPerSecond } from './transfer.ts'

/** One step of `dt` seconds with the clock at real time, so game and real seconds agree. */
const tick = (dt: number, drawWatts = 0, roverDistance = 0) => ({ dt, drawWatts, roverDistance, clockRate: 1 })

/** Content and tuning values read at run time, so retuning a mission or the radio does not break these. */
const mission = (id: string) => missionDefs.find((def) => def.id === id)!
const base = (id: string) => mission(id).insight
const testShot = mission('check-on-percy').shots[0]!
const trackShot = mission('lines-in-the-sand').shots[0]!
const padToTracks = ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad']
/** Seconds to send one file of the given size beside the rover, plus a margin. */
const sendSeconds = (bytes: number) => Math.ceil(bytes / linkBytesPerSecond(0, radioTuning)) + 1

/** Shutter in the air over the pad, on the onboard camera. */
function shotAt(agl: number, overrides: Partial<ShutterContext> = {}): ShutterContext {
  return {
    x: 0,
    z: 0,
    yaw: 0,
    agl,
    airborne: true,
    grounded: false,
    crashed: false,
    rover: roverPose(createCampaign().rover),
    ...overrides,
  }
}

/** A few metres south of the parked rover, the onboard camera on it. */
function aboveRover(agl: number, overrides: Partial<ShutterContext> = {}): ShutterContext {
  const rover = roverPose(createCampaign().rover)
  return shotAt(agl, {
    x: rover.x,
    z: rover.z + 6,
    rover: { x: rover.x, z: rover.z, y: 1 },
    view: lookAt(rover.x, agl + 1, rover.z + 6, rover.x, 1, rover.z),
    ...overrides,
  })
}

/** Check on Percy: landed a few metres south of the rover, the onboard camera on it. */
function fromGround(overrides: Partial<ShutterContext> = {}): ShutterContext {
  return aboveRover(0, { airborne: false, grounded: true, ...overrides })
}

function lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
  const length = Math.hypot(tx - x, ty - y, tz - z)
  return { x, y, z, dx: (tx - x) / length, dy: (ty - y) / length, dz: (tz - z) / length }
}

function status(campaign: Campaign, id: string): MissionState['status'] | undefined {
  return campaign.missions.find((mission) => mission.id === id)?.status
}

/** Marks missions complete without flying them; one step then opens everything that is ready. */
const createCampaign = hoppedCampaign

function withComplete(campaign: Campaign, ids: string[]): Campaign {
  const missions = campaign.missions.map((mission) =>
    ids.includes(mission.id) ? { ...mission, status: 'complete' as const, availableAt: campaign.absSeconds } : mission,
  )
  return stepCampaign({ ...campaign, missions }, tick(1))
}

describe('test flight loop', () => {
  it('starts full, on sol 1 at 10:00, with only Check on Percy available', () => {
    const campaign = newCampaign()
    expect(campaign.batteryWh).toBe(powerTuning.capacityWh)
    expect(campaign.insight).toBe(0)
    expect(formatClockSol(campaign.absSeconds)).toBe('Sol 1')
    expect(campaign.missions[0]).toEqual({
      id: 'check-on-percy',
      status: 'available',
      taken: [],
      availableAt: campaign.absSeconds,
      availableStop: 0,
    })
    expect(campaign.missions.slice(1).every((mission) => mission.status === 'locked')).toBe(true)
  })

  it('needs no accept step, and counts a picture of Percy taken from the ground, not in the air', () => {
    const fresh = createCampaign()
    // In the air it does not count, and says why, naming the mission.
    const flying = takePhoto(fresh, aboveRover(6))
    expect(flying.files).toEqual([])
    expect(flying.hint).toMatch(/^Check on Percy: Land first/)
    expect(flying.missions[0]?.status).toBe('available')
    // She starts on Percy's deck pad, and the picture counts from there: no flight needed.
    expect(takePhoto(fresh, fromGround({ onPad: true })).files).toHaveLength(1)
    expect(takePhoto(fresh, fromGround()).files).toHaveLength(1)
    // Percy has to be in the picture: looking away does not count.
    const rover = roverPose(fresh.rover)
    const away = takePhoto(fresh, fromGround({ view: lookAt(rover.x, 1, rover.z + 6, rover.x, 1, rover.z + 50) }))
    expect(away.files).toEqual([])
    expect(away.hint).toMatch(/not in the picture/)
  })

  it('stores a picture and pays its Insight once the rover has it', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    expect(shot.files[0]).toMatchObject({ bytes: testShot.bytes })
    expect(shot.missions[0]?.status).toBe('captured')
    expect(shot.outbound[0]?.transfer.bytesSent).toBe(0)
    // A second picture once it is in counts for nothing and says nothing.
    expect(takePhoto(shot, fromGround()).files).toHaveLength(1)

    const done = stepCampaign(shot, tick(sendSeconds(testShot.bytes)))
    expect(done.insight).toBe(base('check-on-percy'))
    // Everything the test flight opens is on the board straight away.
    // What it opens shows on the board, tagged New; the notice is the award alone.
    expect(done.notice).toMatch(new RegExp(`^Check on Percy complete\\. Insight \\+${base('check-on-percy')}`))
    expect(done.missions[0]?.status).toBe('complete')
    expect(status(done, 'first-hop')).toBe('available')
    expect(status(done, 'land-on-the-hill')).toBe('locked')
    expect(status(done, 'rover-portrait')).toBeUndefined()
    expect(done.files).toEqual([])
    expect(done.outbound).toEqual([])
  })

  it('does not move bytes beyond radio range', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    const held = stepCampaign(shot, tick(20, 0, 400))
    expect(held.insight).toBe(0)
    expect(held.outbound[0]?.transfer.bytesSent).toBe(0)
    expect(held.missions[0]?.status).toBe('captured')
    expect(describeTransfer(held.outbound[0]!, 400)).toMatch(/no link/)
  })

  it('pays the same Insight however long the mission took', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    const late = stepCampaign(
      { ...shot, absSeconds: shot.absSeconds + (timeTuning.solSeconds * 43) / 24 },
      tick(sendSeconds(testShot.bytes)),
    )
    expect(clockAt(late.absSeconds, timeTuning).sol).toBe(3)
    expect(late.insight).toBe(base('check-on-percy'))
    expect(late.notice).toMatch(new RegExp(`^Check on Percy complete\\. Insight \\+${base('check-on-percy')}\\.`))
  })

  it('completes the first hop: reach 5 m, then land on the ground, not the pad', () => {
    const opened = withComplete(createCampaign(), ['check-on-percy'])
    const hop = (state: Campaign) => state.missions.find((mission) => mission.id === 'first-hop')?.status
    const at = { x: 30, z: 30 }
    // A low hop is not enough.
    const low = stepCampaign(opened, { ...tick(1), airborne: true, agl: 4, craft: { ...at, agl: 4 } })
    expect(hop(stepCampaign(low, { ...tick(1), grounded: true, craft: { ...at, agl: 0 } }))).toBe('available')
    const high = stepCampaign(opened, { ...tick(1), airborne: true, agl: 5.2, craft: { ...at, agl: 5.2 } })
    expect(hop(high)).toBe('active')
    // Percy's pad does not count.
    const pad = stepCampaign(high, { ...tick(1), grounded: true, onPad: true, craft: { ...at, agl: 0 } })
    expect(hop(pad)).toBe('active')
    const landed = stepCampaign(high, { ...tick(1), grounded: true, craft: { ...at, agl: 0 } })
    expect(hop(landed)).toBe('complete')
    expect(landed.outbound).toEqual([])
    expect(status(landed, 'land-on-the-hill')).toBe('available')
  })

  it('completes landing on the mark inside the circle, with nothing to send', () => {
    const opened = withComplete(createCampaign(), ['check-on-percy', 'first-hop'])
    const flag = sites['first-hop']
    const landAt = (dx: number, dz: number) =>
      stepCampaign(opened, { ...tick(1), grounded: true, craft: { x: flag.x + dx, z: flag.z + dz, agl: 0 } })
    const flying = stepCampaign(opened, { ...tick(1), airborne: true, craft: { x: flag.x, z: flag.z, agl: 3 } })
    expect(flying.missions.find((mission) => mission.id === 'land-on-the-hill')?.status).toBe('available')
    // The slope and the ground at its foot do not count, though they are as near as the far ends of the top.
    for (const [dx, dz] of [[20, 0], [28, 0], [-20, -12], [0, 32]]) {
      expect(landAt(dx, dz).missions.find((mission) => mission.id === 'land-on-the-hill')?.status, `${dx}, ${dz}`).toBe('available')
    }
    // The whole top does, end to end.
    for (const [dx, dz] of [[0, 0], [10, -16], [12, 0], [-14, 6], [-12, 22]]) {
      expect(landAt(dx, dz).missions.find((mission) => mission.id === 'land-on-the-hill')?.status, `${dx}, ${dz}`).toBe('complete')
    }
    const landed = landAt(5, 0)
    expect(landed.missions.find((mission) => mission.id === 'land-on-the-hill')?.status).toBe('complete')
    expect(landed.outbound).toEqual([])
    expect(landed.notice).toMatch(new RegExp(`^Land on the hill complete\\. Insight \\+${base('land-on-the-hill')}`))
  })

  it('holds the link while airborne and resumes it on the ground', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    expect(shot.outbound).toHaveLength(1)
    const flying = stepCampaign(shot, { ...tick(600), airborne: true })
    expect(flying.outbound[0]?.transfer.bytesSent).toBe(0)
    const parked = stepCampaign(flying, { ...tick(600), grounded: true })
    expect(parked.outbound).toHaveLength(0)
  })
})

describe('missions in general', () => {
  const tracksReady = () => focusMission(withComplete(createCampaign(), padToTracks), 'lines-in-the-sand')
  const over = (id: 'tracks-1' | 'tracks-2', back?: number) => trackView(id, back)

  it('pays a survey only when the last of its files reaches the rover', () => {
    let campaign = tracksReady()
    expect(status(campaign, 'lines-in-the-sand')).toBe('available')
    // Either line first.
    expect(takePhoto(campaign, over('tracks-2')).missions.find((mission) => mission.id === 'lines-in-the-sand')?.taken).toEqual([1])
    // Beyond the reach for a subject that size: the hint says why, for the mission it was lined up for.
    const far = takePhoto(campaign, over('tracks-1', 125))
    expect(far.files).toEqual([])
    expect(far.hint).toMatch(/^Lines in the sand: First dark line is .* away/)
    campaign = takePhoto(campaign, over('tracks-1'))
    expect(campaign.files).toHaveLength(1)
    // Pictures wait until every shot for the mission is in.
    expect(campaign.outbound).toHaveLength(0)
    campaign = stepCampaign(campaign, tick(sendSeconds(trackShot.bytes)))
    expect(campaign.files).toHaveLength(1)
    expect(campaign.insight).toBe(0)
    expect(status(campaign, 'lines-in-the-sand')).toBe('active')
    campaign = takePhoto(campaign, over('tracks-2'))
    expect(status(campaign, 'lines-in-the-sand')).toBe('captured')
    expect(campaign.outbound).toHaveLength(2)
    expect(campaign.files).toHaveLength(2)
    // One file at a time: a short step moves only the oldest.
    const partial = stepCampaign(campaign, tick(5))
    expect(partial.outbound[0]?.transfer.bytesSent).toBeGreaterThan(0)
    expect(partial.outbound[1]?.transfer.bytesSent).toBe(0)
    const done = stepCampaign(campaign, tick(2 * sendSeconds(trackShot.bytes)))
    expect(done.insight).toBe(base('lines-in-the-sand'))
    expect(done.files).toEqual([])
    expect(status(done, 'lines-in-the-sand')).toBe('complete')
  })

  it('keeps the current mission\'s pictures and will not focus a locked one', () => {
    let campaign = takePhoto(tracksReady(), over('tracks-1'))
    expect(status(campaign, 'lines-in-the-sand')).toBe('active')
    expect(focusMission(campaign, 'resource-scanner')).toBe(campaign)
    expect(campaign.missions.find((mission) => mission.id === 'lines-in-the-sand')?.taken).toEqual([0])
    expect(focusMission(campaign, 'the-black-boulder')).toBe(campaign)
  })

  it('counts a picture for the current chain mission', () => {
    const campaign = tracksReady()
    const shot = takePhoto(campaign, over('tracks-1'))
    expect(status(shot, 'lines-in-the-sand')).toBe('active')
    expect(status(shot, 'resource-scanner')).toBe('locked')
  })

  it("opens the next chain mission when the rover arrives, and upgrade missions once they are owned", () => {
    const padDone = withComplete(createCampaign(), [
      'check-on-percy',
      'first-hop',
      'land-on-the-hill',
      'percys-pad',
      'lines-in-the-sand',
    ])
    // The tutorial completes once the scanner is fitted.
    expect(status(padDone, 'resource-scanner')).toBe('available')
    const fitted = stepCampaign({ ...padDone, owned: ['scanner-1'] }, tick(1))
    expect(status(fitted, 'resource-scanner')).toBe('complete')
    // The basalt sand needs the scoop.
    expect(status(fitted, 'black-sand')).toBe('locked')
    const scoop = stepCampaign({ ...fitted, owned: ['scanner-1', 'scoop-1'] }, tick(1))
    expect(status(scoop, 'black-sand')).toBe('available')
    const sanded = withComplete(scoop, ['black-sand'])
    // Everything on the flats waits for Percy there, then follows the scouting, one at a time.
    expect(status(sanded, 'scout-percys-path')).toBe('locked')
    const atStop = stepCampaign({ ...sanded, rover: { ...sanded.rover, stop: 1 } }, tick(1))
    expect(status(atStop, 'scout-percys-path')).toBe('available')
    expect(status(atStop, 'black-beads')).toBe('locked')
    const scouted = withComplete(atStop, ['scout-percys-path'])
    expect(status(scouted, 'black-beads')).toBe('available')
    expect(status(scouted, 'the-black-boulder')).toBe('locked')
    const sampled = withComplete(scouted, ['black-beads'])
    expect(status(sampled, 'the-black-boulder')).toBe('available')
    expect(status(sampled, 'rounded-pebbles')).toBe('locked')
  })
})

describe('a save from an older route', () => {
  const d = roverRoute.stopDistances
  const load = (rover: Campaign['rover'], done: string[]) =>
    campaignFromSave({ ...withComplete(createCampaign(), done), rover, finds: [], explored: undefined })

  it('keeps Percy on its own leg when the route has changed length', () => {
    expect(load({ distance: d[3] - 90, stop: 3 }, []).rover.distance).toBe(d[3])
    expect(load({ distance: d[2] + 40, stop: 1 }, []).rover.distance).toBe(d[2])
  })

  it('opens Scout Percy\'s path when Percy is already past the split', () => {
    const done = missionDefs.slice(0, missionDefs.findIndex((def) => def.id === 'scout-percys-path')).map((def) => def.id)
    const past = load({ distance: d[2] - 60, stop: 1 }, done)
    const next = stepCampaign({ ...past, owned: ['scoop-1'] }, tick(1))
    expect(status(next, 'scout-percys-path')).toBe('available')
  })

  // The bead sample used to come before the scouting: such a save still has the scouting to do.
  it("keeps Scout Percy's path for a save that did the bead sample first", () => {
    const before = missionDefs.slice(0, missionDefs.findIndex((def) => def.id === 'scout-percys-path')).map((def) => def.id)
    const saved = (beads: 'complete' | 'active' | 'captured', scouting: 'locked' | 'available' | 'active') => {
      const start = withComplete(createCampaign(), before)
      return campaignFromSave({
        ...start,
        owned: ['scoop-1'],
        rover: { distance: d[1], stop: 1 },
        explored: undefined,
        missions: start.missions.map((state) =>
          state.id === 'black-beads'
            ? { ...state, status: beads, taken: beads === 'active' ? [] : [0], availableAt: 0 }
            : state.id === 'scout-percys-path'
              ? { ...state, status: scouting, taken: scouting === 'active' ? [0] : [], availableAt: scouting === 'locked' ? null : 0 }
              : state,
        ),
      })
    }
    for (const scouting of ['locked', 'available', 'active'] as const) {
      const loaded = saved('complete', scouting)
      expect(status(loaded, 'black-beads'), scouting).toBe('complete')
      expect(status(loaded, 'scout-percys-path'), scouting).toBe(scouting === 'active' ? 'active' : 'available')
      expect(status(loaded, 'the-black-boulder'), scouting).toBe('locked')
    }
    // Mid-way through the beads, those are finished first.
    const midway = saved('captured', 'locked')
    expect(status(midway, 'black-beads')).toBe('captured')
    expect(status(midway, 'scout-percys-path')).toBe('locked')
    const beads = refreshMissions({ ...midway, missions: midway.missions.map((state) => (state.id === 'black-beads' ? { ...state, status: 'complete' as const } : state)) })
    expect(status(beads, 'scout-percys-path')).toBe('available')
    expect(status(beads, 'the-black-boulder')).toBe('locked')
    // Loading again changes nothing.
    expect(status(campaignFromSave({ ...beads, explored: undefined }), 'scout-percys-path')).toBe('available')
  })
})

describe('new missions', () => {
  it('words one or several', () => {
    expect(newMissionsNotice([])).toBe('')
    expect(newMissionsNotice(['A'])).toBe('New mission: A.')
    expect(newMissionsNotice(['A', 'B', 'C'])).toBe('New missions: A, B and C.')
  })

  it('keeps one chain mission on the board', () => {
    const open = withComplete(createCampaign(), padToTracks)
    const ids = open.missions.filter((m) => m.status === 'available').map((m) => m.id)
    expect(ids).toEqual(['lines-in-the-sand'])
  })
})

describe('playtest complete', () => {
  it('pays an open mission at once and drops its queued files', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    expect(shot.outbound).toHaveLength(1)
    const done = completeMissionNow(shot, 'check-on-percy')
    expect(status(done, 'check-on-percy')).toBe('complete')
    expect(done.insight).toBe(base('check-on-percy'))
    expect(done.outbound).toEqual([])
    expect(done.files).toEqual([])
    expect(status(done, 'first-hop')).toBe('available')
  })

  it('leaves a locked or finished mission alone', () => {
    const fresh = createCampaign()
    expect(completeMissionNow(fresh, 'land-on-the-hill')).toBe(fresh)
    const done = completeMissionNow(fresh, 'check-on-percy')
    expect(completeMissionNow(done, 'check-on-percy')).toBe(done)
  })
})

describe('played sleep', () => {
  /** Plays a sleep the way the scene does: a slice at a time, with the radio path each slice. */
  function play(campaign: Campaign, run: SleepRun, distance: (c: Campaign) => number, slice = 600) {
    let current = campaign
    let state = run
    for (let i = 0; i < 10_000; i += 1) {
      const step = sleepStep(current, state, slice, distance(current))
      current = step.campaign
      state = step.run
      if (step.done) return { campaign: wakeFromSleep(current, state, distance(current)), run: state }
    }
    throw new Error('sleep never ended')
  }

  it('sends every queued file, not just the first, from far away', () => {
    let campaign = tracksReadyFar()
    const run = planSleep(campaign, 'send', 200)
    expect(run).not.toBeNull()
    const woke = play(campaign, run!, () => 200)
    campaign = woke.campaign
    expect(campaign.outbound).toEqual([])
    expect(status(campaign, 'lines-in-the-sand')).toBe('complete')
    expect(campaign.insight).toBe(base('lines-in-the-sand'))
  })

  it('stops and says so when the link is lost part way, instead of leaving the file stuck', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    const run = planSleep(shot, 'send', 250)!
    // Percy drives off mid-sleep: past radio range after the first slice.
    const woke = play(shot, run, (c) => (c.absSeconds > shot.absSeconds ? 400 : 250))
    expect(woke.campaign.outbound).toHaveLength(1)
    expect(woke.campaign.notice).toMatch(/No link to the rover from here/)
    expect(woke.run.elapsed).toBeLessThan(run.seconds)
  })

  it('wakes as soon as the battery is full', () => {
    const night = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    const run = planSleep(night, 'charge', 0)!
    const woke = play(night, run, () => 0, 120)
    expect(batteryFraction(woke.campaign.batteryWh, powerTuning)).toBeGreaterThanOrEqual(0.995)
  })

  it('has nothing to plan when there is nothing to wait for', () => {
    expect(planSleep(createCampaign(), 'charge', 0)).toBeNull()
    expect(planSleep(createCampaign(), 'send', 0)).toBeNull()
  })
})

/** Both photos of Lines in the sand queued, as if taken and the craft then parked far from the rover. */
function tracksReadyFar(): Campaign {
  let campaign = focusMission(withComplete(createCampaign(), ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad']), 'lines-in-the-sand')
  for (const id of ['tracks-1', 'tracks-2'] as const) campaign = takePhoto(campaign, trackView(id))
  expect(campaign.outbound).toHaveLength(2)
  return campaign
}

describe('time skips', () => {
  it('charges through the night and stops once the pack is full', () => {
    const night = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    // Out of reach of Percy's arm, so only the panel charges.
    const charged = waitUntilCharged(night, 100)
    expect(batteryFraction(charged.batteryWh, powerTuning)).toBeGreaterThanOrEqual(0.995)
    expect(charged.absSeconds).toBeGreaterThan(3 * 3600)
    expect(charged.absSeconds - night.absSeconds).toBeLessThan(timeTuning.solSeconds * 2)
    expect(charged.notice).toMatch(/Waited/)
  })

  it("tops Ginny up from Percy when she sleeps on its pad, even at night, and not on the ground beside it", () => {
    const night = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    const onPad = waitSeconds(night, 1800, 2, true)
    const ground = waitSeconds(night, 1800, 3)
    const away = waitSeconds(night, 1800, 100)
    expect(onPad.batteryWh).toBeGreaterThan(away.batteryWh + 4)
    expect(ground.batteryWh).toBeCloseTo(away.batteryWh, 6)
  })

  it('starts Percy\'s charge only once its charge arm is plugged in, and unplugs on liftoff', () => {
    const night: Campaign = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    const parked = { ...tick(0.5, 0, 3), grounded: true, onPad: true, rotorSpeed: 0, clockRate: 20 }
    let c = night
    // Reaching over: no power yet.
    for (let t = 0; t + 0.5 < campaignTuning.chargeLinkSeconds; t += 0.5) c = stepCampaign(c, parked)
    expect(chargeLinked(c)).toBe(false)
    expect(c.batteryWh).toBeLessThanOrEqual(night.batteryWh)
    c = stepCampaign(c, parked)
    expect(chargeLinked(c)).toBe(true)
    const plugged = stepCampaign(c, parked)
    expect(plugged.batteryWh).toBeGreaterThan(c.batteryWh)
    // The rotors spin up: the arm lets go at once.
    const off = stepCampaign(plugged, { ...parked, rotorSpeed: 0.3 })
    expect(off.chargeLink).toBe(0)
  })

})

describe('Percy coming over to Ginny on the ground (roverVisitTuning switches, off by default)', () => {
  withPercyVisits()

  it('comes over to charge her, and the charger waits until it is parked', () => {
    const night = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    const start = roverPose(night.rover)
    // Off Percy's right side, inside arm's reach.
    const right = { x: Math.cos(start.yaw), z: -Math.sin(start.yaw) }
    const craft = { x: start.x + right.x * 4.2, z: start.z + right.z * 4.2, agl: 0 }
    // In reach counts as on the pad here (roverPadTuning.useFromPad off).
    const parked = { ...tick(0.1, 0, 4.2), grounded: true, onPad: true, rotorSpeed: 0, clockRate: 1, craft }
    const run = (from: Campaign, seconds: number, extra: Partial<CampaignTick> = {}) => {
      let c = from
      for (let t = 0; t < seconds; t += 0.1) {
        const pose = roverPose(c.rover)
        c = stepCampaign(c, { ...parked, ...extra, roverDistance: Math.hypot(craft.x - pose.x, craft.z - pose.z) })
      }
      return c
    }
    // A low pack starts the charge, which calls Percy over after the settle; the charger waits until it has parked.
    let c = run(night, roverVisitTuning.settleSeconds + 0.3)
    expect(c.rover.visit?.moving).toBe(true)
    let reachedWhileMoving = false
    for (let t = 0; t < 30; t += 0.1) {
      c = run(c, 0.1)
      if (c.rover.visit?.moving && (c.chargeLink ?? 0) > 0) reachedWhileMoving = true
    }
    const pose = roverPose(c.rover)
    expect(Math.hypot(craft.x - pose.x, craft.z - pose.z)).toBeCloseTo(roverVisitTuning.standoff, 1)
    expect(reachedWhileMoving).toBe(false)
    expect(chargeLinked(c)).toBe(true)
    // Rotors on for a moment, then off: it sits where it is rather than turning away and back.
    const toggled = run(run(c, 1, { rotorSpeed: 0.5 }), 1)
    expect(toggled.rover.visit).toEqual({ ...c.rover.visit, moving: false })
    // She flies off: after its pause, Percy drives back onto its route and the visit ends.
    for (let t = 0; t < 40; t += 0.1) c = stepCampaign(c, { ...tick(0.1, 0, 50), airborne: true, clockRate: 1 })
    expect(c.rover.visit).toBeUndefined()
  })

  it('sends Percy over the moment she opens the workshop', () => {
    const start = roverPose(createCampaign().rover)
    const right = { x: Math.cos(start.yaw), z: -Math.sin(start.yaw) }
    const craft = { x: start.x + right.x * 4.2, z: start.z + right.z * 4.2, agl: 0 }
    const open = { ...tick(0.1, 0, 4.2), grounded: true, rotorSpeed: 0, clockRate: 1, craft, callPercy: true }
    const c = stepCampaign(stepCampaign(createCampaign(), open), open)
    expect(c.rover.visit?.moving).toBe(true)
  })
})

describe('time skips, sending', () => {
  it('does not skip time when the link cannot carry the file', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    const skipped = skipLink(shot, 400)
    expect(skipped.absSeconds).toBe(shot.absSeconds)
    expect(skipped.outbound[0]?.transfer.bytesSent).toBe(0)
    expect(skipped.hint).toMatch(/No link/)
  })

  it('finishes a send beside the rover when the wait is skipped', () => {
    const shot = takePhoto(createCampaign(), fromGround())
    const skipped = skipLink(shot, 0)
    expect(skipped.insight).toBe(base('check-on-percy'))
    expect(skipped.outbound).toEqual([])
  })

  it('leaves a full pack alone', () => {
    const full = createCampaign()
    expect(waitUntilCharged(full, 0)).toBe(full)
    expect(waitSeconds(full, 0, 0)).toBe(full)
  })
})

describe('battery empty', () => {
  it('warns once when a flight drains the pack', () => {
    // Enough draw to empty the pack in 100 s, whatever its size.
    const drainWatts = (powerTuning.capacityWh * 3600) / 100
    const flying = { airborne: true, rotorSpeed: 1 }
    const drained = stepCampaign(createCampaign(), { ...tick(200, drainWatts), ...flying })
    expect(drained.batteryWh).toBe(0)
    expect(drained.notice).toMatch(/battery is empty/i)
    const again = stepCampaign(drained, { ...tick(1, drainWatts), ...flying })
    expect(again.notice).toBe(drained.notice)
    expect(again.noticeId).toBe(drained.noticeId)
  })
})

describe('duration labels', () => {
  it('formats seconds, minutes, and hours', () => {
    expect(formatDuration(20)).toBe('20 s')
    expect(formatDuration(3600)).toBe('1 h')
    expect(formatDuration(5400)).toBe('1 h 30 min')
  })
})

describe('unsaved progress', () => {
  it('is the photo and the insight, not the clock', () => {
    const saved = createCampaign()
    const later = stepCampaign(saved, tick(30))
    expect(hasUnsavedProgress(later, saved)).toBe(false)
    const shot = takePhoto(saved, fromGround())
    expect(hasUnsavedProgress(shot, saved)).toBe(true)
  })
})

/** `back` m south of a track site and trackAgl up, the camera on the tracks. */
/** Lined up on the middle of either dark line. */
function trackView(id: 'tracks-1' | 'tracks-2', back = 20): ShutterContext {
  const trackAgl = 22
  const site = sites[id]
  const ground = terrainHeight(site.x, site.z, terrainTuning)
  return shotAt(trackAgl, {
    x: site.x,
    z: site.z + back,
    view: lookAt(site.x, ground + trackAgl, site.z + back, site.x, ground + 0.5, site.z),
  })
}

function formatClockSol(absSeconds: number): string {
  return `Sol ${clockAt(absSeconds, timeTuning).sol}`
}

describe('departure news', () => {
  const padIds = roverStops[0].departAfter ?? []
  const hour = marsHourSeconds(timeTuning)
  function padState(absSeconds: number, done: readonly string[]): Campaign {
    const fresh = createCampaign()
    return {
      ...fresh,
      absSeconds,
      missions: fresh.missions.map((m) => (done.includes(m.id) ? { ...m, status: 'complete' as const } : m)),
    }
  }

  it('says when Percy leaves once the last mission holding it completes', () => {
    const last = padIds[padIds.length - 1]!
    const rest = padIds.slice(0, -1)
    const midday = departureNews(padState(13 * hour, rest), padState(13 * hour, padIds))
    expect(midday.notice).toBe('Percy sets off for the flats now.')
    expect(logNotice(padState(13 * hour, rest), midday).log.at(-1)).toMatchObject({ text: midday.notice, read: true })
    // Finishing after the drive window: it waits for the next morning, and says so.
    const evening = departureNews(padState(20 * hour, rest), padState(20 * hour, padIds))
    expect(evening.notice).toMatch(/^Percy sets off for the flats at \d\d:\d\d on sol 2\.$/)
    // Nothing changed: nothing said.
    const done = padState(13 * hour, padIds)
    expect(departureNews(done, done)).toBe(done)
    expect(last).toBeTruthy()
  })
})

describe('a picture that does not count', () => {
  it('names the mission whose shot Ginny was lining up, not the one on the board', () => {
    // Lines in the sand on the board; Ginny is lining up the first dark line, too far off.
    const campaign = focusMission(withComplete(createCampaign(), ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad']), 'lines-in-the-sand')
    const far = takePhoto(campaign, trackView('tracks-1', 125))
    expect(far.hint).toMatch(/^Lines in the sand: /)
    // A casual picture far from any shot says nothing.
    const casual = takePhoto(campaign, shotAt(20, { x: 400, z: 400 }))
    expect(casual.hintId).toBe(campaign.hintId)
  })
})


describe('the update log', () => {
  it('files each new notice once, keeps it unread until dismissed, and never logs hints', () => {
    const start = createCampaign()
    const said = { ...start, notice: 'Percy has reached the flats.', noticeId: start.noticeId + 1 }
    const logged = logNotice(start, said)
    expect(logged.log).toEqual([{ id: 1, text: 'Percy has reached the flats.', at: start.absSeconds, read: false }])
    // Nothing new: nothing filed. The same line again while unread: still one entry.
    expect(logNotice(logged, logged).log).toHaveLength(1)
    expect(logNotice(logged, { ...logged, noticeId: logged.noticeId + 1 }).log).toHaveLength(1)
    const hinted = toggleLight(logged)
    expect(hinted.hint).toMatch(/No landing light/)
    expect(logNotice(logged, hinted).log).toHaveLength(1)
    const read = readLog(logged, 1)
    expect(read.log[0].read).toBe(true)
    expect(readLog(read, 'all')).toBe(read)
  })
})
