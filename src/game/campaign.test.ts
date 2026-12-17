import { describe, expect, it } from 'vitest'
import { hoppedCampaign } from '../test/campaigns.ts'
import { sites } from '../config/sites.ts'
import { timeTuning } from '../config/time.ts'
import { powerTuning } from '../config/power.ts'
import { radioTuning } from '../config/radio.ts'
import {
  logNotice,
  readLog,
  toggleLight,
  completeMissionNow,
  departureNews,
  createCampaign as newCampaign,
  describeTransfer,
  focusMission,
  formatDuration,
  hasUnsavedProgress,
  landAt,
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
} from './campaign.ts'
import { missions as missionDefs, type MissionState, type ShutterContext } from './mission.ts'
import { batteryFraction } from './power.ts'
import { roverPose } from './rover.ts'
import { clockAt, marsHourSeconds } from './time.ts'
import { roverStops } from '../config/rover.ts'
import { terrainHeight } from './terrain.ts'
import { terrainTuning } from '../config/tuning.ts'
import { linkBytesPerSecond } from './transfer.ts'

/** One step of `dt` seconds with the clock at real time, so game and real seconds agree. */
const tick = (dt: number, drawWatts = 0, roverDistance = 0) => ({ dt, drawWatts, roverDistance, clockRate: 1 })

/** Content and tuning values read at run time, so retuning a mission or the radio does not break these. */
const mission = (id: string) => missionDefs.find((def) => def.id === id)!
const base = (id: string) => mission(id).insight
const full = (id: string) => mission(id).insight + mission(id).bonusInsight
const testShot = mission('test-flight').shots[0]!
const testMin = testShot.minAgl!
const testMax = testShot.maxAgl!
const trackShot = mission('dust-devil-tracks').shots[0]!
const trackAgl = 8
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
  it('starts full, on sol 1 at 10:00, with only the test hop available', () => {
    const campaign = newCampaign()
    expect(campaign.batteryWh).toBe(powerTuning.capacityWh)
    expect(campaign.insight).toBe(0)
    expect(formatClockSol(campaign.absSeconds)).toBe('Sol 1')
    expect(campaign.missions[0]).toEqual({
      id: 'test-hop',
      status: 'available',
      taken: [],
      availableAt: campaign.absSeconds,
      availableStop: 0,
    })
    expect(campaign.missions.slice(1).every((mission) => mission.status === 'locked')).toBe(true)
  })

  it('needs no accept step, and counts a picture of Percy from 5 to 10 m up, not lower or higher', () => {
    const fresh = createCampaign()
    // A picture that fits nothing is still a picture: nothing sent.
    const parked = takePhoto(fresh, aboveRover(0, { airborne: false, grounded: true }))
    expect(parked.files).toEqual([])
    expect(parked.missions[1]?.status).toBe('available')
    // Lining it up but too low says why, naming the mission.
    const low = takePhoto(fresh, aboveRover(testMin - 0.5))
    expect(low.hint).toMatch(/^Check on Percy: Too low/)
    expect(low.files).toEqual([])
    expect(takePhoto(fresh, aboveRover(testMax + 1)).files).toEqual([])
    expect(takePhoto(fresh, aboveRover(testMin)).files).toHaveLength(1)
    // Percy has to be in the picture: looking away does not count.
    const rover = roverPose(fresh.rover)
    const away = takePhoto(fresh, aboveRover(testMin + 2, { view: lookAt(rover.x, testMin + 3, rover.z + 6, rover.x, testMin + 3, rover.z + 50) }))
    expect(away.files).toEqual([])
    expect(away.hint).toMatch(/not in the picture/)
    // Looking straight down on it counts.
    const down = takePhoto(fresh, aboveRover(testMin + 2, { x: rover.x, z: rover.z, view: { x: rover.x, y: 9, z: rover.z, dx: 0, dy: -1, dz: 0 } }))
    expect(down.files).toHaveLength(1)
    // So does a picture from well off to the side, inside the circle.
    const side = takePhoto(
      fresh,
      shotAt(testMin + 2, { x: rover.x + 25, z: rover.z, rover: { x: rover.x, z: rover.z, y: 1 }, view: lookAt(rover.x + 25, 9, rover.z, rover.x, 1, rover.z) }),
    )
    expect(side.files).toHaveLength(1)
  })

  it('stores a picture and pays its Insight once the rover has it', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin))
    expect(shot.files[0]).toMatchObject({ bytes: testShot.bytes, agl: testMin })
    expect(shot.missions[1]?.status).toBe('captured')
    expect(shot.outbound[0]?.transfer.bytesSent).toBe(0)
    // A second picture once it is in counts for nothing and says nothing.
    expect(takePhoto(shot, aboveRover(testMin + 2)).files).toHaveLength(1)

    const done = stepCampaign(shot, tick(sendSeconds(testShot.bytes)))
    expect(done.insight).toBe(full('test-flight'))
    // Everything the test flight opens is on the board straight away.
    // What it opens shows on the board, tagged New; the notice is the award alone.
    expect(done.notice).toMatch(new RegExp(`^Check on Percy complete\\. Insight \\+${full('test-flight')}`))
    expect(done.missions[1]?.status).toBe('complete')
    expect(status(done, 'first-hop')).toBe('available')
    expect(status(done, 'rover-portrait')).toBeUndefined()
    expect(done.files).toEqual([])
    expect(done.outbound).toEqual([])
  })

  it('does not move bytes beyond radio range', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 1))
    const held = stepCampaign(shot, tick(20, 0, 400))
    expect(held.insight).toBe(0)
    expect(held.outbound[0]?.transfer.bytesSent).toBe(0)
    expect(held.missions[1]?.status).toBe('captured')
    expect(describeTransfer(held.outbound[0]!, 400)).toMatch(/no link/)
  })

  it('pays the bonus within bonusSols of the mission opening, and only the base after', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 1))
    expect(shot.outbound[0]?.targetSol).toBe(2)
    // Early on sol 2 and sol 3, before Percy's drive window, so its news does not cover the award.
    const onTime = stepCampaign(
      { ...shot, absSeconds: shot.absSeconds + (timeTuning.solSeconds * 19) / 24 },
      tick(sendSeconds(testShot.bytes)),
    )
    expect(clockAt(onTime.absSeconds, timeTuning).sol).toBe(2)
    expect(onTime.insight).toBe(full('test-flight'))
    expect(onTime.notice).toMatch(
      new RegExp(`including a \\+${mission('test-flight').bonusInsight} bonus for being ahead of schedule`),
    )

    const late = stepCampaign(
      { ...shot, absSeconds: shot.absSeconds + (timeTuning.solSeconds * 43) / 24 },
      tick(sendSeconds(testShot.bytes)),
    )
    expect(clockAt(late.absSeconds, timeTuning).sol).toBe(3)
    expect(late.insight).toBe(base('test-flight'))
    expect(late.notice).toMatch(new RegExp(`^Check on Percy complete\\. Insight \\+${base('test-flight')}\\.`))
  })

  it('counts the bonus window from when the mission opened, not from the start', () => {
    const later = { ...createCampaign() }
    later.absSeconds += timeTuning.solSeconds * 3
    const opened = withComplete(later, ['test-flight'])
    const hop = opened.missions.find((mission) => mission.id === 'first-hop')
    expect(hop?.availableAt).toBe(later.absSeconds + 1)
    const flag = sites['first-hop']
    // Landing on the flag the same sol it opened earns the bonus at once.
    expect(landAt(opened, flag.x, flag.z).insight).toBe(full('first-hop'))
    // Two sols after it opened is past its one-sol bonus window, wherever the game started.
    const late = { ...opened, absSeconds: opened.absSeconds + timeTuning.solSeconds * 2 }
    expect(landAt(late, flag.x, flag.z).insight).toBe(base('first-hop'))
  })

  it('completes the first hop on landing inside the circle, with nothing to send', () => {
    const opened = withComplete(createCampaign(), ['test-flight'])
    const flag = sites['first-hop']
    const radius = mission('first-hop').shots[0]!.radius!
    const flying = stepCampaign(opened, { ...tick(1), airborne: true, craft: { x: flag.x, z: flag.z, agl: 3 } })
    expect(flying.missions.find((mission) => mission.id === 'first-hop')?.status).toBe('available')
    const wide = stepCampaign(opened, { ...tick(1), grounded: true, craft: { x: flag.x + radius + 1, z: flag.z, agl: 0 } })
    expect(wide.missions.find((mission) => mission.id === 'first-hop')?.status).toBe('available')
    const landed = stepCampaign(opened, { ...tick(1), grounded: true, craft: { x: flag.x + radius / 2, z: flag.z, agl: 0 } })
    expect(landed.missions.find((mission) => mission.id === 'first-hop')?.status).toBe('complete')
    expect(landed.outbound).toEqual([])
    expect(landed.notice).toMatch(new RegExp(`^First hop complete\\. Insight \\+${full('first-hop')}`))
  })

  it('holds the link while airborne and resumes it on the ground', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 2))
    expect(shot.outbound).toHaveLength(1)
    const flying = stepCampaign(shot, { ...tick(600), airborne: true })
    expect(flying.outbound[0]?.transfer.bytesSent).toBe(0)
    const parked = stepCampaign(flying, { ...tick(600), grounded: true })
    expect(parked.outbound).toHaveLength(0)
  })
})

describe('missions in general', () => {
  const tracksReady = () => focusMission(withComplete(createCampaign(), ['test-flight', 'first-hop']), 'dust-devil-tracks')
  const over = (id: 'tracks-1' | 'tracks-2' | 'tracks-3', back = 20) => trackView(id, back)

  it('pays a survey only when the last of its files reaches the rover', () => {
    let campaign = tracksReady()
    expect(status(campaign, 'dust-devil-tracks')).toBe('available')
    // Out of order, or too high: just pictures, counted for nothing.
    expect(takePhoto(campaign, over('tracks-2')).files).toEqual([])
    // Beyond the reach for a subject that size: the hint says why, for the mission it was lined up for.
    const far = takePhoto(campaign, over('tracks-1', 120))
    expect(far.files).toEqual([])
    expect(far.hint).toMatch(/^Dust-devil tracks: Tracks 1 is \d+ m away/)
    campaign = takePhoto(campaign, over('tracks-1'))
    expect(campaign.files).toHaveLength(1)
    // The first file lands while the survey is still open: no pay yet.
    campaign = stepCampaign(campaign, tick(sendSeconds(trackShot.bytes)))
    expect(campaign.outbound).toHaveLength(0)
    expect(campaign.insight).toBe(0)
    expect(status(campaign, 'dust-devil-tracks')).toBe('active')
    campaign = takePhoto(campaign, over('tracks-2'))
    campaign = takePhoto(campaign, over('tracks-3'))
    expect(status(campaign, 'dust-devil-tracks')).toBe('captured')
    expect(campaign.files).toHaveLength(2)
    // One file at a time: a short step moves only the oldest.
    const partial = stepCampaign(campaign, tick(5))
    expect(partial.outbound[0]?.transfer.bytesSent).toBeGreaterThan(0)
    expect(partial.outbound[1]?.transfer.bytesSent).toBe(0)
    const done = stepCampaign(campaign, tick(2 * sendSeconds(trackShot.bytes)))
    expect(done.insight).toBe(full('dust-devil-tracks'))
    expect(done.files).toEqual([])
    expect(status(done, 'dust-devil-tracks')).toBe('complete')
  })

  it('switches missions at any time and keeps each one\'s pictures', () => {
    let campaign = takePhoto(tracksReady(), over('tracks-1'))
    expect(status(campaign, 'dust-devil-tracks')).toBe('active')
    campaign = focusMission(campaign, 'ventifacts')
    expect(campaign.focus).toBe('ventifacts')
    campaign = focusMission(campaign, 'dust-devil-tracks')
    expect(campaign.missions.find((mission) => mission.id === 'dust-devil-tracks')?.taken).toEqual([0])
    // A mission that is not on the board cannot be focused.
    expect(focusMission(campaign, 'float-rock')).toBe(campaign)
  })

  it('counts a picture for another open mission when the focused one does not fit', () => {
    const campaign = focusMission(withComplete(createCampaign(), ['test-flight', 'first-hop']), 'ventifacts')
    const shot = takePhoto(campaign, over('tracks-1'))
    expect(status(shot, 'dust-devil-tracks')).toBe('active')
    expect(status(shot, 'ventifacts')).toBe('available')
    expect(shot.focus).toBe('dust-devil-tracks')
  })

  it("opens a stop's whole plan when the rover arrives, and upgrade missions once they are owned", () => {
    const padDone = withComplete(createCampaign(), [
      'test-flight',
      'first-hop',
      'percy-at-work',
      'ventifacts',
      'dust-devil-tracks',
    ])
    const atStop = stepCampaign({ ...padDone, rover: { ...padDone.rover, stop: 1 } }, tick(1))
    expect(status(atStop, 'pedestal-crater')).toBe('available')
    // Samples need the scoop; the float rock needs the battery as well.
    expect(status(atStop, 'spherule-patch')).toBe('locked')
    expect(status(atStop, 'float-rock')).toBe('locked')
    const scoop = stepCampaign({ ...atStop, owned: ['scoop-1'] }, tick(1))
    expect(status(scoop, 'spherule-patch')).toBe('available')
    expect(status(scoop, 'float-rock')).toBe('locked')
    const bought = stepCampaign({ ...scoop, owned: ['scoop-1', 'battery-1'] }, tick(1))
    expect(status(bought, 'float-rock')).toBe('available')
  })
})

describe('new missions', () => {
  it('words one or several', () => {
    expect(newMissionsNotice([])).toBe('')
    expect(newMissionsNotice(['A'])).toBe('New mission: A.')
    expect(newMissionsNotice(['A', 'B', 'C'])).toBe('New missions: A, B and C.')
  })

  it('has no limit on the board', () => {
    const open = withComplete(createCampaign(), ['test-flight', 'first-hop'])
    const ids = open.missions.filter((m) => m.status === 'available').map((m) => m.id)
    expect(ids).toEqual(['ventifacts', 'dust-devil-tracks'])
  })
})

describe('playtest complete', () => {
  it('pays an open mission at once and drops its queued files', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 5))
    expect(shot.outbound).toHaveLength(1)
    const done = completeMissionNow(shot, 'test-flight')
    expect(status(done, 'test-flight')).toBe('complete')
    expect(done.insight).toBe(full('test-flight'))
    expect(done.outbound).toEqual([])
    expect(done.files).toEqual([])
    expect(status(done, 'first-hop')).toBe('available')
  })

  it('leaves a locked or finished mission alone', () => {
    const fresh = createCampaign()
    expect(completeMissionNow(fresh, 'first-hop')).toBe(fresh)
    const done = completeMissionNow(fresh, 'test-flight')
    expect(completeMissionNow(done, 'test-flight')).toBe(done)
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
    expect(status(campaign, 'dust-devil-tracks')).toBe('complete')
    expect(campaign.insight).toBe(full('dust-devil-tracks'))
  })

  it('stops and says so when the link is lost part way, instead of leaving the file stuck', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 5))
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

/** Three track photos queued, as if taken and the craft then parked far from the rover. */
function tracksReadyFar(): Campaign {
  let campaign = focusMission(withComplete(createCampaign(), ['test-flight', 'first-hop']), 'dust-devil-tracks')
  for (const id of ['tracks-1', 'tracks-2', 'tracks-3'] as const) campaign = takePhoto(campaign, trackView(id, 20))
  expect(campaign.outbound).toHaveLength(3)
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

  it('tops Ginny up from Percy when she sleeps within reach of its arm, even at night', () => {
    const night = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    const beside = waitSeconds(night, 1800, 3)
    const away = waitSeconds(night, 1800, 100)
    expect(beside.batteryWh).toBeGreaterThan(away.batteryWh + 4)
  })

  it('does not skip time when the link cannot carry the file', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 5))
    const skipped = skipLink(shot, 400)
    expect(skipped.absSeconds).toBe(shot.absSeconds)
    expect(skipped.outbound[0]?.transfer.bytesSent).toBe(0)
    expect(skipped.hint).toMatch(/No link/)
  })

  it('finishes a send beside the rover when the wait is skipped', () => {
    const shot = takePhoto(createCampaign(), aboveRover(testMin + 5))
    const skipped = skipLink(shot, 0)
    expect(skipped.insight).toBe(full('test-flight'))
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
    const shot = takePhoto(saved, aboveRover(testMin + 2))
    expect(hasUnsavedProgress(shot, saved)).toBe(true)
  })
})

/** `back` m south of a track site and trackAgl up, the camera on the tracks. */
function trackView(id: 'tracks-1' | 'tracks-2' | 'tracks-3', back: number): ShutterContext {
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
    expect(midday.notice).toBe('Percy sets off for Silt Flats now.')
    // Finishing after the drive window: it waits for the next morning, and says so.
    const evening = departureNews(padState(20 * hour, rest), padState(20 * hour, padIds))
    expect(evening.notice).toMatch(/^Percy sets off for Silt Flats at \d\d:\d\d on sol 2\.$/)
    // Nothing changed: nothing said.
    const done = padState(13 * hour, padIds)
    expect(departureNews(done, done)).toBe(done)
    expect(last).toBeTruthy()
  })
})

describe('a picture that does not count', () => {
  it('names the mission whose shot Ginny was lining up, not the one on the board', () => {
    // Ventifacts on the board, but Ginny is lining up the tracks, too far off.
    const campaign = focusMission(withComplete(createCampaign(), ['test-flight', 'first-hop']), 'ventifacts')
    const far = takePhoto(campaign, trackView('tracks-1', 120))
    expect(far.hint).toMatch(/^Dust-devil tracks: /)
    // A casual picture far from any shot says nothing.
    const casual = takePhoto(campaign, shotAt(20, { x: 400, z: 400 }))
    expect(casual.hintId).toBe(campaign.hintId)
  })
})


describe('the update log', () => {
  it('files each new notice once, keeps it unread until dismissed, and never logs hints', () => {
    const start = createCampaign()
    const said = { ...start, notice: 'Percy has reached Silt Flats.', noticeId: start.noticeId + 1 }
    const logged = logNotice(start, said)
    expect(logged.log).toEqual([{ id: 1, text: 'Percy has reached Silt Flats.', at: start.absSeconds, read: false }])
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

describe('the test hop', () => {
  const air = (agl: number) => ({ ...tick(1), agl, airborne: true, grounded: false, rotorSpeed: 1 })
  const down = { ...tick(1), agl: 0, airborne: false, grounded: true, rotorSpeed: 0, craft: { x: 3, z: 2, agl: 0 } }
  const hop = (campaign: Campaign) => campaign.missions.find((m) => m.id === 'test-hop')?.status

  it('completes on landing anywhere after a climb to 5 m, not after a lower one', () => {
    let campaign = newCampaign()
    campaign = stepCampaign(campaign, air(4))
    campaign = stepCampaign(campaign, down)
    expect(hop(campaign)).toBe('available')
    // The low hop is spent on landing: it does not add up with the next one.
    campaign = stepCampaign(campaign, air(1.5))
    campaign = stepCampaign(campaign, down)
    expect(hop(campaign)).toBe('available')
    campaign = stepCampaign(campaign, air(5.2))
    campaign = stepCampaign(campaign, air(2))
    expect(hop(campaign)).toBe('available')
    campaign = stepCampaign(campaign, down)
    expect(hop(campaign)).toBe('complete')
    expect(campaign.insight).toBe(full('test-hop'))
    expect(campaign.missions.find((m) => m.id === 'test-flight')?.status).toBe('available')
  })
})
