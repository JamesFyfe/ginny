/** Does the worked steps for the playthrough: the rules only, ticked as the live game ticks them. */
import { expect } from 'vitest'
import { missionTuning } from '../config/campaign.ts'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { siteById } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { winchRules } from '../config/winch.ts'
import { stepCampaign, waitSeconds, type Campaign } from '../game/campaign.ts'
import { dustDevilAt, dustDevilSubject } from '../game/dustDevil.ts'
import { rimHeight } from '../game/loadGround.ts'
import { phobosFrame, shotSubject, shotTarget, sideDirection, subjectSize, type MissionDef, type ShotDef, type ShutterContext } from '../game/mission.ts'
import { earthDirection } from '../game/earthSky.ts'
import { crossingToFilm, crossingWakeSeconds, wakingClockRate } from '../game/phobosMission.ts'
import { easeRate, phobosFromSun } from '../game/phobosSun.ts'
import { washBand } from '../game/rotorWash.ts'
import { roverPose } from '../game/rover.ts'
import { surveyById } from '../game/survey.ts'
import { terrainHeight } from '../game/terrain.ts'
import { hoopOf, loadingCargo, placedFor, type WinchReport } from '../game/winch.ts'
import type { WorkStep } from '../game/workSteps.ts'

export function doWork(campaign: Campaign, def: MissionDef, index: number): Campaign {
  switch (def.shots[index].work?.kind) {
    case 'clear':
      return doClear(campaign, def, index)
    case 'film':
      return doFilm(campaign, def, index)
    case 'trace':
      return doTrace(campaign, def, index)
    case 'winch':
      return doWinch(campaign, def, index)
    default:
      return campaign
  }
}

/** Hovers beside the middle of the spot, a little above the bottom of the band, until the dust is gone. */
function doClear(campaign: Campaign, def: MissionDef, index: number): Campaign {
  const shot = def.shots[index]
  const agl = washBand(shot).min + 0.3
  const taken = (at: Campaign) => at.missions.find((state) => state.id === def.id)!.taken.includes(index)
  let next = campaign
  for (let t = 0; t < 120 && !taken(next); t += 0.25) {
    const target = shotTarget(shot, roverPose(next.rover))!
    next = stepCampaign(next, {
      dt: 0.25, drawWatts: 0, roverDistance: 100, agl, rotorSpeed: 0.8, airborne: true, grounded: false,
      craft: { x: target.x + shot.radius! / 2, z: target.z, agl },
    })
  }
  return next
}

/** One live tick of `dt` seconds with the camera running (or not) at `shutter`. */
export function filmTick(campaign: Campaign, shutter: ShutterContext, dt = 0.1, recording = true, clockRate: number = timeTuning.clockRate): Campaign {
  const percy = roverPose(campaign.rover)
  return stepCampaign(campaign, {
    dt,
    clockRate,
    drawWatts: 0,
    roverDistance: Math.hypot(shutter.x - percy.x, shutter.z - percy.z),
    agl: shutter.agl,
    airborne: shutter.airborne,
    grounded: shutter.grounded,
    onPad: shutter.onPad,
    rotorSpeed: shutter.airborne ? 1 : 0,
    craft: { x: shutter.x, z: shutter.z, agl: shutter.agl },
    film: { recording, shutter },
  })
}

/** Where a pilot would stand to film a framed shot now, looking at it. */
export function filmFrom(campaign: Campaign, shot: ShotDef): ShutterContext {
  const pose = roverPose(campaign.rover)
  const rover = { x: pose.x, z: pose.z, y: terrainHeight(pose.x, pose.z, terrainTuning) + 1, yaw: pose.yaw }
  if (shot.frame === phobosFrame) {
    // On open ground beside Percy, looking up.
    const at = { x: pose.x + 6, z: pose.z }
    const { sun } = phobosFromSun(campaign.absSeconds)
    const y = terrainHeight(at.x, at.z, terrainTuning) + 0.3
    return { ...at, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover, view: { ...at, y, dx: sun.x, dy: sun.y, dz: sun.z } }
  }
  const subject = shotSubject(shot, { rover, dustDevil: dustDevilSubject(dustDevilAt(campaign.missions, campaign.absSeconds)) }) ?? { ...rover }
  const back = missionTuning.wholePerSize * subjectSize(shot) + 2
  const side = shot.side ? sideDirection(pose.yaw, shot.side) : { x: 1, z: 0 }
  const at = { x: subject.x + side.x * back, z: subject.z + side.z * back }
  const agl = Math.min(shot.maxAgl ?? 5, 5)
  const y = terrainHeight(at.x, at.z, terrainTuning) + agl
  const [dx, dy, dz] = [subject.x - at.x, subject.y - y, subject.z - at.z]
  const length = Math.hypot(dx, dy, dz)
  return {
    ...at, yaw: 0, agl, airborne: true, grounded: false, crashed: false, rover, view: { ...at, y, dx: dx / length, dy: dy / length, dz: dz / length },
  }
}

/** Ginny on open ground beside Percy, or `at`, with the camera on Earth. */
export function earthFrom(campaign: Campaign, at?: { x: number; z: number }): ShutterContext {
  const pose = roverPose(campaign.rover)
  const spot = at ?? { x: pose.x + 6, z: pose.z }
  const y = terrainHeight(spot.x, spot.z, terrainTuning) + 0.3
  const { x: dx, y: dy, z: dz } = earthDirection(campaign.absSeconds)
  return { ...spot, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover: { x: pose.x, z: pose.z }, view: { ...spot, y, dx, dy, dz } }
}

/** Records, keeping the camera on the subject, until the step is in or one longest take is over. */
function doFilm(campaign: Campaign, def: MissionDef, index: number): Campaign {
  const shot = def.shots[index]
  const taken = (from: Campaign) => from.missions.find((state) => state.id === def.id)?.taken.includes(index) === true
  let next = campaign
  let rate: number = timeTuning.clockRate
  if (shot.frame === phobosFrame) {
    // Asleep until just before it, then watching the sun as the clock slows, and recording once Phobos is there.
    next = waitSeconds(next, crossingWakeSeconds(next) ?? 0, 100)
    const crossing = crossingToFilm(next)
    const tick = 0.1
    for (let t = 0; crossing && next.absSeconds < crossing.on.start && t < 2 * phobosSunTuning.wakeLead; t += tick) {
      rate = easeRate(rate, wakingClockRate(next), tick)
      next = filmTick(next, filmFrom(next, shot), tick, false, rate)
    }
  }
  for (let t = 0; t < 30 && !taken(next); t += 0.1) {
    rate = easeRate(rate, wakingClockRate(next), 0.1)
    next = filmTick(next, filmFrom(next, shot), 0.1, true, rate)
  }
  return next
}

/** Flies the survey's stations in order, in its height band and under the speed limit, until the step is done. */
function doTrace(campaign: Campaign, def: MissionDef, index: number): Campaign {
  const shot = def.shots[index]
  if (shot.work?.kind !== 'trace') return campaign
  const survey = surveyById(shot.work.survey)
  expect(survey, `${def.id}: survey ${shot.work.survey}`).toBeDefined()
  const dt = 0.1
  const speed = 7
  const agl = ((shot.minAgl ?? 0) + (shot.maxAgl ?? 10)) / 2
  let next = campaign
  let from = survey!.stations[0]
  for (const to of survey!.stations) {
    const metres = Math.hypot(to.x - from.x, to.z - from.z)
    const steps = Math.max(1, Math.ceil(metres / (speed * dt)))
    for (let i = 1; i <= steps; i += 1) {
      const x = from.x + ((to.x - from.x) * i) / steps
      const z = from.z + ((to.z - from.z) * i) / steps
      next = stepCampaign(next, { dt, drawWatts: 0, roverDistance: 400, airborne: true, rotorSpeed: 1, agl, speed, craft: { x, z, agl } })
      if (next.missions.find((state) => state.id === def.id)?.taken.includes(index)) return next
    }
    from = to
  }
  return next
}

/** A winch job as the live game sees it: Percy loads on the pad, then ticks with the load where a pilot would hold it. */
function doWinch(campaign: Campaign, def: MissionDef, index: number): Campaign {
  const shot = def.shots[index]
  const step = shot.work as Extract<WorkStep, { kind: 'winch' }>
  let next = loadingCargo(campaign) ? onPad(campaign, winchRules.loadSeconds + 0.5) : campaign
  const site = siteById(shot.site!)!
  switch (step.job) {
    case 'set':
      return hang(next, { ...site, y: terrainHeight(site.x, site.z, terrainTuning), resting: true }, step.seconds + 0.2)
    case 'probe':
      return hang(next, { ...site, y: rimHeight(site.x, site.z, terrainTuning) - winchRules.probeBelow - 0.5 }, step.seconds + 0.2)
    case 'overnight':
      for (let i = 0; i < 60 && taken(next, def) <= index; i += 1) next = waitSeconds(next, 1800, 200)
      return next
    case 'collect':
      return hang(next, hoopOf(placedFor(next, def.id, step.cargo)!), step.seconds + 0.2)
  }
}

const taken = (campaign: Campaign, def: MissionDef) => campaign.missions.find((item) => item.id === def.id)!.taken.length

/** Parked on Percy's pad, rotors stopped. */
function onPad(campaign: Campaign, seconds: number): Campaign {
  let next = campaign
  for (let t = 0; t < seconds; t += 0.1) {
    next = stepCampaign(next, { dt: 0.1, drawWatts: 0, roverDistance: 4, grounded: true, onPad: true, rotorSpeed: 0 })
  }
  return next
}

/** Hovering with the load (or the bare hook) held at a point. */
export function hang(campaign: Campaign, at: { x: number; y: number; z: number } & Partial<WinchReport>, seconds: number): Campaign {
  const winch: WinchReport = { length: 6, speed: 0, resting: false, wall: false, ...at }
  let next = campaign
  for (let t = 0; t < seconds; t += 0.1) {
    next = stepCampaign(next, {
      dt: 0.1, drawWatts: 0, roverDistance: 200, airborne: true, agl: 6, rotorSpeed: 0.9, craft: { x: at.x, z: at.z, agl: 6 }, winch,
    })
  }
  return next
}
