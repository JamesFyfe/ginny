import { describe, expect, it } from 'vitest'
import { siteById, sites } from '../config/sites.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { winchRules } from '../config/winch.ts'
import { winchReadout } from '../scene/readoutWinch.ts'
import { saveFromCampaign } from '../state/save.ts'
import { hang } from '../test/work.ts'
import {
  campaignFromSave,
  cloneCampaign,
  createCampaign,
  darkWakeSeconds,
  planSleep,
  sleepStep,
  stepCampaign,
  waitSeconds,
  type Campaign,
} from './campaign.ts'
import { rimHeight } from './loadGround.ts'
import { missionById, missions, type MissionState } from './mission.ts'
import { roverPose } from './rover.ts'
import { sleepOffers } from './sleep.ts'
import { terrainHeight } from './terrain.ts'
import { startSeconds, sunAt } from './time.ts'
import { toneBearings } from './toneBearings.ts'
import { cargoWanted, hoopOf, loadingCargo, nightEnds, placedFor, waitsFor } from './winch.ts'

const hour = 3600 * (timeTuning.solSeconds / 86400)
/** Sol 1 at an hour of the day. */
const at = (h: number) => startSeconds(timeTuning) - (startSeconds(timeTuning) % timeTuning.solSeconds) + timeTuning.solSeconds + h * hour

/** The board with one mission open, some of its steps done, and the winch and light fitted. */
function on(id: string, more: Partial<Campaign> = {}, taken: number[] = []): Campaign {
  const index = missions.findIndex((def) => def.id === id)
  const states = createCampaign().missions.map((state, i): MissionState => {
    const def = missions[i]
    if (def.id === id) return { ...state, status: taken.length > 0 ? 'active' : 'available', taken, availableAt: 0 }
    return i < index && !def.urgent ? { ...state, status: 'complete', taken: def.shots.map((_, k) => k), availableAt: 0 } : { ...state, status: 'locked', taken: [] }
  })
  const base = createCampaign()
  const stop = missionById(missions, id)!.stop
  return { ...base, absSeconds: at(13), owned: ['scoop-1', 'winch-1', 'light-1'], missions: states, rover: { ...base.rover, stop }, focus: id, ...more }
}

const state = (campaign: Campaign, id: string) => campaign.missions.find((item) => item.id === id)!

function pad(campaign: Campaign, seconds: number, rotorSpeed = 0): Campaign {
  let next = campaign
  for (let t = 0; t < seconds; t += 0.1) {
    next = stepCampaign(next, { dt: 0.1, drawWatts: 0, roverDistance: 4, grounded: true, onPad: true, rotorSpeed })
  }
  return next
}

const ground = (id: string) => {
  const { x, z } = siteById(id)!
  return { x, y: terrainHeight(x, z, terrainTuning), z, resting: true }
}
const below = (id: string, depth: number) => {
  const { x, z } = siteById(id)!
  return { x, y: rimHeight(x, z, terrainTuning) - depth, z }
}

describe('loading on the pad', () => {
  it('Percy hangs the cargo on after a few seconds with the rotors stopped', () => {
    const start = on('a-way-up')
    expect(loadingCargo(start)).toBe(true)
    expect(pad(start, winchRules.loadSeconds - 0.5).cargo ?? null).toBeNull()
    expect(pad(start, 6, 0.5).cargo ?? null).toBeNull()
    // Both markers at once.
    expect(pad(start, 6).cargo).toEqual({ kind: 'marker', missionId: 'a-way-up', left: 2 })
  })

  it('hangs nothing without the winch, or for a mission that needs none', () => {
    expect(cargoWanted(on('a-way-up', { owned: [] }))).toBeNull()
    expect(cargoWanted(on('the-cave-in'))).toBeNull()
  })

  it('has another when a rewind or an odd save lost it, only as many as are still to set', () => {
    expect(cargoWanted(on('a-way-up', {}, [0]))).toEqual({ kind: 'marker', missionId: 'a-way-up', left: 1 })
    expect(cargoWanted(on('three-ears'))?.left).toBe(3)
  })
})

describe('setting cargo down', () => {
  const loaded = pad(on('a-way-up'), 6)

  it('unhooks after a second standing still in the circle, and leaves the lighter rest on the hook', () => {
    expect(state(hang(loaded, ground('stair-2'), 0.6), 'a-way-up').taken).toEqual([])
    const one = hang(loaded, ground('stair-2'), 1.3)
    expect(state(one, 'a-way-up').taken).toEqual([0])
    expect(one.cargo?.left).toBe(1)
    expect(one.placed).toMatchObject([{ kind: 'marker', missionId: 'a-way-up', index: 0, x: sites['stair-2'].x }])
    const two = hang(one, ground('stair-3'), 1.3)
    expect(state(two, 'a-way-up').status).toBe('complete')
    expect(two.cargo ?? null).toBeNull()
    // Markers stay for good.
    expect(two.placed).toHaveLength(2)
  })

  it('does not unhook in the air, outside, moving, or from under her as she lands', () => {
    const spot = ground('stair-2')
    for (const wrong of [
      { ...spot, resting: false },
      { ...spot, x: spot.x + 9 },
      { ...spot, speed: 1 },
      { ...spot, length: 0.5 },
    ]) {
      const after = hang(loaded, wrong, 3)
      expect(state(after, 'a-way-up').taken).toEqual([])
      expect(after.cargo?.left).toBe(2)
    }
  })
})

describe('the station out overnight', () => {
  const set = hang(pad(on('a-night-in-the-canyon'), 6), ground('frost-floor'), 1.3)

  it('waits for the morning after, awake or asleep, by day or night', () => {
    expect(state(set, 'a-night-in-the-canyon').taken).toEqual([0])
    expect(waitsFor(set)).toBe('morning')
    const evening = waitSeconds(set, 8 * hour, 200)
    expect(state(evening, 'a-night-in-the-canyon').taken).toEqual([0])
    expect(state(waitSeconds(evening, 12 * hour, 200), 'a-night-in-the-canyon').taken).toEqual([0, 1])
    // Set at two in the morning, that night will do; at six, it takes the next one.
    expect(nightEnds({ at: at(2) }) - at(2)).toBeLessThan(6 * hour)
    expect(nightEnds({ at: at(6) }) - at(6)).toBeGreaterThan(20 * hour)
  })

  it('offers a sleep until morning at any hour, and that sleep finishes the step', () => {
    const parked = { roverDistance: 800, craft: { x: 835, z: -1743 } }
    expect(sleepOffers(set, parked).map((offer) => offer.goal)).toContain('sunrise')
    // With the picture of Earth still to take, the evening would wake her for it.
    let next = { ...set, missions: set.missions.map((item) => (item.id === 'a-picture-of-home' ? { ...item, status: 'complete' as const } : item)) }
    let run = planSleep(next, 'sunrise', 800)!
    for (let i = 0; i < 500; i += 1) {
      const step = sleepStep(next, run, 600, 800)
      next = step.campaign
      run = step.run
      if (step.done) break
    }
    expect(state(next, 'a-night-in-the-canyon').taken).toEqual([0, 1])
  })

  it('is hooked again by bringing the hook to its ring, and goes back to Percy', () => {
    const morning = waitSeconds(set, 20 * hour, 200)
    const standing = placedFor(morning, 'a-night-in-the-canyon', 'station')!
    const hoop = hoopOf(standing)
    // Too far to one side, too high, or landed with the hook wound in: nothing.
    for (const wrong of [{ ...hoop, x: hoop.x + 3 }, { ...hoop, y: hoop.y + 3 }, { ...hoop, length: 0.1 }]) {
      expect(hang(morning, wrong, 2).placed).toHaveLength(1)
    }
    const hooked = hang(morning, hoop, 1)
    expect(hooked.cargo).toEqual({ kind: 'station', missionId: 'a-night-in-the-canyon', left: 1 })
    expect(hooked.placed).toEqual([])
    const percy = roverPose(hooked.rover)
    const home = stepCampaign(hooked, {
      dt: 0.1, drawWatts: 0, roverDistance: 4, grounded: true, onPad: true, rotorSpeed: 0, craft: { x: percy.x, z: percy.z, agl: 0 },
    })
    expect(state(home, 'a-night-in-the-canyon').status).toBe('complete')
    expect(pad(home, 0.5).cargo ?? null).toBeNull()
  })

  it('an older save halfway through, with no station out, is given one and goes on', () => {
    const old = on('a-night-in-the-canyon', {}, [0])
    const again = hang(pad(old, 6), ground('frost-floor'), 1.3)
    expect(placedFor(again, 'a-night-in-the-canyon', 'station')).toMatchObject({ index: 0 })
    expect(state(waitSeconds(again, 24 * hour, 200), 'a-night-in-the-canyon').taken).toEqual([0, 1])
    // Even further along there is a way on: one from Percy counts as fetched.
    expect(state(pad(on('a-night-in-the-canyon', {}, [0, 1]), 6), 'a-night-in-the-canyon').taken).toContain(2)
  })
})

describe('the probe', () => {
  const night = { absSeconds: at(23), lightOn: true }
  const loaded = pad(on('warm-skylights', night), 6)
  const inside = below('first-light', 2)

  it('counts its seconds hanging in the opening, one opening after the other', () => {
    const seconds = 8
    expect(state(hang(loaded, inside, seconds - 1), 'warm-skylights').taken).toEqual([])
    const first = hang(loaded, inside, seconds + 0.5)
    expect(state(first, 'warm-skylights').taken).toEqual([0])
    // The same probe does both.
    expect(first.cargo?.kind).toBe('probe')
    expect(state(hang(first, below('middle-eye', 2), seconds + 0.5), 'warm-skylights').taken).toEqual([0, 1])
  })

  it('a short slip pauses the count; a long one or the wall starts it again', () => {
    const half = hang(loaded, inside, 5)
    const above = below('first-light', -1)
    expect(state(hang(hang(half, above, 1), inside, 4), 'warm-skylights').taken).toEqual([0])
    expect(state(hang(hang(half, above, 3), inside, 4), 'warm-skylights').taken).toEqual([])
    expect(state(hang(hang(half, { ...inside, wall: true }, 0.2), inside, 4), 'warm-skylights').taken).toEqual([])
  })

  it('needs the dark and the light on', () => {
    expect(state(hang({ ...loaded, absSeconds: at(13) }, inside, 10), 'warm-skylights').taken).toEqual([])
    expect(state(hang({ ...loaded, lightOn: false }, inside, 10), 'warm-skylights').taken).toEqual([])
  })

  it('by day a sleep until dark is offered, once the probe hangs, and wakes just after sunset', () => {
    const parked = { roverDistance: 4, onPad: true }
    const day = on('warm-skylights')
    expect(sleepOffers(day, parked)).toEqual([])
    const ready = pad(day, 6)
    expect(sleepOffers(ready, parked)[0]).toMatchObject({ goal: 'dark', action: 'Sleep until dark' })
    const wait = darkWakeSeconds(ready.absSeconds)!
    expect(sunAt(ready.absSeconds + wait, timeTuning).elevation).toBeLessThan(0)
    expect(sunAt(ready.absSeconds + wait - 900, timeTuning).elevation).toBeGreaterThan(0)
    expect(planSleep(ready, 'dark', 4)?.seconds).toBe(wait)
    expect(waitsFor({ ...ready, absSeconds: at(23) })).toBeNull()
    expect(waitsFor(on('the-cave-in'))).toBeNull()
  })
})

describe('three ears', () => {
  it('draws three bearings that cross on the volcano once all three stand', () => {
    let next = pad(on('three-ears'), 6)
    for (const id of ['ear-1', 'ear-2', 'ear-3']) {
      expect(toneBearings(next.placed)).toBeNull()
      next = hang(next, ground(id), 1.3)
    }
    expect(state(next, 'three-ears').status).toBe('complete')
    const lines = toneBearings(next.placed)!
    expect(lines).toHaveLength(3)
    const vent = sites['summit-vent']
    for (const { from, to } of lines) {
      const off = ((to.x - from.x) * (vent.z - from.z) - (to.z - from.z) * (vent.x - from.x)) / Math.hypot(to.x - from.x, to.z - from.z)
      expect(Math.abs(off)).toBeLessThan(1)
      expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(Math.hypot(vent.x - from.x, vent.z - from.z))
    }
  })
})

describe('snapshots', () => {
  it('a copy keeps what hangs, what stands and how far a job is, apart from the original', () => {
    const one = hang(hang(pad(on('a-way-up'), 6), ground('stair-2'), 1.3), ground('stair-3'), 0.5)
    const copy = cloneCampaign(one)
    expect(copy.cargo).toEqual(one.cargo)
    expect(copy.placed).toEqual(one.placed)
    expect(copy.work).toEqual(one.work)
    expect(copy.placed).not.toBe(one.placed)
    // Going on from the original leaves the copy as it was: a crash goes back to it.
    hang(one, ground('stair-3'), 1)
    expect(copy.placed).toHaveLength(1)
    expect(state(hang(copy, ground('stair-3'), 1.3), 'a-way-up').status).toBe('complete')
  })
})

describe('older saves', () => {
  /** Through a save and back, as a build from before the winch wrote it. */
  const reload = (campaign: Campaign) => {
    const { work: _work, surveys: _surveys, cargo: _cargo, placed: _placed, ...old } = saveFromCampaign(campaign)
    return campaignFromSave(old as ReturnType<typeof saveFromCampaign>)
  }

  it('get the microphones first when the next mission was not started, and skip them when it was', () => {
    const past = (taken: number[]) => {
      const saved = on('through-the-lava', {}, taken)
      return reload({ ...saved, missions: saved.missions.filter((item) => item.id !== 'three-ears') })
    }
    expect(state(past([]), 'three-ears').status).toBe('available')
    expect(state(past([]), 'through-the-lava').status).toBe('locked')
    expect(state(past([0]), 'three-ears').status).toBe('complete')
    expect(state(past([0]), 'through-the-lava').taken).toEqual([0])
  })

  it('part way through a changed mission keep what was done and can finish it', () => {
    const loaded = reload(on('a-way-up', {}, [0]))
    expect(state(loaded, 'a-way-up').taken).toEqual([0])
    const done = hang(pad(loaded, 6), ground('stair-3'), 1.3)
    expect(state(done, 'a-way-up').status).toBe('complete')
  })
})

describe('the board', () => {
  const stair = missionById(missions, 'a-way-up')!
  const hud = { winch: null, onPad: false, rotor: 0, airborne: false, craftX: 0, craftZ: 0 }
  const spot = ground('stair-2')
  const winch = { ...spot, resting: false, length: 5, speed: 0.1, wall: false, height: 2.1, cargo: null }

  it('says what is left to do', () => {
    const empty = on('a-way-up')
    const loaded = pad(empty, 6)
    const flying = { ...hud, airborne: true, craftX: spot.x, craftZ: spot.z }
    const says = (more: object, live = loaded) => winchReadout(stair, 0, { ...flying, ...more }, live)?.text
    expect(winchReadout(stair, 0, hud, empty)?.text).toBe("Load at Percy's pad")
    expect(says({ winch: { ...winch, x: spot.x + 200 } })).toBe('200 m')
    expect(says({ winch })).toBe('2.1 m to go, hold B')
    expect(says({ winch: { ...winch, height: 15 } })).toBe('Descend 8.0 m, hold B')
    expect(says({ winch: { ...winch, height: 0, resting: true, speed: 0 } })).toBe('Hold still')
    expect(says({}, { ...loaded, owned: [] })).toBe('Needs the winch')
  })

  it('counts the probe down and waits for the morning', () => {
    const tube = missionById(missions, 'warm-skylights')!
    const loaded = hang(pad(on('warm-skylights', { absSeconds: at(23), lightOn: true }), 6), below('first-light', 2), 3)
    const inside = { ...winch, ...below('first-light', 2) }
    expect(winchReadout(tube, 0, { ...hud, airborne: true, winch: inside }, loaded)).toMatchObject({ text: 'Hold still 5 s', good: true })
    const frost = missionById(missions, 'a-night-in-the-canyon')!
    const out = hang(pad(on('a-night-in-the-canyon'), 6), ground('frost-floor'), 1.3)
    expect(winchReadout(frost, 1, hud, out)?.text).toBe('Wait for morning')
    const hook = { ...winch, x: sites['frost-floor'].x, z: sites['frost-floor'].z }
    expect(winchReadout(frost, 2, { ...hud, airborne: true, winch: hook }, out)?.text).toBe('Hook it · hold B')
  })
})
