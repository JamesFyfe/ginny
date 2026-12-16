/**
 * Plays the whole first area through the pure rules: missions, Insight,
 * upgrades and the rover's drive, together. Each shot is taken at its site and
 * sent from beside the rover. Catches gating that only breaks across systems.
 */
import { describe, expect, it } from 'vitest'
import { siteById } from '../config/sites.ts'
import { createCampaign, landAt, takePhoto, waitSeconds, type Campaign } from './campaign.ts'
import { missionById, missions, type ShutterContext } from './mission.ts'
import { roverPose } from './rover.ts'
import { buyUpgrade, upgrades } from './upgrades.ts'

const beside = 4

function status(campaign: Campaign, id: string) {
  return campaign.missions.find((mission) => mission.id === id)?.status
}

function fly(campaign: Campaign, id: string): Campaign {
  // Missions come from Earth on relay passes: sleep until this one is on the board.
  let next = campaign
  for (let hour = 0; hour < 72 && status(next, id) === 'locked'; hour += 1) {
    next = waitSeconds(next, 3600, beside)
  }
  expect(status(next, id), `${id} should be on the board`).toBe('available')
  const def = missionById(missions, id)!
  for (const shot of def.shots) {
    const rover = roverPose(next.rover)
    const at = shot.site === 'rover' ? rover : shot.site ? siteById(shot.site)! : { x: 0, z: 0 }
    if (shot.arrive) {
      // No picture: setting down inside the circle is the whole shot.
      next = landAt(next, at.x + 1, at.z)
      continue
    }
    const low = shot.minAgl ?? 0
    const high = shot.maxAgl ?? low + 20
    const agl = shot.landed ? 0 : (low + high) / 2
    const ctx: ShutterContext = {
      x: at.x + 1,
      z: at.z,
      yaw: 0,
      agl,
      airborne: !shot.landed,
      grounded: Boolean(shot.landed),
      crashed: false,
      rover: { x: rover.x, z: rover.z, y: 1 },
      // Camera straight down from over the spot: frames the rover on rover shots.
      view: { x: at.x + 1, y: agl + 1, z: at.z, dx: -1 / Math.hypot(1, agl), dy: -agl / Math.hypot(1, agl), dz: 0 },
    }
    if (shot.sample) {
      // Landed at the site: the scoop or drill takes a sample, carried to Percy's arm.
      const carried = next.carried.length
      next = takePhoto(next, ctx)
      expect(next.carried.length, `${id} / ${shot.label}: ${next.notice}`).toBe(carried + 1)
      continue
    }
    const before = next.files.length
    next = takePhoto(next, ctx)
    expect(next.files.length, `${id} / ${shot.label}: ${next.notice}`).toBe(before + 1)
  }
  // Fly home and wait beside Percy: files send, samples are handed over and analysed.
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

describe('first area playthrough', () => {
  it('runs from the pad to the rover leaving for the Knolls', () => {
    let game = createCampaign()

    for (const id of ['test-flight', 'first-hop', 'rover-portrait', 'ventifacts', 'dust-devil-tracks']) {
      game = fly(game, id)
    }
    expect(game.missions.find((m) => m.id === 'float-rock')?.status).toBe('locked')

    game = buyUpgrade(game, 'battery-1')
    game = buyUpgrade(game, 'antenna-1')
    expect(game.owned).toEqual(['battery-1', 'antenna-1'])

    game = waitForStop(game, 1)
    for (const id of ['spherule-patch', 'pedestal-crater', 'float-rock', 'secondary-chain']) {
      game = fly(game, id)
    }

    game = buyUpgrade(game, 'solar-1')
    expect(game.owned).toContain('solar-1')

    game = waitForStop(game, 2)
    // Percy at work is shot during a science stop on a drive, which this run sleeps through.
    const firstArea = missions.filter((def) => def.stop <= 1 && def.id !== 'percy-at-work')
    for (const def of firstArea) expect(game.missions.find((m) => m.id === def.id)?.status, def.id).toBe('complete')
    // At least the base Insight earned, minus what was spent, read from the content.
    const earned = firstArea.reduce((sum, def) => sum + def.insight, 0)
    const spent = upgrades.filter((def) => game.owned.includes(def.id)).reduce((sum, def) => sum + def.cost, 0)
    expect(game.insight).toBeGreaterThanOrEqual(earned - spent)
  })
})
