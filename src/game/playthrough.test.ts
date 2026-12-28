/**
 * The whole path, from a new campaign to the ending, through the pure rules.
 * Ginny flies every remaining mission and buys only the tool upgrades, in
 * order, as soon as they can be bought, sampling resource deposits for the
 * materials they use. Every shot is taken at its site, every sample handed over
 * and analysed, every file sent from beside Percy, and Percy drives on its own
 * schedule. Fails on anything that blocks progress: a mission
 * that can't open, a departure that never fires, an upgrade or material out of
 * reach, a site off the map or not landable.
 */
import { describe, expect, it } from 'vitest'
import { departures } from '../config/departures.ts'
import { mapLayout, plan, routeStops } from '../config/map.ts'
import { depositsOf } from '../config/deposits.ts'
import { siteById } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { toneTuning } from '../config/tone.ts'
import { stormGameSeconds, stormTuning } from '../config/storm.ts'
import {
  callStorm,
  createCampaign,
  stepCampaign,
  isEnded,
  landAt,
  meetChecks,
  refreshMissions,
  takePhoto,
  takeSampleNow,
  toggleLight,
  waitSeconds,
  type Campaign,
} from './campaign.ts'
import { missionTuning } from '../config/campaign.ts'
import { earthFrame, lockReasons, missionById, missions, openShots, shotSubject, sideDirection, subjectSize, type MissionDef, type ShotDef, type ShutterContext } from './mission.ts'
import { craterPartAt, type CraterPart } from './map.ts'
import { dustDevilAt, dustDevilSubject } from './dustDevil.ts'
import { earthWakeSeconds } from './earthMission.ts'
import { currentHold, roverPose } from './rover.ts'
import { terrainHeight } from './terrain.ts'
import { clockAt, sunAt } from './time.ts'
import { depositRemaining, framedPatch } from './deposits.ts'
import { nearestPatch } from './goal.ts'
import { discardMaterial } from './lab.ts'
import { buyCheck, buyUpgrade, hasLandingLight, missingMaterials, powerFor, toolsFor, upgradeById } from './upgrades.ts'
import { collectDeposit } from '../test/campaigns.ts'
import { doWork, earthFrom } from '../test/work.ts'

/** docs/upgrades.md, "Required purchases on the main path", in order. */
const requiredUpgrades = ['scoop-1', 'sampler-1', 'spectrometer', 'winch-1', 'light-1', 'radar-1']

/** Metres from Percy while waiting: inside the arm's reach and the radio link. */
const beside = 4

/** Every remaining mission is on the path, urgent events included. */
const path = missions

function state(campaign: Campaign, id: string) {
  return campaign.missions.find((mission) => mission.id === id)!
}

function where(shot: ShotDef, campaign: Campaign): { x: number; z: number } {
  if (shot.site === 'rover') return roverPose(campaign.rover)
  if (shot.site) return siteById(shot.site)!
  const percy = roverPose(campaign.rover)
  // Any patch will do: the nearest to Percy with samples left.
  return shot.patch ? nearestPatch(campaign, shot.patch, percy.x, percy.z)!.deposit : percy
}

/** The middle of a part of the big crater's edge, due east of its centre. */
function craterPoint(part: CraterPart): { x: number; z: number } {
  const { at, radius } = mapLayout.quarry
  const centre = plan(at)
  const on: { x: number; z: number }[] = []
  for (let r = radius * 1.3; r > 0; r -= 1) {
    const point = { x: centre.x + r, z: centre.z }
    if (craterPartAt(point.x, point.z, mapLayout) === part) on.push(point)
  }
  return on[Math.floor(on.length / 2)]
}

/** Steepest slope, degrees, between the site and a ring 4 m out. */
function slopeAt(x: number, z: number): number {
  const centre = terrainHeight(x, z, terrainTuning)
  let worst = 0
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    const h = terrainHeight(x + 4 * Math.cos(a), z + 4 * Math.sin(a), terrainTuning)
    worst = Math.max(worst, (Math.atan2(Math.abs(h - centre), 4) * 180) / Math.PI)
  }
  return worst
}

function untilNight(campaign: Campaign): Campaign {
  let next = campaign
  for (let i = 0; i < 48 && sunAt(next.absSeconds, timeTuning).elevation > -0.02; i += 1) next = waitSeconds(next, 1800, beside)
  return next
}

/** Test deliberately late arrivals as well as opening a rescue during a chain job. */
function waitForPercy(campaign: Campaign, def: MissionDef, shot: ShotDef): Campaign {
  if (def.percyHold || def.urgent || shot.frame !== 'rover') return campaign
  const hold = currentHold(campaign.missions)
  expect(hold.missionId).toBe(def.id)
  const next = waitSeconds(campaign, 3 * timeTuning.solSeconds, beside)
  if (shot.arrivalStop != null) {
    expect(next.rover.stop).toBe(shot.arrivalStop)
  } else {
    expect(next.rover.distance, def.id).toBeCloseTo(hold.waitAt!)
    const site = siteById(shot.site!)!
    const rover = roverPose(next.rover)
    expect(Math.hypot(rover.x - site.x, rover.z - site.z), def.id).toBeLessThanOrEqual(shot.radius!)
  }
  // Short of the loose rock until the camera runs: it gets stuck further up, after the clip.
  expect(next.rover.stuck, def.id).toBeUndefined()
  return next
}

function park(campaign: Campaign): Campaign {
  return stepCampaign(campaign, {
    dt: 0.1, drawWatts: 0, roverDistance: beside, grounded: true, onPad: true, rotorSpeed: 0,
  })
}

/** Sits at a listening stop with the rotors stopped for as long as it takes. */
function listen(campaign: Campaign, at: { x: number; z: number }): Campaign {
  let next = campaign
  for (let t = 0; t <= toneTuning.listenSeconds; t += 0.5) {
    next = stepCampaign(next, {
      dt: 0.5, drawWatts: 0, roverDistance: 100, grounded: true, onPad: false, rotorSpeed: 0, craft: { x: at.x, z: at.z, agl: 0 },
    })
  }
  return next
}

/** Takes every open shot of `def` in turn, then waits beside Percy until it completes. */
function fly(campaign: Campaign, def: MissionDef): Campaign {
  let next = campaign
  for (let guard = 0; guard < def.shots.length + 2; guard += 1) {
    const open = openShots(def, state(next, def.id))
    if (open.length === 0) break
    const index = open[0]
    const shot = def.shots[index]
    next = waitForPercy(next, def, shot)
    const at = where(shot, next)
    const label = `${def.id} / ${shot.label}`
    if ((shot.landed || shot.arrive || shot.sample) && !shot.check) {
      expect(slopeAt(at.x, at.z), `${label}: the site is not landable`).toBeLessThan(12)
    }
    if (shot.night) next = untilNight(next)
    if (shot.light && !next.lightOn) {
      expect(hasLandingLight(next.owned), `${label}: needs the landing light`).toBe(true)
      next = toggleLight(next)
    }
    if (shot.frame === earthFrame) {
      next = waitSeconds(next, (earthWakeSeconds(next) ?? 0) + 60, beside)
      next = takePhoto(next, earthFrom(next))
    } else if (shot.work) next = doWork(next, def, index)
    else if (shot.check === 'reach') next = meetChecks(next, true, shot.reachAgl!)
    else if (shot.check === 'charge') next = meetChecks({ ...next, batteryWh: powerFor(next).capacityWh }, false, 0)
    else if (shot.check === 'install') next = meetChecks(refreshMissions(buyUpgrade(next, shot.installId!)), false, 0)
    else if (shot.arrive) {
      if (shot.climb !== undefined) next = { ...next, peakAgl: shot.climb }
      const rover = roverPose(next.rover)
      const onPad = shot.fromPad === true || shot.site === 'rover'
      next = landAt(next, onPad ? rover.x : at.x + 0.5, onPad ? rover.z : at.z, onPad)
      if (shot.listen) next = listen(next, at)
    } else {
      const low = shot.minAgl ?? 0
      const high = shot.maxAgl ?? low + 20
      // Samples are taken landed here (the drill also reaches from a low hover).
      const onGround = shot.landed || shot.sample != null
      let agl = onGround ? 0 : (low + high) / 2
      const rover = roverPose(next.rover)
      const roverY = terrainHeight(rover.x, rover.z, terrainTuning) + 1
      const percy = { x: rover.x, z: rover.z, y: roverY }
      const devil = dustDevilSubject(dustDevilAt(next.missions, next.absSeconds))
      // Framed pictures: stand off far enough to fit the subject in and aim at it; from
      // above, climb over it. Anything else is taken over the spot.
      const subject = shotSubject(shot, { rover: percy, dustDevil: devil, framedPatch: framedPatch(next, at.x, at.z) })
      // Close up, unless the shot wants the whole thing: then back far enough to fit it in.
      let back = shot.whole ? missionTuning.wholePerSize * subjectSize(shot) + 2 : 3
      if (shot.standOff !== undefined) back = Math.max(back, shot.standOff + 5)
      if (shot.reach !== undefined && !shot.whole) {
        const stand = (shot.standOff ?? 0) + 1
        back = Math.min(Math.max(back, stand), Math.max(stand, shot.reach * 0.55))
        agl = Math.min(agl, Math.max(2, shot.reach * 0.35))
      }
      if (shot.minAgl !== undefined) agl = Math.max(agl, shot.minAgl + 1)
      if (shot.minAltitude !== undefined) agl = Math.max(agl, shot.minAltitude + 5)
      let from = { x: at.x + 0.5, z: at.z }
      if (subject && shot.overhead) {
        agl = Math.max(agl, back)
        from = { x: subject.x + 0.5, z: subject.z }
      } else if (subject && shot.side) {
        // From the side of Percy the shot asks for (a rescue's set views).
        const side = sideDirection(rover.yaw, shot.side)
        from = { x: subject.x + side.x * back, z: subject.z + side.z * back }
      } else if (subject) from = { x: subject.x + back, z: subject.z }
      // The crater's edge, straight below Percy's side of the rim: over the part, looking down at it.
      if (shot.part) {
        from = craterPoint(shot.part)
        agl = 6
      }
      const eye = { x: from.x, y: terrainHeight(from.x, from.z, terrainTuning) + agl + 0.3, z: from.z }
      const aim = shot.part ? { ...eye, y: eye.y - 1 } : (subject ?? percy)
      const dx = aim.x - eye.x
      const dy = aim.y - eye.y
      const dz = aim.z - eye.z
      const length = Math.hypot(dx, dy, dz) || 1
      const ctx: ShutterContext = {
        x: eye.x,
        z: eye.z,
        yaw: 0,
        agl,
        airborne: !onGround,
        grounded: onGround,
        crashed: false,
        rover: percy,
        view: { ...eye, dx: dx / length, dy: dy / length, dz: dz / length },
        dustDevil: devil,
      }
      // F for samples, P for pictures and readings.
      next = shot.sample ? takeSampleNow(next, ctx) : takePhoto(next, ctx)
    }
    expect(state(next, def.id).taken, `${label}: ${next.hint || next.notice}`).toContain(index)
  }
  if (next.lightOn) next = toggleLight(next)
  // Home to Percy: parked on the pad, the arm takes the sample; files send, analyses come back.
  if (next.carried.length) next = park(next)
  // A full store refuses the sample: throw out what the main path no longer needs, and try again.
  for (let guard = 0; guard < 8 && next.carried.length > 0; guard += 1) {
    next = park(makeRoom(next))
  }
  expect(next.carried, `${def.id}: sample not handed over: ${next.hint}`).toEqual([])
  for (let hour = 0; hour < 24 && state(next, def.id).status !== 'complete'; hour += 1) {
    next = waitSeconds(next, 3600, beside)
  }
  expect(state(next, def.id).status, `${def.id} should complete: ${next.notice}`).toBe('complete')
  return next
}

/** Buys the next required upgrades, strictly in order, as far as they can be bought. */
function shop(campaign: Campaign, bought: string[]): Campaign {
  let next = campaign
  for (const id of requiredUpgrades) {
    if (next.owned.includes(id)) continue
    if (buyCheck(next, id) !== 'ok') break
    next = buyUpgrade(next, id)
    bought.push(id)
  }
  return next
}

/** Units the required upgrades not yet bought still use, by material. */
function stillNeeded(campaign: Campaign): Record<string, number> {
  const wanted: Record<string, number> = {}
  for (const id of requiredUpgrades) {
    if (campaign.owned.includes(id)) continue
    for (const [material, count] of Object.entries(upgradeById(id)!.materials ?? {})) wanted[material] = (wanted[material] ?? 0) + count
  }
  return wanted
}

/** Resources window: discard one unit the main path does not need, most plentiful first. */
function makeRoom(campaign: Campaign): Campaign {
  const wanted = stillNeeded(campaign)
  const spare = Object.entries(campaign.store)
    .map(([material, count]) => [material, count - (wanted[material] ?? 0)] as const)
    .filter(([, extra]) => extra > 0)
    .sort((a, b) => b[1] - a[1])
  return spare.length > 0 ? discardMaterial(campaign, spare[0][0]) : campaign
}

/**
 * The next required upgrade is on offer and paid for but short of a material: fly to the
 * nearest deposit of it Ginny can sample, take one, and hand it to Percy.
 */
function gather(campaign: Campaign, id: string): Campaign {
  const missing = Object.keys(missingMaterials(campaign, upgradeById(id)!))
  const tools = toolsFor(campaign.owned)
  const percy = roverPose(campaign.rover)
  for (const material of missing) {
    const options = depositsOf(material)
      .filter((deposit) => tools.includes(deposit.tool) && depositRemaining(campaign, deposit))
      .sort((a, b) => Math.hypot(a.x - percy.x, a.z - percy.z) - Math.hypot(b.x - percy.x, b.z - percy.z))
    const deposit = options[0]
    if (!deposit) continue
    expect(slopeAt(deposit.x, deposit.z), `${deposit.id}: the deposit is not landable`).toBeLessThan(12)
    gathered.push(deposit.id)
    let next = collectDeposit(campaign, deposit.id)
    for (let guard = 0; guard < 6 && next.carried.length > 0; guard += 1) next = collectDeposit(makeRoom(next), deposit.id)
    return next
  }
  return campaign
}

/** Deposits the run sampled, in order. */
const gathered: string[] = []

/** Anything that counts as the game moving on. */
function progress(campaign: Campaign): string {
  const statuses = campaign.missions.map((mission) => mission.status[0]).join('')
  return `${campaign.rover.stop}:${campaign.rover.distance.toFixed(1)}:${statuses}:${campaign.analysed.length}:${JSON.stringify(campaign.store)}:${campaign.analyses.length}:${campaign.finds.length}`
}

function stuck(campaign: Campaign): string {
  const lines = path
    .filter((def) => state(campaign, def.id).status === 'locked')
    .map((def) => `${def.id}: ${JSON.stringify(lockReasons(def, campaign.missions, campaign.rover.stop, campaign.owned, campaign.finds))}`)
  const unbought = requiredUpgrades
    .filter((id) => !campaign.owned.includes(id))
    .map((id) => `${id}: ${buyCheck(campaign, id)}`)
  const hold = currentHold(campaign.missions)
  const open = path
    .filter((def) => !['locked', 'complete', 'expired'].includes(state(campaign, def.id).status))
    .map((def) => `${def.id}:${state(campaign, def.id).status}`)
  return `Percy at stop ${campaign.rover.stop} dist ${campaign.rover.distance.toFixed(1)}, hold ${hold.missionId} @${hold.stop}, open [${open}], ${campaign.insight} Insight, finds [${campaign.finds}], store ${JSON.stringify(campaign.store)}\n${lines.join('\n')}\nupgrades: ${unbought.join(', ')}`
}

describe('The path', () => {
  it('plays from a new campaign to the ending', () => {
    let game = createCampaign()
    const bought: string[] = []
    const flown: string[] = []
    let idleHours = 0
    let sleptHours = 0
    let stormed = false
    let crossingHours = 0
    for (let step = 0; step < 4000 && !isEnded(game); step += 1) {
      // Storms only come up in waking play: call the first, and wait it out. It dusts Percy's cameras.
      if (!stormed && game.rover.stop >= stormTuning.minStop) {
        stormed = true
        game = waitSeconds(callStorm(game), stormGameSeconds + 60, beside)
        expect(game.rover.stuck).toBe('dusty-cameras')
      }
      game = shop(game, bought)
      const wanted = requiredUpgrades.find((id) => !game.owned.includes(id))
      if (wanted && buyCheck(game, wanted) === 'material') {
        const before = progress(game)
        game = gather(game, wanted)
        if (progress(game) !== before) continue
      }
      // The next crossing can be some sols off: this run waits for it at the hot springs, between missions.
      if (game.rover.stop >= 8 && state(game, 'phobos-sun').status === 'locked') {
        expect((crossingHours += 1), 'Phobos never crossed the sun').toBeLessThan(24 * 8)
        game = waitSeconds(game, 3600, beside)
        continue
      }
      const open = path.filter((item) => ['available', 'active'].includes(state(game, item.id).status))
      expect(open.filter((def) => !def.urgent).length).toBeLessThanOrEqual(1)
      const started = open.find((item) => !item.urgent && state(game, item.id).status === 'active')
      const urgent = open.find((item) => item.urgent)
      const def = started ?? urgent ?? open.find((item) => !item.urgent) ?? open[0]
      if (def) {
        game = fly(game, def)
        flown.push(def.id)
        idleHours = 0
        continue
      }
      const before = progress(game)
      game = waitSeconds(game, 3600, beside)
      sleptHours += 1
      idleHours = progress(game) === before ? idleHours + 1 : 0
      expect(idleHours, `Nothing to do for 10 sols:\n${stuck(game)}`).toBeLessThan(24 * 10)
    }
    expect(isEnded(game), `Did not reach the ending:\n${stuck(game)}`).toBe(true)
    expect(bought).toEqual(requiredUpgrades)
    expect(game.rover.stop).toBe(routeStops.length)
    // Every remaining mission done. A fleeting event may expire if the run missed it.
    for (const def of path) {
      if (def.urgent === 'fleeting' && !['phobos-sun', 'earth-photo'].includes(def.id)) expect(['complete', 'expired'], def.id).toContain(state(game, def.id).status)
      else expect(state(game, def.id).status, def.id).toBe('complete')
    }
    const sols = clockAt(game.absSeconds, timeTuning).sol - clockAt(createCampaign().absSeconds, timeTuning).sol
    console.info(`Path: ${flown.length} missions, ${sols} sols, ~${sleptHours} game hours waited; deposits sampled: ${gathered.join(', ')}.`)
  }, 120_000)

  it('stops every departure list at its own stop with chain missions', () => {
    departures.forEach((list, stop) => {
      for (const id of list ?? []) {
        const def = missionById(missions, id)
        expect(def, `${id} at stop ${stop}`).toBeDefined()
        expect(def!.urgent, id).toBeUndefined()
        expect(def!.stop, id).toBe(stop)
        expect(def!.percyHold, id).toBe(true)
      }
    })
  })

  it('earns enough path Insight to pay for the tool upgrades in order', () => {
    // A mission depends on an upgrade when it lists it, or something it needs does:
    // a chain mission, or a departure mission of any stop before its own.
    const memo = new Map<string, Set<string>>()
    function needs(def: MissionDef): Set<string> {
      const known = memo.get(def.id)
      if (known) return known
      const set = new Set<string>(def.upgrades)
      memo.set(def.id, set)
      const parents = [
        ...def.requires,
        ...departures.slice(0, def.stop).flatMap((list) => list ?? []),
      ]
      for (const id of parents) for (const up of needs(missionById(missions, id)!)) set.add(up)
      return set
    }
    let spent = 0
    requiredUpgrades.forEach((id, index) => {
      const cost = upgradeById(id)!.cost
      spent += cost
      // Insight from missions that need none of this upgrade or the ones after it.
      const later = new Set(requiredUpgrades.slice(index))
      const earnable = path
        .filter((def) => !def.urgent && ![...needs(def)].some((up) => later.has(up)))
        .reduce((sum, def) => sum + def.insight, 0)
      expect(earnable, `before ${id}: ${earnable} earnable vs ${spent} spent`).toBeGreaterThanOrEqual(spent)
    })
  })

  it('never turns Percy back by more than about 120° between consecutive stops', () => {
    const points = [{ x: 0, z: 0 }, ...routeStops.map((stop) => plan(stop.at))]
    for (let i = 1; i < points.length - 1; i += 1) {
      const a = { x: points[i].x - points[i - 1].x, z: points[i].z - points[i - 1].z }
      const b = { x: points[i + 1].x - points[i].x, z: points[i + 1].z - points[i].z }
      const cos = (a.x * b.x + a.z * b.z) / (Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z))
      const turn = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
      expect(turn, `turn at stop ${i}`).toBeLessThanOrEqual(120)
    }
    // The first leg off the pad already heads toward the hills (stop 2).
    const first = points[1]
    const knolls = points[2]
    const cos = (first.x * knolls.x + first.z * knolls.z) / (Math.hypot(first.x, first.z) * Math.hypot(knolls.x, knolls.z))
    expect(cos).toBeGreaterThan(Math.cos((45 * Math.PI) / 180))
  })
})
