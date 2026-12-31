import { describe, expect, it } from 'vitest'
import { depositById } from '../config/deposits.ts'
import { siteDust, dustyMastTuning, washTuning } from '../config/rotorWash.ts'
import { stormGameSeconds, stormTuning } from '../config/storm.ts'
import { floatRockInstance, siteById, siteRockRadius } from '../config/sites.ts'
import { droneVisual, terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { saveFromCampaign } from '../state/save.ts'
import { doWork } from '../test/work.ts'
import {
  callStorm,
  campaignFromSave,
  completeMissionNow,
  createCampaign,
  pressingStorm,
  refreshMissions,
  sleepStep,
  stepCampaign,
  takePhoto,
  takeSampleNow,
  urgentMissions,
  waitSeconds,
  type Campaign,
  type CampaignTick,
  type SleepRun,
} from './campaign.ts'
import { sampleInsight } from './lab.ts'
import { missionById, missions, openShots, sideDirection, type MissionState, type ShutterContext } from './mission.ts'
import { roverAtScience, roverPose, roverRoute, type RoverState } from './rover.ts'
import { clearedShare, clearingNow, washRate, type WashCraft } from './rotorWash.ts'
import { photoRecord, savedPhotoFor } from './savedPhoto.ts'
import { terrainHeight } from './terrain.ts'
import { marsHourSeconds } from './time.ts'
import { workDone } from './work.ts'

const noon = 12 * marsHourSeconds(timeTuning)
const boulder = missionById(missions, 'the-black-boulder')!
const floor = missionById(missions, 'the-oldest-mud')!
const cameras = missionById(missions, 'dusty-cameras')!
const rock = siteById('float-rock')!
const percy = { x: 0, z: 0 }

function stateOf(campaign: Campaign, id: string): MissionState {
  return campaign.missions.find((state) => state.id === id)!
}

/** The chain done up to mission `id`, which is on the board, with Percy parked at its stop at noon. */
function upTo(id: string): Campaign {
  const start = createCampaign()
  const index = missions.findIndex((def) => def.id === id)
  const { stop } = missions[index]
  const rover: RoverState = {
    distance: roverRoute.stopDistances[stop],
    stop,
    science: roverRoute.science.filter((site) => site.distance <= roverRoute.stopDistances[stop] + 1).length,
  }
  return refreshMissions({
    ...start,
    rover,
    absSeconds: noon,
    owned: ['scoop-1', 'sampler-1', 'spectrometer', 'light-1', 'radar-1'],
    finds: ['route-split', 'pebbles', 'shore-carbonate', 'sinter-texture', 'the-tone', 'tone-summit'],
    missions: start.missions.map((state, i) =>
      i < index && !missions[i].urgent
        ? { ...state, status: 'complete', taken: missions[i].shots.map((_, k) => k), availableAt: 0 }
        : { ...state, status: 'locked', taken: [], availableAt: null },
    ),
  })
}

const hover = (x: number, z: number, agl: number): WashCraft => ({ x, z, agl, rotorSpeed: 0.8, airborne: true })

function flying(at: { x: number; z: number }, agl: number, over: Partial<CampaignTick> = {}): CampaignTick {
  return { dt: 0.05, drawWatts: 0, roverDistance: 100, agl, rotorSpeed: 0.8, airborne: true, grounded: false, craft: { ...at, agl }, ...over }
}

function play(campaign: Campaign, seconds: number, tick: CampaignTick): Campaign {
  let next = campaign
  for (let t = 0; t < seconds - 1e-9; t += tick.dt) next = stepCampaign(next, tick)
  return next
}

const beside = { x: rock.x + 4, z: rock.z }

describe('how fast the wash clears', () => {
  const shot = boulder.shots[0]

  it('is fastest at the bottom of the band, slower to the top, and nothing outside it', () => {
    const at = (agl: number) => washRate(shot, hover(beside.x, beside.z, agl), percy)
    expect(at(1.5)).toBe(1)
    expect(at(3)).toBeLessThan(at(2))
    expect(at(4.5)).toBeCloseTo(washTuning.topRate)
    expect(at(1.4)).toBe(0)
    expect(at(4.6)).toBe(0)
  })

  it('needs Ginny in the air, rotors turning, inside the radius', () => {
    const near = hover(beside.x, beside.z, 2)
    expect(washRate(shot, { ...near, airborne: false }, percy)).toBe(0)
    expect(washRate(shot, { ...near, rotorSpeed: 0 }, percy)).toBe(0)
    expect(washRate(shot, hover(rock.x + 5.9, rock.z, 2), percy)).toBeGreaterThan(0)
    expect(washRate(shot, hover(rock.x + 6.1, rock.z, 2), percy)).toBe(0)
  })

  it('falls back on the usual band for a step with none', () => {
    const { minAgl: _min, maxAgl: _max, ...plain } = shot
    expect(washRate(plain, hover(beside.x, beside.z, washTuning.minAgl), percy)).toBe(1)
    expect(washRate(plain, hover(beside.x, beside.z, washTuning.maxAgl + 0.1), percy)).toBe(0)
  })

  it('leaves room to hover beside the boulder, rotors clear of it', () => {
    expect(shot.radius! - (siteRockRadius(floatRockInstance) + droneVisual.rotorRadius)).toBeGreaterThan(3)
  })

  it('keeps Ginny above the mast while she clears Percy', () => {
    // The top of the mast's collision box (physics.ts).
    expect(cameras.shots[0].minAgl! - 2.2).toBeGreaterThan(0.5)
  })
})

describe('clearing dust in the campaign', () => {
  it('grows while she hovers, stops when she leaves or climbs, and never falls', () => {
    const start = upTo('the-black-boulder')
    expect(clearingNow(start, hover(beside.x, beside.z, 2))).toBeGreaterThan(0)
    const some = play(start, 4, flying(beside, 2))
    const seconds = workDone(some, 'the-black-boulder', 0)
    expect(seconds).toBeGreaterThan(3)
    expect(seconds).toBeLessThan(4)
    expect(some.panelDust).toBeGreaterThan(start.panelDust)
    for (const tick of [flying({ x: rock.x + 30, z: rock.z }, 2), flying(beside, 9), flying(beside, 0.5), flying(beside, 0, { airborne: false, grounded: true, rotorSpeed: 0 })]) {
      const after = play(some, 3, tick)
      expect(workDone(after, 'the-black-boulder', 0)).toBe(seconds)
      expect(stateOf(after, 'the-black-boulder').taken).toEqual([])
    }
  })

  it('finishes the step with no file, then wants the photo and a scrap of it, which completes the mission', () => {
    const cleared = play(upTo('the-black-boulder'), 14, flying(beside, 2))
    const state = stateOf(cleared, 'the-black-boulder')
    expect(state).toMatchObject({ status: 'active', taken: [0] })
    expect(cleared.files).toEqual([])
    expect(openShots(boulder, state)).toEqual([1])
    expect(clearingNow(cleared, hover(beside.x, beside.z, 2))).toBe(0)
    expect(clearedShare(cleared, boulder.shots[0], 'the-black-boulder', 0)).toBe(1)
    const eye = { x: rock.x + 5, y: terrainHeight(rock.x + 5, rock.z, terrainTuning) + 2, z: rock.z }
    const drop = terrainHeight(rock.x, rock.z, terrainTuning) + 1.2 - eye.y
    const length = Math.hypot(5, drop)
    const ctx: ShutterContext = {
      x: eye.x, z: eye.z, yaw: 0, agl: 2, airborne: true, grounded: false, crashed: false, rover: percy,
      view: { ...eye, dx: -5 / length, dy: drop / length, dz: 0 },
    }
    const shot = takePhoto(cleared, ctx)
    expect(stateOf(shot, 'the-black-boulder')).toMatchObject({ status: 'active', taken: [0, 1] })
    const scrap = depositById('float-iron')!
    const scooped = takeSampleNow(shot, { ...ctx, x: scrap.x, z: scrap.z, agl: 0, airborne: false, grounded: true })
    expect(stateOf(scooped, 'the-black-boulder').status).toBe('captured')
    // The same picture taken before the sand was gone does not count for it.
    const early = photoRecord('p', ctx, 0, 1)
    expect(savedPhotoFor(boulder, state, 1, [early])).toBeUndefined()
    const home = stepCampaign(scooped, { dt: 0.1, drawWatts: 0, roverDistance: 4, grounded: true, onPad: true, rotorSpeed: 0 })
    expect(stateOf(waitSeconds(waitSeconds(home, 3600, 4, true), 3600, 4, true), 'the-black-boulder').status).toBe('complete')
  })

  it('comes back from a save as far along as it was', () => {
    const some = play(upTo('the-oldest-mud'), 5, flying(siteById('quarry-floor')!, 2))
    const share = clearedShare(some, floor.shots[0], 'the-oldest-mud', 0)
    expect(share).toBeGreaterThan(0.2)
    const loaded = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(some))))
    expect(clearedShare(loaded, floor.shots[0], 'the-oldest-mud', 0)).toBeCloseTo(share)
    const done = play(loaded, 14, flying(siteById('quarry-floor')!, 2))
    expect(stateOf(done, 'the-oldest-mud').taken).toEqual([0])
  })

  it('loads an older save part way through the floor, from when it had one step', () => {
    const def = floor
    const at = upTo(def.id)
    const old = {
      ...at,
      work: undefined,
      missions: at.missions.map((state) => (state.id === def.id ? { ...state, status: 'captured' as const, taken: [0] } : state)),
      carried: [{ sampleId: 'quarry-mud', missionId: def.id }],
    }
    const loaded = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(old))))
    expect(stateOf(loaded, def.id)).toMatchObject({ status: 'captured', taken: [0, 1] })
    expect(clearedShare(loaded, def.shots[0], def.id, 0)).toBe(1)
    const next = stepCampaign(loaded, { dt: 0.1, drawWatts: 0, roverDistance: 4, grounded: true, onPad: true, rotorSpeed: 0 })
    const done = waitSeconds(waitSeconds(next, 3600, 4, true), 3600, 4, true)
    expect(stateOf(done, def.id).status, def.id).toBe('complete')
    // The core also pays as the first of its material.
    expect(done.insight).toBe(loaded.insight + def.insight + sampleInsight(0))
    // On the board and not started: it starts with the clearing.
    const waiting = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(upTo('the-black-boulder')))))
    expect(openShots(boulder, stateOf(waiting, 'the-black-boulder'))).toEqual([0])
  })
})

describe('the dust the scene draws', () => {
  it('lies on a clear step of its mission, at that site', () => {
    for (const dust of siteDust) {
      const shot = missionById(missions, dust.mission)!.shots[dust.step]
      expect(shot.work?.kind, dust.mission).toBe('clear')
      expect(shot.site).toBe(dust.site)
    }
    expect(missionById(missions, dustyMastTuning.mission)!.shots[dustyMastTuning.step].work?.kind).toBe('clear')
  })

  it('is there from the start, and gone for good once its mission is done', () => {
    expect(clearedShare(createCampaign(), boulder.shots[0], 'the-black-boulder', 0)).toBe(0)
    expect(clearedShare(upTo('the-oldest-mud'), boulder.shots[0], 'the-black-boulder', 0)).toBe(1)
  })
})

describe('dusty cameras', () => {
  const parked: CampaignTick = { dt: 0.25, drawWatts: 0, roverDistance: 300, grounded: true, rotorSpeed: 0, agl: 0 }
  const whole = stormTuning.leadSeconds + stormTuning.blowSeconds
  /** Percy off on the leg after the hills with nothing holding it, and the first storm sighted. */
  const driving = (over: Partial<Campaign> = {}): Campaign => {
    const at = upTo('the-crater-wall')
    const d = roverRoute.stopDistances
    const distance = d[2] + 60
    return callStorm({
      ...at,
      rover: { distance, stop: 2, science: roverRoute.science.filter((site) => site.distance < distance).length },
      ...over,
    })
  }

  it('opens as the first storm passes, and Percy stays put until its cameras are clean', () => {
    const during = play(driving(), whole - 5, parked)
    expect(during.finds).not.toContain('dusty-cameras')
    const after = play(during, 10, parked)
    expect(after.notice).toBe('The dust storm has passed.')
    expect(after.rover.stuck).toBe('dusty-cameras')
    expect(after.finds).toContain('dusty-cameras')
    expect(after.messages.filter((item) => item.id === 'find-dusty-cameras')).toHaveLength(1)
    expect(urgentMissions(after).map((item) => item.def.id)).toEqual(['dusty-cameras'])
    const waited = waitSeconds(after, 6 * 3600, 300)
    expect(waited.rover.distance).toBe(after.rover.distance)

    let next = doWork(waited, cameras, 0)
    expect(stateOf(next, 'dusty-cameras').taken).toEqual([0])
    expect(next.rover.stuck).toBe('dusty-cameras')
    const rover = roverPose(next.rover)
    const y = terrainHeight(rover.x, rover.z, terrainTuning) + 1
    const from = (side: 'front' | 'rear'): ShutterContext => {
      const to = sideDirection(rover.yaw, side)
      const eye = { x: rover.x + to.x * 4, y: y + 1, z: rover.z + to.z * 4 }
      const length = Math.hypot(4, 1)
      return {
        x: eye.x, z: eye.z, yaw: 0, agl: 2, airborne: true, grounded: false, crashed: false, rover: { x: rover.x, z: rover.z, y },
        view: { ...eye, dx: (-to.x * 4) / length, dy: -1 / length, dz: (-to.z * 4) / length },
      }
    }
    expect(stateOf(takePhoto(next, from('rear')), 'dusty-cameras').taken).toEqual([0])
    next = takePhoto(next, from('front'))
    expect(stateOf(next, 'dusty-cameras').status).toBe('captured')
    const insight = next.insight
    next = waitSeconds(next, 1800, 4)
    expect(stateOf(next, 'dusty-cameras').status).toBe('complete')
    expect(next.insight).toBe(insight)
    expect(next.rover.stuck).toBeUndefined()
    const on = waitSeconds({ ...next, absSeconds: noon + 5 * timeTuning.solSeconds }, 1200, 300)
    expect(on.rover.distance).toBeGreaterThan(next.rover.distance)
  })

  it('happens once a game', () => {
    const first = completeMissionNow(play(driving(), whole + 1, parked), 'dusty-cameras')
    expect(first.rover.stuck).toBeUndefined()
    const second = play(callStorm({ ...first, storms: { ...first.storms!, at: null } }), whole + 1, parked)
    expect(second.storms?.count).toBe(2)
    expect(second.rover.stuck).toBeUndefined()
    expect(urgentMissions(second)).toEqual([])
  })

  it('wakes a sleep that runs through the storm, with Percy where the storm caught it', () => {
    let start = driving()
    while (!pressingStorm(start)) start = stepCampaign(start, parked)
    for (const slice of [60, stormGameSeconds]) {
      const run: SleepRun = { goal: 'sunrise', seconds: timeTuning.solSeconds, elapsed: 0, insight: start.insight, noticeId: start.noticeId, roverStop: 2 }
      let step = { campaign: start, run, done: false }
      for (let i = 0; i < 500 && !step.done; i += 1) step = sleepStep(step.campaign, step.run, slice, 300)
      expect(step.done).toBe(true)
      expect(step.campaign.rover.stuck).toBe('dusty-cameras')
      expect(urgentMissions(step.campaign)).toHaveLength(1)
      expect(step.run.elapsed).toBeLessThanOrEqual(stormGameSeconds + 60)
      const later = waitSeconds(step.campaign, 3600, 300)
      expect(later.rover.distance).toBe(step.campaign.rover.distance)
    }
  })

  it('waits for Percy to be free of the ramp, saved and all, then holds it there', () => {
    const ramp = roverRoute.urgent.find((item) => item.find === 'stuck-stair')!
    const base = upTo('the-canyon-mouth')
    const caught = callStorm(
      refreshMissions({ ...base, finds: [...base.finds, 'stuck-stair'], rover: { ...base.rover, distance: ramp.distance, stuck: 'stuck-stair' } }),
    )
    const passed = play(caught, whole + 1, parked)
    expect(passed.rover.stuck).toBe('stuck-stair')
    expect(passed.finds).not.toContain('dusty-cameras')
    const loaded = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(passed))))
    const freed = play(completeMissionNow(loaded, 'stuck-on-the-ramp'), 0.5, parked)
    expect(freed.rover.stuck).toBe('dusty-cameras')
    expect(freed.storms?.dusted).toBeUndefined()
    expect(completeMissionNow(freed, 'dusty-cameras').rover.stuck).toBeUndefined()
  })

  it('lets Percy finish the rock it is working first', () => {
    const site = roverRoute.science.find((item) => item.distance > roverRoute.stopDistances[2] && item.seconds > 0)!
    const stop = roverRoute.stopDistances.findIndex((d) => d > site.distance) - 1
    const start = driving({ rover: { distance: site.distance, stop, science: roverRoute.science.indexOf(site), working: 1 } })
    expect(roverAtScience(start.rover)).not.toBeNull()
    const passed = waitSeconds(start, stormGameSeconds + 5, 300)
    expect(passed.rover.stuck).toBeUndefined()
    const after = waitSeconds(waitSeconds(passed, site.seconds, 300), 60, 300)
    expect(after.rover.stuck).toBe('dusty-cameras')
  })

  it('leaves the first areas alone, however a storm got there', () => {
    const early = play(callStorm({ ...createCampaign(), absSeconds: noon }), whole + 1, parked)
    expect(early.storms?.wait).not.toBeNull()
    expect(early.finds).toEqual([])
    expect(early.storms?.dusted).toBeUndefined()
  })

  it('leaves an older save with a storm behind it alone', () => {
    const at = upTo('dark-dunes')
    const loaded = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign({ ...at, storms: { count: 1, wait: 4000, at: null, fromDeg: 0 } }))))
    expect(play(loaded, 5, parked).rover.stuck).toBeUndefined()
  })

  it.each(['the-climb', 'the-way-we-came'])('still lets Percy finish the drive when it happens at %s', (id) => {
    const at = upTo(id)
    const passed = play(callStorm(at), whole + 1, parked)
    expect(passed.rover.stuck).toBe('dusty-cameras')
    const free = completeMissionNow(doWork(passed, cameras, 0), 'dusty-cameras')
    expect(free.rover.stuck).toBeUndefined()
    const left = missions.slice(missions.findIndex((def) => def.id === id)).filter((def) => !def.urgent)
    let next = free
    for (const def of left) {
      for (let hour = 0; hour < 200 && stateOf(next, def.id).status === 'locked'; hour += 1) next = waitSeconds(next, 3600, 300)
      expect(stateOf(next, def.id).status, def.id).toBe('available')
      next = completeMissionNow(next, def.id)
    }
  })
})
