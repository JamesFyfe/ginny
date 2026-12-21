/**
 * Plays the whole first area through the pure rules: missions, Insight,
 * upgrades and the rover's drive, together. Each shot is taken at its site and
 * sent from beside the rover. Catches gating that only breaks across systems.
 */
import { describe, expect, it } from 'vitest'
import { siteById, sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createCampaign, landAt, refreshMissions, stepCampaign, takePhoto, takeSampleNow, waitSeconds, type Campaign } from './campaign.ts'
import { missionById, missions, shotSubject, subjectSize, type ShutterContext } from './mission.ts'
import { missionTuning } from '../config/campaign.ts'
import { roverPose } from './rover.ts'
import { availableUpgrades, buyCheck, buyUpgrade, upgrades } from './upgrades.ts'
import { terrainHeight } from './terrain.ts'

const beside = 4
const padChain = ['test-flight', 'five-metre-hop', 'first-hop', 'land-on-pad', 'ventifacts', 'dust-devil-tracks', 'percy-on-the-move'] as const

function status(campaign: Campaign, id: string) {
  return campaign.missions.find((mission) => mission.id === id)?.status
}

function fly(campaign: Campaign, id: string): Campaign {
  // Each job in this area opens without a delay once Percy and the tools are here.
  let next = campaign
  expect(status(next, id), `${id} should be on the board`).toBe('available')
  const def = missionById(missions, id)!
  for (const shot of def.shots) {
    const rover = roverPose(next.rover)
    const at = shot.site === 'rover' ? rover : shot.site ? siteById(shot.site)! : { x: 0, z: 0 }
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
    const subject = shotSubject(shot, { rover: percy })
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
  it('keeps early Insight small and the west ridge landable', () => {
    for (const id of padChain) {
      const def = missionById(missions, id)
      expect(def, id).toBeDefined()
      expect(def!.insight, id).toBeGreaterThanOrEqual(2)
      expect(def!.insight, id).toBeLessThanOrEqual(10)
    }
    expect(missions.slice(0, padChain.length).map((def) => def.id)).toEqual(padChain)
    expect(missionById(missions, 'five-metre-hop')?.requires).toEqual(['test-flight'])
    expect(missionById(missions, 'first-hop')?.requires).toEqual(['five-metre-hop'])
    expect(missionById(missions, 'land-on-pad')?.requires).toEqual(['first-hop'])
    expect(missionById(missions, 'ventifacts')?.requires).toEqual(['land-on-pad'])
    expect(missionById(missions, 'dust-devil-tracks')?.requires).toEqual(['ventifacts'])
    expect(missionById(missions, 'percy-on-the-move')?.requires).toEqual(['dust-devil-tracks'])
    const hill = sites['first-hop']
    expect(terrainHeight(hill.x, hill.z, terrainTuning)).toBeGreaterThan(5)
  })

  it('counts Land on Percy’s pad only on the deck pad', () => {
    let game = createCampaign()
    for (const id of ['test-flight', 'five-metre-hop', 'first-hop']) game = fly(game, id)
    expect(status(game, 'land-on-pad')).toBe('available')
    const rover = roverPose(game.rover)
    const besidePercy = landAt(game, rover.x + 1, rover.z, false)
    expect(status(besidePercy, 'land-on-pad')).toBe('available')
    const onPad = landAt(game, rover.x, rover.z, true)
    expect(status(onPad, 'land-on-pad')).toBe('complete')
  })

  it('can still photograph Percy at Silt Flats after missing the entire drive', () => {
    let game = createCampaign()
    for (const id of padChain.slice(0, -1)) game = fly(game, id)
    game = waitForStop(game, 1)
    expect(status(game, 'percy-on-the-move')).toBe('available')
    expect(status(game, 'spherule-patch')).toBe('locked')
    game = fly(game, 'percy-on-the-move')
    expect(affordable(game).map((part) => part.id)).toEqual(['scoop-1'])
    game = refreshMissions(buyUpgrade(game, 'scoop-1'))
    expect(status(game, 'spherule-patch')).toBe('available')
  })

  it('runs from the pad to the rover leaving for the Knolls', () => {
    let game = createCampaign()

    for (const id of padChain) {
      game = fly(game, id)
    }
    expect(game.missions.find((m) => m.id === 'float-rock')?.status).toBe('locked')

    const scoop = upgrades.find((upgrade) => upgrade.id === 'scoop-1')!
    expect(game.insight).toBeGreaterThanOrEqual(scoop.cost)
    expect(buyCheck(game, 'scoop-1')).toBe('ok')

    game = waitForStop(game, 1)
    // At Silt Flats the scoop is the only affordable buy; Spherule patch needs it.
    expect(affordable(game).map((upgrade) => upgrade.id)).toEqual(['scoop-1'])

    game = refreshMissions(buyUpgrade(game, 'scoop-1'))
    expect(game.owned).toEqual(['scoop-1'])
    expect(affordable(game)).toEqual([])
    expect(status(game, 'spherule-patch')).toBe('available')

    game = fly(game, 'spherule-patch')
    game = fly(game, 'basalt-sand')
    for (const id of ['float-rock', 'pedestal-crater', 'secondary-chain']) {
      game = fly(game, id)
    }

    game = waitForStop(game, 2)
    const firstArea = missions.filter((def) => def.stop <= 1)
    for (const def of firstArea) expect(game.missions.find((m) => m.id === def.id)?.status, def.id).toBe('complete')
    // At least the base Insight earned, minus what was spent, read from the content.
    const earned = firstArea.reduce((sum, def) => sum + def.insight, 0)
    const spent = upgrades.filter((def) => game.owned.includes(def.id)).reduce((sum, def) => sum + def.cost, 0)
    expect(game.insight).toBeGreaterThanOrEqual(earned - spent)
  })
})
