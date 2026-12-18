/**
 * Plays the whole first area through the pure rules: missions, Insight,
 * upgrades and the rover's drive, together. Each shot is taken at its site and
 * sent from beside the rover. Catches gating that only breaks across systems.
 */
import { describe, expect, it } from 'vitest'
import { storeTuning } from '../config/deposits.ts'
import { siteById } from '../config/sites.ts'
import { createCampaign, handOverNow, landAt, takePhoto, takeSampleNow, waitSeconds, type Campaign } from './campaign.ts'
import { missionById, missions, shotSubject, subjectSize, type ShutterContext } from './mission.ts'
import { missionTuning } from '../config/campaign.ts'
import { roverPose } from './rover.ts'
import { buyUpgrade, upgrades } from './upgrades.ts'
import { collectDeposit } from '../test/campaigns.ts'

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
      if (shot.climb !== undefined) next = { ...next, peakAgl: shot.climb }
      next = landAt(next, at.x + 1, at.z)
      continue
    }
    const low = shot.minAgl ?? 0
    const high = shot.maxAgl ?? low + 20
    const onGround = shot.landed || shot.sample != null
    let agl = onGround ? 0 : (low + high) / 2
    // Framed pictures: stand off from the subject (far enough to fit it all in) and aim at
    // it; from above, climb over it instead.
    const percy = { x: rover.x, z: rover.z, y: 1 }
    const subject = shotSubject(shot, { rover: percy })
    // Close up, unless the shot wants the whole thing: then back far enough to fit it in.
    let back = shot.whole ? missionTuning.wholePerSize * subjectSize(shot) + 2 : 3
    // Clear of every rock in the cluster, not just its middle.
    if (shot.standOff !== undefined) back = Math.max(back, shot.standOff + 5)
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
  // Fly home and land on Percy's pad: F opens the sample box; files send while she waits.
  next = handOverNow(next, true, true)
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

    for (const id of ['test-flight', 'five-metre-hop', 'first-hop', 'ventifacts', 'dust-devil-tracks']) {
      game = fly(game, id)
    }
    expect(game.missions.find((m) => m.id === 'float-rock')?.status).toBe('locked')

    // The pad offers only the scoop, and the pad's missions pay for it.
    game = buyUpgrade(game, 'scoop-1')
    expect(game.owned).toEqual(['scoop-1'])

    game = waitForStop(game, 1)
    // Battery I uses basalt sand: without it, Percy refuses.
    expect(buyUpgrade(game, 'battery-1').owned).toEqual(['scoop-1'])
    game = collectDeposit(game, 'flats-drift', beside)
    expect(game.store['basalt-sand']).toBe(1)
    game = buyUpgrade(game, 'battery-1')
    expect(game.owned).toEqual(['scoop-1', 'battery-1'])
    // The install used the sand up.
    expect(game.store['basalt-sand'] ?? 0).toBe(0)
    for (const id of ['spherule-patch', 'float-rock', 'pedestal-crater', 'secondary-chain']) {
      game = fly(game, id)
    }

    game = waitForStop(game, 2)
    // Percy on the move is shot while Percy drives, which this run sleeps through.
    const firstArea = missions.filter((def) => def.stop <= 1 && def.id !== 'percy-on-the-move')
    for (const def of firstArea) expect(game.missions.find((m) => m.id === def.id)?.status, def.id).toBe('complete')
    // At least the base Insight earned, minus what was spent, read from the content.
    const earned = firstArea.reduce((sum, def) => sum + def.insight, 0) + storeTuning.depositInsight
    const spent = upgrades.filter((def) => game.owned.includes(def.id)).reduce((sum, def) => sum + def.cost, 0)
    expect(game.insight).toBeGreaterThanOrEqual(earned - spent)
  })
})
