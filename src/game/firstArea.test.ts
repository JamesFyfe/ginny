/**
 * Plays the whole first area through the pure rules: missions, Insight,
 * upgrades and the rover's drive, together. Each shot is taken at its site and
 * sent from beside the rover. Catches gating that only breaks across systems.
 */
import { describe, expect, it } from 'vitest'
import { holdPoint } from '../config/holds.ts'
import { siteById, sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { doWork } from '../test/work.ts'
import { createCampaign, landAt, meetChecks, refreshMissions, stepCampaign, takePhoto, takeSampleNow, waitSeconds, type Campaign } from './campaign.ts'
import { framedPatch } from './deposits.ts'
import { nearestPatch } from './goal.ts'
import { missionById, missions, shotSubject, subjectSize, type ShutterContext } from './mission.ts'
import { missionTuning } from '../config/campaign.ts'
import { roverPose } from './rover.ts'
import { availableUpgrades, buyCheck, buyUpgrade, powerFor, upgrades } from './upgrades.ts'
import { terrainHeight } from './terrain.ts'

const beside = 4
const padChain = ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad', 'lines-in-the-sand', 'resource-scanner', 'black-sand'] as const
/** The flying lessons: small pay, before the workshop tutorial and the first sample. */
const lessons = padChain.slice(0, 4)

function status(campaign: Campaign, id: string) {
  return campaign.missions.find((mission) => mission.id === id)?.status
}

function fly(campaign: Campaign, id: string): Campaign {
  // Each job in this area opens without a delay once Percy and the tools are here.
  let next = campaign
  expect(status(next, id), `${id} should be on the board`).toBe('available')
  const def = missionById(missions, id)!
  for (const [index, shot] of def.shots.entries()) {
    const rover = roverPose(next.rover)
    const at =
      shot.site === 'rover' ? rover : shot.patch ? nearestPatch(next, shot.patch, rover.x, rover.z)!.deposit : shot.site ? siteById(shot.site)! : { x: 30, z: 30 }
    if (shot.check === 'reach') {
      next = meetChecks(next, true, shot.reachAgl!)
      continue
    }
    if (shot.check === 'charge') {
      next = meetChecks({ ...next, batteryWh: 1000 }, false, 0)
      continue
    }
    if (shot.check === 'install') {
      next = meetChecks(refreshMissions(buyUpgrade(next, shot.installId!)), false, 0)
      continue
    }
    if (shot.work) {
      next = doWork(next, def, index)
      continue
    }
    if (shot.arrive) {
      // No picture: setting down at the destination is the whole shot.
      if (shot.climb !== undefined) next = { ...next, peakAgl: shot.climb }
      const onPad = shot.fromPad === true || shot.site === 'rover'
      next = landAt(next, onPad ? rover.x : at.x + 1, onPad ? rover.z : at.z, onPad)
      continue
    }
    const low = shot.minAgl ?? 0
    const high = shot.maxAgl ?? low + 20
    const onGround = shot.landed || shot.sample != null
    let agl = onGround ? 0 : (low + high) / 2
    // Framed pictures: stand off from the subject (far enough to fit it all in) and aim at
    // it; from above, climb over it instead.
    const percy = { x: rover.x, z: rover.z, y: terrainHeight(rover.x, rover.z, terrainTuning) + 1 }
    const subject = shotSubject(shot, { rover: percy, framedPatch: framedPatch(next, at.x, at.z) })
    // Close up, unless the shot wants the whole thing: then back far enough to fit it in.
    let back = shot.whole ? missionTuning.wholePerSize * subjectSize(shot) + 2 : 3
    // Clear of every rock in the cluster, not just its middle.
    if (shot.standOff !== undefined) back = Math.max(back, shot.standOff + 5)
    // A close-range picture has to stay inside its reach in 3D, height included.
    if (shot.reach !== undefined && !shot.whole) {
      const stand = (shot.standOff ?? 0) + 1
      back = Math.min(Math.max(back, stand), Math.max(stand, shot.reach * 0.55))
      agl = Math.min(agl, Math.max(2, shot.reach * 0.35))
    }
    if (shot.minAgl !== undefined) agl = Math.max(agl, shot.minAgl + 1)
    if (shot.minAltitude !== undefined) agl = Math.max(agl, shot.minAltitude + 5)
    let from = { x: at.x + 1, z: at.z }
    if (subject && shot.overhead) {
      agl = Math.max(agl, back)
      from = { x: subject.x + 0.5, z: subject.z }
    } else if (subject) from = { x: subject.x + back, z: subject.z }
    const eye = { x: from.x, y: (subject?.y ?? 0) + agl, z: from.z }
    const aim = subject ?? { x: at.x, y: 0, z: at.z }
    const length = Math.hypot(aim.x - eye.x, aim.y - eye.y, aim.z - eye.z)
    const ctx: ShutterContext = {
      x: from.x,
      z: from.z,
      yaw: 0,
      agl,
      airborne: !onGround,
      grounded: onGround,
      crashed: false,
      rover: percy,
      view: { ...eye, dx: (aim.x - eye.x) / length, dy: (aim.y - eye.y) / length, dz: (aim.z - eye.z) / length },
      roverDriving: shot.roverDriving && next.rover.stop === 0,
    }
    if (shot.sample) {
      // Landed at the site: the scoop or drill takes a sample, carried to Percy's arm.
      const carried = next.carried.length
      next = takeSampleNow(next, ctx)
      expect(next.carried.length, `${id} / ${shot.label}: ${next.notice}`).toBe(carried + 1)
      continue
    }
    const before = next.files.length
    next = takePhoto(next, ctx)
    expect(next.files.length, `${id} / ${shot.label}: ${next.notice}`).toBe(before + 1)
  }
  // Fly home and land on Percy's pad: the arm takes the sample; files send while she waits.
  if (next.carried.length > 0) {
    next = stepCampaign(next, {
      dt: 0.05, drawWatts: 0, rotorSpeed: 0, grounded: true, onPad: true, roverDistance: beside,
    })
    expect(next.carried).toEqual([])
  }
  for (let hour = 0; hour < 12 && status(next, id) !== 'complete'; hour += 1) {
    next = waitSeconds(next, 3600, beside)
  }
  expect(status(next, id)).toBe('complete')
  return next
}

function waitForStop(campaign: Campaign, stop: number): Campaign {
  let next = campaign
  for (let hour = 0; hour < 72 && next.rover.stop < stop; hour += 1) {
    next = waitSeconds(next, 3600, beside)
  }
  expect(next.rover.stop).toBe(stop)
  return next
}

function affordable(campaign: Campaign) {
  return availableUpgrades(campaign).filter((upgrade) => buyCheck(campaign, upgrade.id) === 'ok')
}

describe('first area playthrough', () => {
  it('keeps early Insight small and the first hill landable', () => {
    for (const id of lessons) {
      const def = missionById(missions, id)
      expect(def, id).toBeDefined()
      expect(def!.insight, id).toBeGreaterThanOrEqual(2)
      expect(def!.insight, id).toBeLessThanOrEqual(10)
    }
    expect(missions.slice(0, padChain.length).map((def) => def.id)).toEqual(padChain)
    expect(missionById(missions, 'first-hop')?.requires).toEqual(['check-on-percy'])
    expect(missionById(missions, 'land-on-the-hill')?.requires).toEqual(['first-hop'])
    expect(missionById(missions, 'percys-pad')?.requires).toEqual(['land-on-the-hill'])
    expect(missionById(missions, 'lines-in-the-sand')?.requires).toEqual(['percys-pad'])
    expect(missionById(missions, 'resource-scanner')?.requires).toEqual(['lines-in-the-sand'])
    expect(missionById(missions, 'black-sand')?.requires).toEqual(['resource-scanner'])
    expect(missionById(missions, 'resource-scanner')?.insight).toBe(0)
    const hill = sites['first-hop']
    expect(terrainHeight(hill.x, hill.z, terrainTuning)).toBeGreaterThan(5)
  })

  it('counts Land on Percy’s pad only on the deck pad', () => {
    let game = createCampaign()
    for (const id of ['check-on-percy', 'first-hop', 'land-on-the-hill']) game = fly(game, id)
    expect(status(game, 'percys-pad')).toBe('available')
    const rover = roverPose(game.rover)
    const besidePercy = landAt(game, rover.x + 1, rover.z, false)
    expect(status(besidePercy, 'percys-pad')).toBe('available')
    const onPad = landAt(game, rover.x, rover.z, true)
    expect(status(onPad, 'percys-pad')).toBe('active')
    const capacity = powerFor(game).capacityWh
    const landWith = (fraction: number) => stepCampaign({ ...game, batteryWh: capacity * fraction }, {
      dt: 0.01, drawWatts: 0, grounded: true, onPad: true, rotorSpeed: 0, roverDistance: 0, craft: { x: rover.x, z: rover.z, agl: 0 },
    })
    const low = landWith(0.79)
    expect(status(low, 'percys-pad')).toBe('active')
    expect(status(meetChecks({ ...low, batteryWh: capacity * 0.8 }, false, 0), 'percys-pad')).toBe('complete')
    for (const level of [0.8, 0.85, 1]) expect(status(landWith(level), 'percys-pad')).toBe('complete')
  })

  it('runs from the pad to the rover leaving for the hills', () => {
    let game = createCampaign()
    for (const id of padChain.slice(0, 6)) game = fly(game, id)
    // The workshop tutorial fitted the scanner; the basalt sand needs the scoop.
    expect(game.owned).toEqual(['scanner-1'])
    expect(status(game, 'black-sand')).toBe('locked')
    const scoop = upgrades.find((upgrade) => upgrade.id === 'scoop-1')!
    expect(game.insight).toBeGreaterThanOrEqual(scoop.cost)
    expect(affordable(game).map((upgrade) => upgrade.id)).toContain('scoop-1')
    game = refreshMissions(buyUpgrade(game, 'scoop-1'))
    game = fly(game, 'black-sand')

    game = waitForStop(game, 1)
    // Scout Percy's path opens as Percy sets off for where the route splits, and holds it there.
    expect(status(game, 'scout-percys-path')).toBe('available')
    for (let hour = 0; hour < 48 && !game.finds.includes('route-split'); hour += 1) game = waitSeconds(game, 3600, beside)
    const split = holdPoint(1, 'butte-east')
    const parked = roverPose(game.rover)
    expect(Math.hypot(parked.x - split.x, parked.z - split.z)).toBeLessThan(1)
    const later = roverPose(waitSeconds(game, 3 * 3600, beside).rover)
    expect(Math.hypot(later.x - split.x, later.z - split.z)).toBeLessThan(1)
    for (const id of ['scout-percys-path', 'black-beads', 'the-black-boulder']) {
      game = fly(game, id)
    }
    // Percy finds the rounded pebbles further along, and asks for a close look.
    for (let hour = 0; hour < 72 && status(game, 'rounded-pebbles') === 'locked'; hour += 1) game = waitSeconds(game, 3600, beside)
    game = fly(game, 'rounded-pebbles')

    game = waitForStop(game, 2)
    const firstArea = missions.filter((def) => def.stop <= 1)
    for (const def of firstArea) expect(game.missions.find((m) => m.id === def.id)?.status, def.id).toBe('complete')
    // At least the base Insight earned, minus what was spent, read from the content.
    const earned = firstArea.reduce((sum, def) => sum + def.insight, 0)
    const spent = upgrades.filter((def) => game.owned.includes(def.id)).reduce((sum, def) => sum + def.cost, 0)
    expect(game.insight).toBeGreaterThanOrEqual(earned - spent)
  })
})
