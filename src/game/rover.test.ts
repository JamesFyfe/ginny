import { describe, expect, it } from 'vitest'
import { canyonFloorMissions, holdForMission, percyHolds } from '../config/holds.ts'
import { plan, roverRoutePlan, routeStops } from '../config/map.ts'
import { siteById } from '../config/sites.ts'
import { rockAssets } from '../config/rocks.ts'
import {
  roverDailyDrive,
  roverDriveLine,
  roverLegKind,
  roverLegSols,
  roverPaceTuning,
  roverRoughLegs,
  roverStops,
  roverTuning,
  routeKeepOuts,
  type RoverStopDef,
} from '../config/rover.ts'
import { roverWheels } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { clockAt } from './time.ts'
import { roverPlacement, terrainTuning } from '../config/tuning.ts'
import { createCampaign, planSleep, sleepStep, stepCampaign, waitSeconds, type Campaign } from './campaign.ts'
import { quatRotate } from './quat.ts'
import { scatterRocks } from './rocks.ts'
import {
  buildRoverRoute,
  departureReady,
  driveSecondsBetween,
  roverArrivalSeconds,
  roverActivity,
  roverAtScience,
  roverScienceEta,
  roverCurvature,
  roverGroundPose,
  roverHint,
  roverNextPark,
  roverParkEtaSeconds,
  roverParkedForSol,
  currentHold,
  holdDistance,
  roverDrivePlan,
  roverPaceOf,
  roverParkedSince,
  roverPose,
  roverPoseAt,
  roverRoute,
  roverSuspensionPose,
  scienceIndex,
  spawnMoved,
  spawnStart,
  stepRover,
  wallSecondsToDrive,
  wheelOverRock,
  yieldLimit,
  type RoverEvent,
  type RoverState,
} from './rover.ts'

const sol = timeTuning.solSeconds
/** One Mars hour: local time on Mars has 24 of them per sol. */
const hr = sol / 24
const at = (solIndex: number, hour: number) => (solIndex - 1) * sol + hour * hr
const stop1 = roverRoute.stopDistances[1]

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

describe('rover route', () => {
  it('starts at the parked rover, skirts the pad, then follows the map route after the pad vertex', () => {
    expect(roverDriveLine[0]).toEqual({ x: roverPlacement.x, z: roverPlacement.z })
    const rest = roverDriveLine.slice(-(roverRoutePlan.length - 1))
    expect(rest).toEqual(roverRoutePlan.slice(1).map((point) => plan(point)))
    const total = roverRoute.cumulative[roverRoute.cumulative.length - 1]
    let closest = Infinity
    for (let s = 0; s <= total; s += 0.25) {
      const pose = roverPoseAt(s)
      closest = Math.min(closest, Math.hypot(pose.x, pose.z))
    }
    expect(closest).toBeGreaterThan(3.5)
  })

  it('rounds every corner: no sudden turns, and Percy always faces the way it is going', () => {
    const total = roverRoute.cumulative.at(-1)!
    const step = 0.25
    for (let s = roverRoute.startTurn; s < total - step; s += step) {
      const a = roverPoseAt(s)
      const b = roverPoseAt(s + step)
      const metres = Math.hypot(b.x - a.x, b.z - a.z)
      const middle = roverPoseAt(s + step / 2).yaw
      expect(Math.abs(wrap(Math.atan2(a.x - b.x, a.z - b.z) - middle)), `heading at ${s}`).toBeLessThan(0.01)
      // The tightest bend is about 2.5 m in radius, where it leaves the crater's lip.
      expect(Math.abs(wrap(b.yaw - a.yaw)) / metres, `bend at ${s}`).toBeLessThan(1 / 2.2)
    }
  })

  it('puts stop 0 at the start and each map stop on its vertex, in drive order', () => {
    expect(roverStops).toHaveLength(11)
    expect(roverStops[0].name).toBe('Landing pad')
    expect(roverStops[1].name).toBe('the flats')
    expect(roverStops[9].name).toBe('the lava tube')
    expect(roverStops[10].name).toBe('the foothills')
    expect(roverRoute.stopDistances[0]).toBe(0)
    for (let i = 1; i < roverRoute.stopDistances.length; i += 1) {
      expect(roverRoute.stopDistances[i]).toBeGreaterThan(roverRoute.stopDistances[i - 1])
      const target = plan(routeStops[i - 1].at)
      const vertex = roverRoute.points[roverRoute.stopVertices[i]]
      expect(Math.hypot(vertex.x - target.x, vertex.z - target.z)).toBeLessThan(1e-9)
    }
    // Stop 1 is about 370 m out.
    expect(stop1).toBeGreaterThan(300)
    expect(stop1).toBeLessThan(380)
  })

  it('estimates the drive to the flats at its speed, plus the science stop on the way', () => {
    const science = roverRoute.science.filter((site) => site.distance < stop1).reduce((sum, site) => sum + site.seconds, 0)
    expect(science).toBeGreaterThan(0)
    expect(roverArrivalSeconds({ distance: 0, stop: 0 }, at(1, 10), true)).toBeCloseTo(stop1 / roverTuning.speed + science, 6)
  })

  it('has no leg longer than three sols of driving', () => {
    const perSol = (roverTuning.driveEndHour - roverTuning.driveStartHour) * hr * roverTuning.speed
    for (let i = 1; i < roverRoute.stopDistances.length; i += 1) {
      expect(roverRoute.stopDistances[i] - roverRoute.stopDistances[i - 1]).toBeLessThan(perSol * 3)
    }
  })
})

describe('drive windows', () => {
  // Read from the config, so the window can be retuned.
  const open = roverTuning.driveStartHour
  const close = roverTuning.driveEndHour
  const window = close - open

  it('counts only the drive window', () => {
    expect(driveSecondsBetween(at(1, open + 1), hr)).toBeCloseTo(hr, 6)
    expect(driveSecondsBetween(at(1, close - 0.5), hr)).toBeCloseTo(hr / 2, 6)
    expect(driveSecondsBetween(at(1, close + 1), hr * 2)).toBe(0)
    expect(driveSecondsBetween(at(1, open - 1), 2 * sol)).toBeCloseTo(2 * window * hr, 6)
    // Late on sol 1, across the night and all of sol 2, into sol 3 an hour after opening.
    expect(driveSecondsBetween(at(1, close - 1), at(3, open + 1) - at(1, close - 1))).toBeCloseTo(
      hr + window * hr + hr,
      6,
    )
  })

  it('inverts to wall-clock time across nights', () => {
    expect(wallSecondsToDrive(at(1, close - 1), 2 * hr)).toBeCloseTo(at(2, open + 1) - at(1, close - 1), 6)
    for (const [start, drive] of [[at(1, 3), 5000], [at(2, 12.5), 40000], [at(1, close), 1]] as const) {
      const wall = wallSecondsToDrive(start, drive)
      expect(driveSecondsBetween(start, wall)).toBeCloseTo(drive, 6)
    }
  })
})

describe('stepRover', () => {
  const start: RoverState = { distance: 0, stop: 0 }

  it('waits for the departure gate', () => {
    expect(stepRover(start, 60, at(1, 10), false).rover).toBe(start)
    const going = stepRover(start, 60, at(1, 10), true)
    expect(going.rover.distance).toBeCloseTo(60 * roverTuning.speed, 9)
    expect(going.events).toEqual([{ kind: 'depart', stop: 1, name: 'the flats' }])
    // Underway, it keeps going even if the gate would say no.
    expect(stepRover(going.rover, 60, at(1, 11), false).rover.distance).toBeGreaterThan(going.rover.distance)
  })

  it('does not roll at night', () => {
    expect(stepRover(start, 3600, at(1, 20), true).rover).toBe(start)
  })

  it('matches one long step with many frame ticks', () => {
    let ticked = start
    const dt = 1 / 30
    const from = at(1, roverTuning.driveEndHour - 0.03)
    let t = from
    for (let i = 0; i < 30 * 60 * 10; i += 1) {
      ticked = stepRover(ticked, dt, t, true).rover
      t += dt
    }
    const once = stepRover(start, 600, from, true).rover
    expect(ticked.distance).toBeCloseTo(once.distance, 5)
    // The window's last three hundredths of a Mars hour, short of the first science stop.
    expect(once.distance).toBeCloseTo(0.03 * hr * roverTuning.speed, 6)
  })

  it('stops at the next stop over a two-sol sleep and does not carry on', () => {
    const result = stepRover(start, 2 * sol, at(1, 20), true)
    expect(result.rover).toMatchObject({ distance: stop1, stop: 1 })
    expect(result.events.map((event) => event.kind)).toEqual(['depart', 'science', 'science-done', 'arrive'])
    // Stop 1's missions are not done, so it holds.
    expect(stepRover(result.rover, sol, at(3, 9), departureReady(1, [])).rover).toBe(result.rover)
  })

  it('arrives exactly at the estimated time', () => {
    const rover: RoverState = { distance: 50, stop: 0 }
    const eta = roverArrivalSeconds(rover, at(1, 14), false)
    expect(eta).not.toBeNull()
    const before = stepRover(rover, eta! - 2, at(1, 14), false).rover
    expect(before.stop).toBe(0)
    expect(stepRover(rover, eta!, at(1, 14), false).rover.stop).toBe(1)
  })

  it('holds short of a limit and reports it once', () => {
    const rover: RoverState = { distance: 20, stop: 0 }
    const held = stepRover(rover, 600, at(1, 10), true, 22)
    expect(held.rover.distance).toBe(22)
    expect(held.rover.held).toBe(true)
    expect(held.events).toEqual([{ kind: 'yield' }])
    const still = stepRover(held.rover, 1, at(1, 10.2), true, 22)
    expect(still.events).toEqual([])
    // A limit behind it never backs it up.
    expect(stepRover(rover, 600, at(1, 10), true, 5).rover.distance).toBe(20)
    const clear = stepRover(held.rover, 10, at(1, 10.3), true)
    expect(clear.rover.held).toBeUndefined()
  })
})

describe('departure gate', () => {
  const done = (ids: string[]) => ids.map((id) => ({ id, status: 'complete' }))

  it('leaves the pad once the pad chain that holds Percy is done, on any sol', () => {
    expect(departureReady(0, done(['check-on-percy']), at(1, 10))).toBe(false)
    expect(
      departureReady(0, done(['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad', 'lines-in-the-sand']), at(1, 10)),
    ).toBe(true)
  })

  it('still honours a departure sol where a stop sets one', () => {
    const route = { ...roverRoute, stops: roverRoute.stops.map((stop, i) => (i === 0 ? { ...stop, departSol: 2 } : stop)) }
    const padDone = done(['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad', 'lines-in-the-sand'])
    expect(departureReady(0, padDone, at(1, 23.9), route)).toBe(false)
    expect(departureReady(0, padDone, at(2, 0.01), route)).toBe(true)
    // With no clock, a departure sol is never met.
    expect(departureReady(0, padDone, undefined, route)).toBe(false)
  })

  it('drives on from the flats during its missions, once the pad leg is done', () => {
    const pad = ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad', 'lines-in-the-sand', 'resource-scanner']
    expect(departureReady(1, done(pad))).toBe(false)
    expect(departureReady(1, done([...pad, 'black-sand']))).toBe(true)
  })

  it('holds indefinitely where no list is set, and at the end', () => {
    expect(departureReady(2, done(['black-beads', 'the-black-boulder']))).toBe(false)
    expect(departureReady(8, [])).toBe(false)
  })
})

describe('rover pose', () => {
  it('starts exactly at the parked pose', () => {
    const pose = roverPose({ distance: 0, stop: 0 })
    expect(pose.x).toBeCloseTo(roverPlacement.x, 9)
    expect(pose.z).toBeCloseTo(roverPlacement.z, 9)
    expect(wrap(pose.yaw - roverPlacement.yaw)).toBeCloseTo(0, 9)
  })

  it('moves and turns smoothly along the whole route', () => {
    const total = roverRoute.cumulative[roverRoute.cumulative.length - 1]
    const step = 0.05
    let prev = roverPoseAt(0)
    for (let s = step; s <= total; s += step) {
      const pose = roverPoseAt(s)
      expect(Math.hypot(pose.x - prev.x, pose.z - prev.z)).toBeLessThanOrEqual(step + 1e-9)
      expect(Math.abs(wrap(pose.yaw - prev.yaw))).toBeLessThan(0.1)
      prev = pose
    }
  })

  it('faces the way it drives: the model nose is local -z', () => {
    const a = roverPoseAt(stop1 - 60)
    const b = roverPoseAt(stop1 - 59)
    const nose = { x: -Math.sin(a.yaw), z: -Math.cos(a.yaw) }
    expect(nose.x * (b.x - a.x) + nose.z * (b.z - a.z)).toBeCloseTo(1, 6)
  })

  it('sits level on flat ground and noses up a rise ahead', () => {
    const pose = { x: 10, z: 10, yaw: 0.7 }
    const flat = roverGroundPose(pose, () => 2)
    expect(flat.position.y).toBe(2)
    expect(quatRotate(flat.orientation, { x: 0, y: 1, z: 0 }).y).toBeCloseTo(1, 9)
    // Ground rising toward the nose (-z local, here along the yaw's forward).
    const forward = { x: -Math.sin(pose.yaw), z: -Math.cos(pose.yaw) }
    const rise = roverGroundPose(pose, (x, z) => 0.2 * ((x - pose.x) * forward.x + (z - pose.z) * forward.z))
    const nose = quatRotate(rise.orientation, { x: 0, y: 0, z: -1 })
    expect(nose.y).toBeGreaterThan(0.15)
    expect(nose.x * forward.x + nose.z * forward.z).toBeGreaterThan(0.95)
  })
})

describe('yielding to Ginny', () => {
  const rover: RoverState = { distance: 60, stop: 0 }
  const ahead = (metres: number, side = 0, agl = 0) => {
    const p = roverPoseAt(60 + metres)
    const right = { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) }
    return { x: p.x + right.x * side, z: p.z + right.z * side, agl }
  }

  it('stops short of Ginny on the track ahead', () => {
    expect(yieldLimit(rover, ahead(10))).toBeCloseTo(70 - roverTuning.yieldGap, 2)
    expect(yieldLimit(rover, ahead(10, 2))).toBeCloseTo(70 - roverTuning.yieldGap, 1)
  })

  it('ignores Ginny off the track, behind, far ahead or flying high', () => {
    expect(yieldLimit(rover, ahead(10, 5))).toBe(Infinity)
    // Close beside the track, clear of the wheels and her rotors, is not in the way.
    expect(yieldLimit(rover, ahead(3, 2.6))).toBe(Infinity)
    expect(yieldLimit(rover, ahead(-5))).toBe(Infinity)
    expect(yieldLimit(rover, ahead(roverTuning.yieldLookahead + 5))).toBe(Infinity)
    expect(yieldLimit(rover, ahead(10, 0, 8))).toBe(Infinity)
  })

  it('can leave the pad with Ginny parked on it', () => {
    expect(yieldLimit({ distance: 0, stop: 0 }, { x: 0, z: 0, agl: 0 })).toBe(Infinity)
  })
})

describe('route keep-outs', () => {
  it('is one capsule per leg, and more where a rounded corner strays off them', () => {
    expect(routeKeepOuts.length).toBeGreaterThan(roverDriveLine.length - 1)
    // Percy's tyres stay on cleared ground all the way.
    const halfWidth = roverTuning.footprint.side
    for (let s = 0; s < roverRoute.cumulative.at(-1)!; s += 1) {
      const { x, z } = roverPoseAt(s)
      const gap = Math.min(...routeKeepOuts.map((zone) => {
        if (zone.kind !== 'segment' || Math.abs(zone.ax - x) > 250 || Math.abs(zone.az - z) > 250) return Infinity
        const dx = zone.bx - zone.ax
        const dz = zone.bz - zone.az
        const t = Math.min(1, Math.max(0, ((x - zone.ax) * dx + (z - zone.az) * dz) / (dx * dx + dz * dz)))
        return Math.hypot(zone.ax + dx * t - x, zone.az + dz * t - z)
      }))
      expect(gap + halfWidth, `${s}`).toBeLessThan(roverTuning.corridorRadius)
    }
    for (const zone of routeKeepOuts) expect(zone.kind).toBe('segment')
  })

  it('keeps big rocks off the track and lets small ones lie on it', () => {
    const bounds = { minX: -60, maxX: -15, minZ: -90, maxZ: -30 }
    const rocks = scatterRocks(terrainTuning, rockAssets, bounds, routeKeepOuts)
    const gapToTrack = (x: number, z: number) => Math.min(...roverDriveLine.slice(1).map((b, i) => {
      const a = roverDriveLine[i]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
      return Math.hypot(a.x + dx * t - x, a.z + dz * t - z)
    }))
    let small = 0
    for (const rock of rocks) {
      const spec = rockAssets[rock.asset]
      const gap = gapToTrack(rock.x, rock.z)
      const loose = spec.role === 'pebble' || spec.role === 'cobble'
      if (loose) {
        if (gap < roverTuning.corridorRadius) small += 1
        continue
      }
      expect(gap).toBeGreaterThanOrEqual(roverTuning.corridorRadius + spec.radius * rock.scale - 1e-9)
    }
    expect(small).toBeGreaterThan(0)
  })
})

describe('respawn', () => {
  it('uses the landing pad beside Percy when there is no save spot', () => {
    const start = spawnStart(null, () => 5)
    expect(start.position.x).toBe(0)
    expect(start.position.z).toBe(0)
    expect(start.position.y).toBeCloseTo(5, 9)
    // Facing Percy, so Check on Percy can be shot without taking off.
    const percy = roverPoseAt(0)
    expect(-Math.sin(start.yaw) * percy.x - Math.cos(start.yaw) * percy.z).toBeCloseTo(Math.hypot(percy.x, percy.z))
  })

  it('rests on the highest ground under the feet', () => {
    const start = spawnStart({ x: 40, z: -12, yaw: 1.2 }, (x) => x * 0.1)
    expect(start.yaw).toBe(1.2)
    expect(start.position.x).toBe(40)
    expect(start.position.z).toBe(-12)
    expect(start.position.y).toBeCloseTo(4.045, 9)
  })

  it('only counts a real move as a new spot', () => {
    expect(spawnMoved(null, { x: 0, z: 0, yaw: 0 })).toBe(true)
    expect(spawnMoved({ x: 0, z: 0, yaw: 0 }, { x: 0.1, z: 0.1, yaw: 0.05 })).toBe(false)
    expect(spawnMoved({ x: 0, z: 0, yaw: 0 }, { x: 1, z: 0, yaw: 0 })).toBe(true)
    expect(spawnMoved({ x: 0, z: 0, yaw: Math.PI - 0.01 }, { x: 0, z: 0, yaw: -Math.PI + 0.01 })).toBe(false)
  })
})

describe('HUD hint', () => {
  it('names the distance and compass point once the rover is out of sight', () => {
    const rover: RoverState = { distance: 0, stop: 0 }
    expect(roverHint(0, 0, rover)).toBe('')
    const pose = roverPose(rover)
    expect(roverHint(pose.x, pose.z + 100, rover)).toBe('Percy 100 m N')
    expect(roverHint(pose.x - 100, pose.z, rover)).toBe('Percy 100 m E')
  })
})

describe('campaign drive', () => {
  /** The pad's departure missions, complete. */
  function padDone(campaign: Campaign): Campaign {
    const ids = roverStops[0].departAfter ?? []
    return {
      ...campaign,
      missions: campaign.missions.map((state) => (ids.includes(state.id) ? { ...state, status: 'complete' as const } : state)),
    }
  }

  /** Sol 1, mid-morning, pad missions done: the pad's departure gate is open. */
  function ready(campaign: Campaign): Campaign {
    return { ...padDone(campaign), absSeconds: at(1, 10) }
  }

  it('stays at the pad until its missions are done', () => {
    const fresh = createCampaign()
    const waited = waitSeconds(fresh, 30 * 3600, 4)
    expect(waited.rover).toEqual(fresh.rover)
  })

  it('sets off when the drive window opens, after a sleep across the night', () => {
    const evening = { ...padDone(createCampaign()), absSeconds: at(1, 20) }
    const night = waitSeconds(evening, at(2, roverTuning.driveStartHour) - at(1, 20) - 1, 4)
    expect(night.rover.distance).toBe(0)
    const morning = waitSeconds(night, 0.03 * hr + 1, 4)
    // On its timed leg toward the dark lines: somewhere in its speed range.
    expect(morning.rover.distance).toBeGreaterThan(0.03 * hr * roverPaceTuning.timedMinSpeed / timeTuning.clockRate - 1e-6)
    expect(morning.rover.distance).toBeLessThan(0.03 * hr * roverPaceTuning.timedMaxSpeed / timeTuning.clockRate + 1e-6)
  })

  it('drives to the flats over a sleep and says so', () => {
    // Basalt sand, the pad leg's last mission, holds Percy at the flats itself.
    const fresh = createCampaign()
    const index = fresh.missions.findIndex((state) => state.id === 'black-sand')
    const campaign: Campaign = {
      ...fresh,
      absSeconds: at(1, 10),
      owned: [...fresh.owned, 'scoop-1'],
      missions: fresh.missions.map((state, i) => (i < index ? { ...state, status: 'complete' as const } : state)),
    }
    const waited = waitSeconds(campaign, sol, 4)
    expect(waited.rover.stop).toBe(1)
    expect(waited.rover.distance).toBe(stop1)
    expect(waited.notice).toMatch(/Percy has reached the flats/)
  })

  it('announces the departure in real time and stops for Ginny ahead', () => {
    const campaign = ready(createCampaign())
    // One real second is clockRate game seconds: under a couple of metres on screen.
    const first = stepCampaign(campaign, { dt: 1, drawWatts: 0, roverDistance: 4 })
    expect(first.rover.distance).toBeGreaterThan(0)
    expect(first.rover.distance).toBeLessThanOrEqual(roverPaceTuning.timedMaxSpeed + 1e-9)
    const rover: RoverState = { distance: 40, stop: 0 }
    const blocker = { ...roverPoseAt(45), agl: 0 }
    let blocked = { ...campaign, rover }
    for (let i = 0; i < 600; i += 1) {
      blocked = stepCampaign(blocked, { dt: 1, drawWatts: 0, roverDistance: 4, craft: blocker })
    }
    expect(blocked.rover.distance).toBeLessThanOrEqual(45 - roverTuning.yieldGap + 1e-9)
    expect(blocked.rover.held).toBe(true)
  })
})

describe('science stops', () => {
  const first = roverRoute.science[0]

  it('puts at least one on the first leg, between the pad and the flats', () => {
    expect(first.distance).toBeGreaterThan(0)
    expect(first.distance).toBeLessThan(stop1)
    expect(first.seconds).toBeGreaterThan(0)
  })

  it('parks at the stop, works through its minutes in the drive window, then drives on', () => {
    const before = { distance: first.distance - 1, stop: 0 }
    const arrive = stepRover(before, 1 / roverTuning.speed + 5, at(1, 10), true)
    expect(arrive.rover.distance).toBeCloseTo(first.distance, 6)
    expect(arrive.events.map((event) => event.kind)).toEqual(['science'])
    expect(roverActivity(arrive.rover)?.site.kind).toBe(first.kind)
    expect(arrive.rover.working).toBeCloseTo(5, 4)

    // Most of the way through: still parked and working.
    const busy = stepRover(arrive.rover, first.workSeconds - 30, at(1, 11), true)
    expect(busy.rover.distance).toBeCloseTo(first.distance, 6)
    expect(roverActivity(busy.rover)).not.toBeNull()

    // Work done, arm folding away: still parked, but no longer at work.
    const stowing = stepRover(busy.rover, 30 + roverTuning.stowSeconds / 2, at(1, 11.5), true)
    expect(stowing.rover.distance).toBeCloseTo(first.distance, 6)
    expect(roverActivity(stowing.rover)).toBeNull()
    expect(roverAtScience(stowing.rover)?.stowing).toBe(true)

    const done = stepRover(busy.rover, 30 + roverTuning.stowSeconds + 60, at(1, 12), true)
    expect(done.events.map((event) => event.kind)).toContain('science-done')
    expect(done.rover.distance).toBeGreaterThan(first.distance)
    expect(roverActivity(done.rover)).toBeNull()
    expect(scienceIndex(done.rover)).toBe(1)
  })

  it('times the stow in the rules, so Percy always drives on after it', () => {
    expect(first.seconds).toBeCloseTo(first.workSeconds + roverTuning.stowSeconds, 6)
    const stowing = { distance: first.distance, stop: 0, science: 0, working: first.workSeconds + 1 }
    const next = stepRover(stowing, roverTuning.stowSeconds + 10, at(1, 10), true)
    expect(next.rover.distance).toBeGreaterThan(first.distance)
  })

  it('says when Percy will next be at work', () => {
    const start = { distance: 0, stop: 0 }
    const eta = roverScienceEta(start, at(1, 10), true)!
    expect(eta.seconds).toBeCloseTo(first.distance / roverTuning.speed, 0)
    expect(eta.workLeft).toBe(first.workSeconds)
    const working = { distance: first.distance, stop: 0, science: 0, working: 60 }
    expect(roverScienceEta(working, at(1, 10), true)).toEqual({ seconds: 0, workLeft: first.workSeconds - 60 })
    expect(roverScienceEta(start, at(1, 10), false)).toBeNull()
  })

  it('pauses the work overnight like driving', () => {
    const parked = { distance: first.distance, stop: 0, science: 0, working: 10 }
    expect(stepRover(parked, 3600, at(1, 20), true).rover).toBe(parked)
  })

  it('treats stops behind an older save as done', () => {
    expect(scienceIndex({ distance: first.distance + 5, stop: 0 })).toBe(1)
    expect(scienceIndex({ distance: 0, stop: 0 })).toBe(0)
  })

  it('counts the remaining work in the arrival estimate', () => {
    const parked = { distance: first.distance, stop: 0, science: 0, working: first.seconds - 60 }
    const eta = roverArrivalSeconds(parked, at(1, 10), true)!
    expect(eta).toBeCloseTo(60 + (stop1 - first.distance) / roverTuning.speed, 4)
  })
})

describe('suspension', () => {
  const flat = () => 2
  const pose = { x: 10, z: -4, yaw: 0.7 }

  it('sits level on flat ground with every wheel on the plane', () => {
    const sat = roverSuspensionPose(pose, flat)
    expect(sat.position.y).toBeCloseTo(2, 6)
    expect(sat.wheelOffsets).toHaveLength(roverWheels.length)
    for (const offset of sat.wheelOffsets) expect(offset).toBeCloseTo(0, 6)
  })

  it('matches roverGroundPose on a plain slope', () => {
    const slope = (x: number, z: number) => 0.1 * x - 0.05 * z
    const six = roverSuspensionPose(pose, slope)
    const four = roverGroundPose(pose, slope)
    expect(six.position.y).toBeCloseTo(four.position.y, 3)
    const upSix = quatRotate(six.orientation, { x: 0, y: 1, z: 0 })
    const upFour = quatRotate(four.orientation, { x: 0, y: 1, z: 0 })
    expect(upSix.x).toBeCloseTo(upFour.x, 3)
    expect(upSix.z).toBeCloseTo(upFour.z, 3)
  })

  it('lifts the one wheel on a rock and the body only a little', () => {
    const wheel = roverWheels[0]
    const cos = Math.cos(pose.yaw)
    const sin = Math.sin(pose.yaw)
    const wx = pose.x + wheel.x * cos + wheel.z * sin
    const wz = pose.z - wheel.x * sin + wheel.z * cos
    const rock = (x: number, z: number) => (Math.hypot(x - wx, z - wz) < 0.05 ? 0.12 : 0)
    const sat = roverSuspensionPose(pose, flat, rock)
    expect(sat.wheelOffsets[0]).toBeGreaterThan(0.06)
    expect(sat.position.y - 2).toBeLessThan(0.05)
    expect(sat.position.y - 2).toBeGreaterThan(0)
  })

  it('rides a tyre up the edge of a rock along a circle', () => {
    expect(wheelOverRock(-0.1, 0.1, 0.26)).toBeCloseTo(0.1)
    expect(wheelOverRock(0.3, 0.1, 0.26)).toBe(0)
    const near = wheelOverRock(0.05, 0.1, 0.26)
    const far = wheelOverRock(0.15, 0.1, 0.26)
    expect(near).toBeGreaterThan(far)
    expect(near).toBeLessThan(0.1)
  })

  it('steers into corners and runs straight on long legs', () => {
    expect(Math.abs(roverCurvature(roverRoute.cumulative[3] - roverTuning.cornerReach - 1))).toBeLessThan(1e-6)
    let turning = 0
    for (let s = 0; s < stop1; s += 0.5) turning = Math.max(turning, Math.abs(roverCurvature(s)))
    expect(turning).toBeGreaterThan(0.01)
  })
})

describe('daily drive', () => {
  const { open, rough, finishSlack } = roverDailyDrive
  /** A straight test route north from the origin: stop 1 at `first` m, stop 2 at `first + second` m. */
  function straight(first: number, second: number, kinds: readonly ('open' | 'rough')[] = ['open', 'open']) {
    const stops: RoverStopDef[] = [
      { name: 'A', at: null, departAfter: [] },
      { name: 'B', at: [0, first], departAfter: [] },
      { name: 'C', at: [0, first + second], departAfter: null },
    ]
    const points = [{ x: 0, z: 0 }, { x: 0, z: -first }, { x: 0, z: -(first + second) }]
    return buildRoverRoute(points, stops, 0, 0, [], (leg) => roverDailyDrive[kinds[leg]])
  }
  /** A faster rover, so a drive window holds more than a day's limit and the limit can be seen. */
  const fast = { ...roverTuning, speed: roverTuning.speed * 3 }
  const run = (route: ReturnType<typeof straight>, rover: RoverState, dt: number, start: number) =>
    stepRover(rover, dt, start, true, Infinity, route, fast)

  it('sets each leg of the route from its kind, with limits above every leg but the canyon', () => {
    expect(roverRoughLegs).toEqual([2, 6, 9])
    const d = roverRoute.stopDistances
    for (let leg = 0; leg < d.length - 1; leg += 1) {
      const sols = roverLegSols[leg]
      const expected = sols ? (d[leg + 1] - d[leg]) / sols : roverDailyDrive[roverLegKind(leg)]
      expect(roverRoute.daily[leg]).toBeCloseTo(expected, 6)
    }
    // The canyon leg is two sols' drive, so Percy reaches the head while Ginny flies the canyon.
    expect(roverRoute.daily[6]).toBeCloseTo((d[7] - d[6]) / 2, 6)
  })

  it("drives each leg in a sol, the canyon in three and the a'a in two (printed for tuning)", () => {
    // On pace at 0.75 m/s as seen on screen, the drive window ends before the planned
    // daily limit on the two longest legs (docs/percy.md, Daily drive).
    const sols: Record<number, number> = { 6: 3, 9: 2 }
    const d = roverRoute.stopDistances
    const rows: string[] = []
    for (let leg = 0; leg < d.length - 1; leg += 1) {
      // Science behind the stop (and the stop's own onArrival work) counted as done.
      const science = roverRoute.science.filter((site) => site.distance <= d[leg] + 1e-3).length
      let rover: RoverState = { distance: d[leg], stop: leg, science }
      // Without the urgent events: a rescue would stop Percy on the ramp.
      const result = stepRover(rover, 30 * sol, at(1, roverTuning.driveStartHour), true, Infinity, { ...roverRoute, urgent: [] })
      rover = result.rover
      expect(rover.stop).toBe(leg + 1)
      const parks = result.events.filter((event) => event.kind === 'parked').length
      const metres = d[leg + 1] - d[leg]
      const realMinutes = metres / roverTuning.speed / timeTuning.clockRate / 60
      rows.push(`leg ${leg} ${Math.round(metres)} m: ${parks + 1} sol(s), ${realMinutes.toFixed(0)} real min driving`)
      expect(parks + 1, `leg ${leg}`).toBe(sols[leg] ?? 1)
    }
    console.info(`Percy's legs:\n${rows.join('\n')}`)
  })

  it('parks for the sol at the open-ground limit, once, and goes on at the next window', () => {
    const route = straight(2000, 100)
    const start: RoverState = { distance: 0, stop: 0 }
    // Long enough at the test rover's speed to reach the limit before the window closes.
    const day = run(route, start, 6 * hr, at(1, 10))
    expect(day.rover.distance).toBeCloseTo(open, 6)
    expect(day.rover).toMatchObject({ driveSol: 1, driven: open })
    expect(day.events.map((event) => event.kind)).toEqual(['depart', 'parked'])
    expect(roverParkedForSol(day.rover, at(1, 16), route)).toBe(true)
    // The rest of the sol: nothing, and no second notice.
    const later = run(route, day.rover, 1.5 * hr, at(1, 16))
    expect(later.rover).toBe(day.rover)
    expect(later.events).toEqual([])
    // Night: still parked. Next morning it rolls from 09:00.
    expect(run(route, day.rover, 10 * hr, at(1, 18)).rover).toBe(day.rover)
    const morning = run(route, day.rover, 0.2 * hr, at(2, roverTuning.driveStartHour))
    expect(morning.rover.distance).toBeCloseTo(open + 0.2 * hr * fast.speed, 6)
    expect(morning.rover.driveSol).toBe(2)
    expect(roverParkedForSol(morning.rover, at(2, roverTuning.driveStartHour + 0.5), route)).toBe(false)
  })

  it('matches many frame ticks across the limit', () => {
    const route = straight(2000, 100)
    let ticked: RoverState = { distance: open - 5, stop: 0, driveSol: 1, driven: open - 5 }
    let parks = 0
    let t = at(1, 12)
    for (let i = 0; i < 30 * 60; i += 1) {
      const step = run(route, ticked, 1 / 30 * 2, t)
      ticked = step.rover
      parks += step.events.filter((event) => event.kind === 'parked').length
      t += 1 / 15
    }
    expect(ticked.distance).toBeCloseTo(open, 6)
    expect(parks).toBe(1)
  })

  it('uses the rough limit on rough legs, and a long sleep cannot jump it a kilometre', () => {
    const route = straight(100, 5000, ['open', 'rough'])
    const atB: RoverState = { distance: 100, stop: 1 }
    const sleep = run(route, atB, at(1, 23) - at(1, 10), at(1, 10))
    expect(sleep.rover.distance - 100).toBeCloseTo(rough, 6)
    // Two sols and two hours from 10:00 spans three drive windows: three days' drives, three parks.
    const twoSols = run(route, atB, 2 * sol + 2 * hr, at(1, 10))
    expect(twoSols.rover.distance - 100).toBeCloseTo(3 * rough, 6)
    expect(twoSols.events.filter((event) => event.kind === 'parked')).toHaveLength(3)
  })

  it('finishes the leg rather than parking just short of the stop', () => {
    const route = straight(open * (1 + finishSlack * 0.9), 100)
    const result = run(route, { distance: 0, stop: 0 }, sol, at(1, 10))
    expect(result.rover.stop).toBe(1)
    expect(result.events.map((event) => event.kind)).toEqual(['depart', 'arrive'])
  })

  it('starts a fresh day plan when it leaves a stop, even after driving that sol', () => {
    const route = straight(400, 2000)
    // Reached B at 10:00 after driving 400 m that sol, then leaves at once.
    const atB: RoverState = { distance: 400, stop: 1 }
    const leg = run(route, { distance: 0, stop: 0 }, 2 * hr, at(1, 9))
    expect(leg.rover).toMatchObject(atB)
    const off = run(route, leg.rover, 6 * hr, at(1, 11))
    expect(off.rover.distance - 400).toBeCloseTo(open, 6)
  })

  it('parks for the night when the window closes on it mid-leg', () => {
    const route = straight(2000, 100)
    const result = run(route, { distance: 0, stop: 0 }, 0.5 * hr, at(1, roverTuning.driveEndHour - 0.25))
    expect(result.events.map((event) => event.kind)).toEqual(['depart', 'parked'])
    expect(result.rover.distance).toBeCloseTo(0.25 * hr * fast.speed, 6)
  })
})

describe('departure at once', () => {
  const padIds = roverStops[0].departAfter ?? []
  function lastDone(campaign: Campaign, absSeconds: number): Campaign {
    return {
      ...campaign,
      absSeconds,
      missions: campaign.missions.map((state) => (padIds.includes(state.id) ? { ...state, status: 'complete' as const } : state)),
    }
  }

  it('rolls the moment the last departure mission completes inside the drive window', () => {
    for (const hour of [roverTuning.driveStartHour + 0.01, 13, roverTuning.driveEndHour - 0.05]) {
      const next = stepCampaign(lastDone(createCampaign(), at(1, hour)), { dt: 1, drawWatts: 0, roverDistance: 4 })
      expect(next.rover.distance).toBeGreaterThan(0)
    }
  })

  it('waits for the next drive window when it completes outside the window', () => {
    const evening = lastDone(createCampaign(), at(1, roverTuning.driveEndHour + 0.5))
    const night = waitSeconds(evening, at(2, roverTuning.driveStartHour) - evening.absSeconds - 1, 4)
    expect(night.rover.distance).toBe(0)
    const morning = waitSeconds(night, 61, 4)
    expect(morning.rover.distance).toBeGreaterThan(0)
    expect(morning.rover.distance).toBeLessThanOrEqual(60 * roverPaceTuning.timedMaxSpeed / timeTuning.clockRate + 1e-6)
  })
})

describe("Percy's finds", () => {
  const d = roverRoute.stopDistances
  const findsOf = (events: readonly RoverEvent[]) => events.flatMap((event) => (event.kind === 'find' ? [event.id] : []))
  const scienceFrom = (stop: number) => roverRoute.science.filter((site) => site.distance < d[stop] - 1e-3).length

  it('puts each find on its leg', () => {
    const byFind = new Map(
      roverRoute.science.filter((site) => site.find).map((site) => [site.find, site.distance] as const),
    )
    const legOf = (distance: number) => d.findIndex((stop, i) => distance >= stop - 1e-3 && distance < d[i + 1] - 1e-3)
    expect(legOf(byFind.get('pebbles')!)).toBe(1)
    expect(legOf(byFind.get('shore-carbonate')!)).toBe(3)
    expect(legOf(byFind.get('sinter-texture')!)).toBe(7)
    expect(byFind.get('the-tone')).toBe(d[8])
    expect(legOf(byFind.get('tone-summit')!)).toBe(9)
    // On arrival at the crater's lip, so it never holds up the drive there.
    expect(byFind.get('olivine-sand')).toBe(d[3])
    expect(legOf(byFind.get('hematite')!)).toBe(5)
    expect(legOf(byFind.get('opal')!)).toBe(6)
  })

  it('emits every find inside one long step, across parks and nights', () => {
    // Up to the crater's lip, the olivine abrasion there follows on arrival.
    for (const [stop, ids] of [[1, ['pebbles']], [2, ['olivine-sand']], [3, ['olivine-sand', 'shore-carbonate']], [9, ['tone-summit']]] as const) {
      const rover: RoverState = { distance: d[stop], stop, science: scienceFrom(stop) }
      const result = stepRover(rover, 20 * sol, at(1, 20), true, Infinity, { ...roverRoute, urgent: [] })
      expect(result.rover.stop).toBe(stop + 1)
      expect(findsOf(result.events)).toEqual(ids)
      const done = result.events.findIndex((event) => event.kind === 'find')
      expect(result.events[done - 1].kind).toBe('science-done')
    }
  })

  it('hears the tone at Sinter minutes after arriving, day or night, without leaving', () => {
    // Just short of the hot springs on leg 7, its science done.
    const rover: RoverState = { distance: d[8] - 5, stop: 7, science: scienceFrom(8) }
    const arrive = stepRover(rover, 5 / roverTuning.speed + 60, at(1, 12), false)
    expect(arrive.rover.stop).toBe(8)
    // The rest of the same step already works the stop's own science.
    expect(arrive.events.map((event) => event.kind)).toEqual(['arrive', 'science'])
    expect(roverActivity(arrive.rover)?.site.find).toBe('the-tone')
    // Held at Sinter by its missions, at night: the microphone still finishes.
    const heard = stepRover(arrive.rover, roverActivity(arrive.rover)!.site.seconds, at(1, 22), false)
    expect(findsOf(heard.events)).toEqual(['the-tone'])
    expect(heard.rover.distance).toBe(d[8])
    expect(roverActivity(heard.rover)).toBeNull()
    // Only once.
    expect(stepRover(heard.rover, sol, at(2, 1), false).events).toEqual([])
  })

  it('puts a material Percy finds straight into its store, with no sample to fetch', () => {
    const campaign: Campaign = {
      ...createCampaign(),
      absSeconds: at(1, 7),
      rover: { distance: d[2], stop: 2, science: scienceFrom(2) },
      // Hills departure done, so Percy drives the leg to the crater and abrades on the way.
      missions: createCampaign().missions.map((m) => ({ ...m, status: 'complete' as const })),
    }
    const after = waitSeconds(campaign, sol, 1000)
    expect(after.finds).toContain('olivine-sand')
    expect(after.store['olivine-sand']).toBe(1)
    expect(after.messages.some((item) => item.id === 'find-olivine-sand')).toBe(true)
  })

  it('leaves a found material behind when its store is full', () => {
    const campaign: Campaign = {
      ...createCampaign(),
      absSeconds: at(1, 7),
      rover: { distance: d[2], stop: 2, science: scienceFrom(2) },
      missions: createCampaign().missions.map((m) => ({ ...m, status: 'complete' as const })),
      store: { clay: 16 },
    }
    const after = waitSeconds(campaign, sol, 1000)
    expect(after.finds).toContain('olivine-sand')
    expect(after.store).toEqual({ clay: 16 })
  })

  it('records the tone on the campaign over a sleep into the hot springs', () => {
    const campaign: Campaign = {
      ...createCampaign(),
      absSeconds: at(1, 12),
      rover: { distance: d[8] - 20, stop: 7, science: scienceFrom(8) },
      missions: createCampaign().missions.map((m) =>
        ['the-hot-springs', 'the-tone', 'green-sand', 'cracked-ground'].includes(m.id)
          ? m
          : { ...m, status: 'complete' as const },
      ),
    }
    // The drive in, then the stop's own close look: two real minutes of work on the clock.
    const after = waitSeconds(campaign, 3 * 3600, 1000)
    expect(after.rover.stop).toBe(8)
    expect(after.finds).toContain('the-tone')
  })
})

describe('until Percy parks', () => {
  const d = roverRoute.stopDistances
  const scienceFrom = (stop: number) => roverRoute.science.filter((site) => site.distance < d[stop] - 1e-3).length

  it('is null when Percy is held at a stop or at the end', () => {
    const campaign = createCampaign()
    expect(roverParkEtaSeconds(campaign)).toBeNull()
    expect(roverParkEtaSeconds({ ...campaign, rover: { distance: d[10], stop: 10 } })).toBeNull()
  })

  it('times the arrival when the leg fits in the window, and agrees with roverParkedSince', () => {
    // Out on the last leg with 400 m to go, first thing in the morning.
    const from = d[10] - 400
    const start: RoverState = { distance: from, stop: 9, science: roverRoute.science.filter((site) => site.distance < from).length }
    const now = at(1, roverTuning.driveStartHour)
    const campaign = {
      ...createCampaign(),
      absSeconds: now,
      rover: start,
      missions: createCampaign().missions.map((m) => ({ ...m, status: 'complete' as const })),
    }
    const eta = roverParkEtaSeconds(campaign)!
    const next = roverNextPark(start, now, true)!
    // What is left is driven in one window: no park for the sol on the way.
    expect(next.arrives).toBe(true)
    expect(eta).toBeCloseTo(next.seconds, 1)
    const before = stepRover(start, eta - 1, now, true).rover
    expect(roverParkedSince(start, before, now + eta - 1)).toBe(false)
    const after = stepRover(start, eta + 1, now, true).rover
    expect(after.stop).toBe(10)
    expect(roverParkedSince(start, after, now + eta + 1)).toBe(true)
  })

  it('times an arrival at the next stop', () => {
    const rover: RoverState = { distance: 50, stop: 0 }
    const next = roverNextPark(rover, at(1, 10), false)!
    expect(next.arrives).toBe(true)
    expect(next.seconds).toBeCloseTo(roverArrivalSeconds(rover, at(1, 10), false)!, 6)
  })

  it('counts the window closing as parking for the night', () => {
    const start: RoverState = { distance: d[9] + 1, stop: 9, science: scienceFrom(9), driveSol: 1, driven: 1 }
    const now = at(1, roverTuning.driveEndHour - 0.1)
    const eta = roverNextPark(start, now, true)!.seconds
    expect(eta).toBeCloseTo(0.1 * hr, 4)
    const after = stepRover(start, eta + 60, now, true).rover
    expect(roverParkedSince(start, after, now + eta + 60)).toBe(true)
  })

  it('the parked sleep ends with Percy parked', () => {
    let campaign: Campaign = {
      ...createCampaign(),
      absSeconds: at(1, 20),
      rover: { distance: d[9] + 0.01, stop: 9, science: scienceFrom(9) },
      missions: createCampaign().missions.map((m) => ({ ...m, status: 'complete' as const })),
    }
    let run = planSleep(campaign, 'parked', 1000)!
    expect(run).not.toBeNull()
    for (let i = 0; i < 10000; i += 1) {
      const step = sleepStep(campaign, run, 600, 1000)
      campaign = step.campaign
      run = step.run
      if (step.done) break
    }
    // Off at the next drive window; the a'a leg takes two, so it wakes with Percy parked
    // for that night, out on the leg, and a second sleep reaches the foothills.
    expect(campaign.rover.stop).toBe(9)
    expect(campaign.rover.distance).toBeGreaterThan(d[9] + 500)
    expect(clockAt(campaign.absSeconds, timeTuning)).toMatchObject({ sol: 2 })
    expect(clockAt(campaign.absSeconds, timeTuning).hour).toBeCloseTo(roverTuning.driveEndHour, 1)
    const next = planSleep(campaign, 'parked', 1000)!
    const end = sleepStep(campaign, next, next.seconds, 1000)
    expect(end.done).toBe(true)
    expect(end.campaign.rover.stop).toBe(10)
  })
})

describe('mission hold and pace', () => {
  const d = roverRoute.stopDistances
  const scienceFrom = (stop: number) => roverRoute.science.filter((site) => site.distance < d[stop] - 1e-3).length

  it('gives every current mission a hold, and keeps canyon floor missions off the floor', () => {
    const ids = createCampaign().missions.map((mission) => mission.id)
    for (const id of ids) expect(percyHolds[id], id).toBeDefined()
    for (const id of canyonFloorMissions) {
      const hold = holdForMission(id)!
      expect(hold.canyon, id).toMatch(/mouth|rim/)
      expect([6, 7], id).toContain(hold.stop)
    }
    expect(holdForMission('the-canyon-mouth')?.area).toBe('the canyon mouth')
    expect(holdForMission('the-river-layer-by-layer')?.area).toBe('the canyon mouth')
    expect(holdForMission('out-of-the-sun')?.area).toBe('the canyon rim')
    expect(holdForMission('the-dry-waterfall')?.area).toBe('the canyon rim')
  })

  it('holds at the first incomplete chain mission area', () => {
    const fresh = createCampaign()
    expect(currentHold(fresh.missions).area).toBe('the landing pad')
    const padDone = fresh.missions.map((mission) =>
      ['check-on-percy', 'first-hop', 'land-on-the-hill', 'percys-pad', 'lines-in-the-sand'].includes(mission.id)
        ? { ...mission, status: 'complete' as const }
        : mission,
    )
    expect(currentHold(padDone).area).toBe('the flats')
    expect(departureReady(0, padDone, at(1, 10))).toBe(true)
  })

  it('paces by how far Percy is from an at-stop hold', () => {
    expect(roverPaceOf(0, 0)).toBe('pace')
    expect(roverPaceOf(0, 200)).toBe('behind')
    expect(roverPaceOf(200, 0)).toBe('ahead')
    // The crater holds Percy at the rim itself.
    const waiting = drivingMission('the-crater-wall')
    const behind = roverDrivePlan({ distance: d[2], stop: 2 }, waiting, at(1, 10))
    expect(behind.pace).toBe('behind')
    expect(behind.science).toBe('none')
    expect(behind.speed * timeTuning.clockRate).toBeCloseTo(0.95, 6)
    const ahead = roverDrivePlan({ distance: d[3] + 120, stop: 3 }, waiting, at(1, 10))
    expect(ahead.pace).toBe('ahead')
    expect(ahead.science).toBe('more')
    expect(ahead.speed * timeTuning.clockRate).toBeCloseTo(0.45, 6)
  })

  it("drives a timed hold over the mission's expected minutes, within its speed range", () => {
    const now = at(1, 10)
    const rate = timeTuning.clockRate
    const hold = percyHolds['the-black-boulder']
    const holdAt = holdDistance(hold.stop, hold.at!)
    // Just opened, Percy at the start of the leg: the speed that gets there as the minutes run out.
    const fresh = roverDrivePlan({ distance: d[1], stop: 1, science: scienceFrom(1) }, drivingMission('the-black-boulder', now), now)
    expect(fresh.holdAt).toBeCloseTo(holdAt, 6)
    expect(fresh.stopAt).toBeCloseTo(holdAt, 6)
    expect(fresh.canDepart).toBe(true)
    expect(fresh.speed * rate).toBeGreaterThanOrEqual(roverPaceTuning.timedMinSpeed - 1e-9)
    expect(fresh.speed * rate).toBeLessThanOrEqual(roverPaceTuning.timedMaxSpeed + 1e-9)
    // Its minutes long gone: behind, flat out, no ordinary science.
    const time = hold.minutes * 60 * rate
    const late = roverDrivePlan({ distance: d[1], stop: 1, science: scienceFrom(1) }, drivingMission('the-black-boulder', now - 3 * time), now)
    expect(late.pace).toBe('behind')
    expect(late.science).toBe('none')
    expect(late.speed * rate).toBeCloseTo(roverPaceTuning.timedMaxSpeed, 6)
    // A step from the hold with all its minutes left: ahead and slow, and it never drives past the hold.
    const near: RoverState = { distance: holdAt - 2, stop: 1, science: scienceFrom(1) }
    const ahead = roverDrivePlan(near, drivingMission('the-black-boulder', now), now)
    expect(ahead.speed * rate).toBeCloseTo(roverPaceTuning.timedMinSpeed, 6)
    const parked = stepRover(near, sol, now, true, Infinity, roverRoute, roverTuning, timeTuning, ahead)
    expect(parked.rover.distance).toBeCloseTo(holdAt, 6)
    expect(parked.events.map((event) => event.kind)).toContain('held')
  })

  it('keeps one long step and many short frames on the same timed drive', () => {
    const now = at(1, 10)
    const missions = drivingMission('resource-scanner', now)
    const start: RoverState = { distance: holdDistance(0, percyHolds['lines-in-the-sand'].at!), stop: 0, science: 0 }
    const plan = roverDrivePlan(start, missions, now)
    const long = stepRover(start, 3000, now, true, Infinity, roverRoute, roverTuning, timeTuning, plan).rover
    let short: RoverState = start
    for (let t = 0; t < 3000; t += 30) {
      const framePlan = roverDrivePlan(short, missions, now + t)
      short = stepRover(short, 30, now + t, true, Infinity, roverRoute, roverTuning, timeTuning, framePlan).rover
    }
    expect(short.distance).toBeGreaterThan(start.distance)
    expect(short.distance).toBeCloseTo(long.distance, 3)
  })

  function drivingMission(id: string, availableAt: number | null = null) {
    const states = createCampaign().missions
    const index = states.findIndex((state) => state.id === id)
    return states.map((state, i) => ({
      ...state,
      status: i < index ? 'complete' : i === index ? 'available' : 'locked',
      availableAt: i === index ? availableAt : state.availableAt,
    }))
  }

  it.each(['percy-on-the-ramp'])('waits at the photo site for %s even over long sleeps', (id) => {
    const missions = drivingMission(id)
    const hold = percyHolds[id]
    const site = siteById(hold.rendezvous!)!
    const start = { distance: d[hold.stop], stop: hold.stop }
    const now = at(1, 7)
    function drive(rover: RoverState, seconds = 3 * sol, filmed = false) {
      const plan = roverDrivePlan(rover, missions, now, roverRoute, filmed)
      return stepRover(rover, seconds, now, plan.canDepart, Infinity, roverRoute, roverTuning, timeTuning, plan).rover
    }
    expect(roverDrivePlan(start, missions).pace).toBe('behind')
    const result = drive(start)
    const near = roverPose(result)
    // Short of the site, where it waits for the camera, and well inside the picture's radius.
    expect(Math.hypot(near.x - site.x, near.z - site.z)).toBeLessThan(roverTuning.photoWaitMetres + 5)
    expect(result.stuck).toBeUndefined()
    expect(drive(result).distance).toBe(result.distance)
    // Ginny films: it rolls on, slowly enough for several clips, and stands again when she stops.
    const clip = drive(result, 8 * timeTuning.clockRate, true)
    expect(clip.distance - result.distance).toBeGreaterThan(4)
    expect(clip.distance - result.distance).toBeLessThan(roverTuning.photoWaitMetres / 2)
    expect(drive(clip).distance).toBe(clip.distance)
    // However long she films, it gets no farther than the loose rock, and is still there to film.
    const end = drive(clip, 3 * sol, true)
    expect(end.stuck).toBe('stuck-stair')
    expect(Math.hypot(roverPose(end).x - site.x, roverPose(end).z - site.z)).toBeLessThan(10)
    const free = { ...end, stuck: undefined }
    expect(drive(free, 3 * sol, true).distance).toBe(free.distance)
    missions.find((state) => state.id === id)!.status = 'complete'
    // With the clip in, it drives into the loose rock on its own.
    expect(drive(result).stuck).toBe('stuck-stair')
    expect(drive(free).stop).toBe(start.stop + 1)
  })

  it('skips ordinary science when behind, and still takes a find stop', () => {
    const plan = {
      holdAt: d[1],
      area: 'the flats',
      stop: 1,
      missionId: 'black-beads',
      pace: 'behind' as const,
      science: 'none' as const,
      speed: 0.95 / timeTuning.clockRate,
      canDepart: true,
    }
    const skipped = stepRover({ distance: 0, stop: 0 }, 8 * hr, at(1, 7), true, Infinity, roverRoute, roverTuning, timeTuning, plan)
    expect(skipped.events.some((event) => event.kind === 'science')).toBe(false)
    expect(skipped.rover.stop).toBe(1)
    const findPlan = { ...plan, holdAt: d[2], area: 'the hills', stop: 2 }
    const found = stepRover(
      { distance: d[1], stop: 1, science: roverRoute.science.filter((site) => site.distance < d[1] - 1e-3).length },
      20 * sol,
      at(1, 7),
      true,
      Infinity,
      { ...roverRoute, urgent: [] },
      roverTuning,
      timeTuning,
      findPlan,
    )
    expect(found.events.some((event) => event.kind === 'find' && event.id === 'pebbles')).toBe(true)
  })
})

describe('Percy easing to a stop', () => {
  // The last sliver of an ease-out asks for less road than the distance can hold. The drive
  // used to retry it for ever, which froze the game as Percy stopped to open its pad.
  it('always finishes the step, however slow the pace, wherever it is', () => {
    let reads = 0
    // Every turn of the drive loop reads the science list: count them instead of hanging.
    const route = {
      ...roverRoute,
      get science() {
        reads += 1
        if (reads > 5000) throw new Error('the drive loop does not end')
        return roverRoute.science
      },
    }
    const now = (9 / 24) * timeTuning.solSeconds
    for (let share = 0.02; share < 1; share += 0.05) {
      const start = roverRoute.stopDistances[1] * share
      const science = roverRoute.science.filter((site) => site.distance < start).length
      for (let power = 0; power <= 18; power += 0.5) {
        reads = 0
        const pace = 10 ** -power
        const plan = {
          holdAt: roverRoute.stopDistances[1],
          area: 'the flats',
          stop: 0,
          missionId: '',
          pace: 'pace' as const,
          science: 'usual' as const,
          speed: roverTuning.speed * pace,
          speedScale: pace,
          canDepart: true,
        }
        const next = stepRover({ distance: start, stop: 0, science }, timeTuning.clockRate / 60, now, true, Infinity, route, roverTuning, timeTuning, plan)
        expect(next.rover.distance, `pace ${pace} at ${start}`).toBeGreaterThanOrEqual(start)
        expect(next.rover.distance - start).toBeLessThan(0.1)
      }
    }
  })
})
