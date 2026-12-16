import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import {
  focusedMission,
  initialMissions,
  judgeFrame,
  judgeMissionShot,
  judgeShot,
  isNight,
  lockReasons,
  shotRadius,
  markComplete,
  missionById,
  missions,
  normalizeMissions,
  openShots,
  parseMissions,
  recordShot,
  refreshAvailability,
  type MissionDef,
  type MissionState,
  type ShotDef,
  type ShutterContext,
} from './mission.ts'

const rover = { x: -2, z: -3 }

function ctx(overrides: Partial<ShutterContext> = {}): ShutterContext {
  return {
    x: 0,
    z: 0,
    yaw: 0,
    agl: 20,
    airborne: true,
    grounded: false,
    crashed: false,
    rover,
    ...overrides,
  }
}

const landedCtx = (x: number, z: number) => ctx({ x, z, agl: 0, airborne: false, grounded: true })

function def(id: string): MissionDef {
  const found = missionById(missions, id)
  if (!found) throw new Error(`no mission ${id}`)
  return found
}

function withStatus(states: MissionState[], id: string, status: MissionState['status']): MissionState[] {
  return states.map((state) => (state.id === id ? { ...state, status, availableAt: state.availableAt ?? 0 } : state))
}

const minimal = {
  id: 'm',
  title: 'M',
  briefing: 'b',
  objective: 'o',
  shots: [{ label: 's', bytes: 1 }],
  insight: 1,
  bonusInsight: 1,
  bonusSols: 1,
}

describe('parseMissions', () => {
  it('fills defaults: stop 0, no requirements, ordered, airborne shots', () => {
    const [parsed] = parseMissions([minimal])
    expect(parsed).toMatchObject({ stop: 0, requires: [], upgrades: [], ordered: true })
    expect(parsed.shots[0]).toEqual({ label: 's', bytes: 1, landed: false })
  })

  it('rejects bad content', () => {
    const shot = (extra: object) => [{ ...minimal, shots: [{ label: 's', bytes: 1, ...extra }] }]
    expect(() => parseMissions(shot({ site: 'nowhere', radius: 5 }))).toThrow(/unknown site "nowhere"/)
    expect(() => parseMissions(shot({ site: 'ventifacts' }))).toThrow(/radius/)
    expect(() => parseMissions(shot({ radius: 5 }))).toThrow(/needs a "site"/)
    expect(() => parseMissions(shot({ landed: true, minAgl: 2 }))).toThrow(/landed shot/)
    expect(() => parseMissions(shot({ minAgl: 10, maxAgl: 5 }))).toThrow(/minAgl/)
    const arrive = (extra: object) => [{ ...minimal, shots: [{ label: 's', arrive: true, ...extra }] }]
    expect(() => parseMissions(arrive({}))).toThrow(/needs a "site"/)
    expect(() => parseMissions(arrive({ site: 'first-hop', radius: 5, bytes: 10 }))).toThrow(/no file/)
    expect(() => parseMissions(arrive({ site: 'first-hop', radius: 5 }))).not.toThrow()
    expect(() => parseMissions([{ ...minimal, shots: [] }])).toThrow(/shots/)
    expect(() => parseMissions([{ ...minimal, requires: ['ghost'] }])).toThrow(/unknown mission "ghost"/)
    expect(() => parseMissions([minimal, minimal])).toThrow(/duplicate/)
    expect(() => parseMissions(shot({ site: 'rover', radius: 25 }))).not.toThrow()
  })

  it('only counts a roverWorking shot while Percy is at work', () => {
    const shot: ShotDef = { label: 'Arm at work', landed: false, bytes: 10, roverWorking: true }
    expect(judgeShot(shot, ctx())).toMatchObject({ ok: false, reason: 'rover-idle' })
    expect(judgeShot(shot, ctx({ roverWorking: true }))).toEqual({ ok: true })
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, roverWorking: 'yes' }] }])).toThrow(/roverWorking/)
    expect(parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, roverWorking: true }] }])[0].shots[0].roverWorking).toBe(true)
  })

  it('ships every mission against real sites', () => {
    expect(missions).toHaveLength(47)
    for (const mission of missions) {
      for (const shot of mission.shots) {
        if (shot.site && shot.site !== 'rover') expect(sites).toHaveProperty(shot.site)
        if (shot.arrive || shot.sample) {
          expect(shot).toMatchObject({ landed: true, bytes: 0 })
          continue
        }
        expect(shot.bytes).toBeGreaterThan(0)
      }
    }
    expect(def('dust-devil-tracks').shots.map((shot) => shot.site)).toEqual(['tracks-1', 'tracks-2', 'tracks-3'])
    expect(def('secondary-chain')).toMatchObject({
      stop: 1,
      requires: ['spherule-patch'],
      upgrades: ['antenna-1'],
    })
    expect(def('float-rock').upgrades).toEqual(['battery-1'])
    expect(def('secondary-chain').briefing).toMatch(/Quarry/)
  })
})

describe('availability', () => {
  it('starts everything locked, then offers only the test flight at the pad', () => {
    const start = initialMissions(missions)
    expect(start.every((state) => state.status === 'locked' && state.availableAt === null)).toBe(true)
    const { states, unlocked } = refreshAvailability(start, missions, 0, [], 100)
    expect(unlocked.map((mission) => mission.id)).toEqual(['test-flight'])
    expect(states[0]).toEqual({ id: 'test-flight', status: 'available', taken: [], availableAt: 100 })
    const again = refreshAvailability(states, missions, 0, [], 200)
    expect(again.states).toBe(states)
    expect(again.unlocked).toEqual([])
  })

  it('opens missions as their requirements complete', () => {
    let states = refreshAvailability(initialMissions(missions), missions, 0, [], 0).states
    states = withStatus(states, 'test-flight', 'complete')
    const next = refreshAvailability(states, missions, 0, [], 50)
    expect(next.unlocked.map((mission) => mission.id)).toEqual(['first-hop', 'rover-portrait'])
    expect(next.states.find((state) => state.id === 'first-hop')?.availableAt).toBe(50)
  })

  it('waits on the rover stop and on owned upgrades', () => {
    const states = initialMissions(missions)
    expect(lockReasons(def('spherule-patch'), states, 0, [])).toEqual([{ kind: 'stop', stop: 1 }])
    expect(lockReasons(def('spherule-patch'), states, 1, [])).toEqual([])
    expect(lockReasons(def('float-rock'), states, 1, [])).toEqual([{ kind: 'upgrade', id: 'battery-1' }])
    expect(lockReasons(def('float-rock'), states, 1, ['battery-1'])).toEqual([])
    expect(lockReasons(def('secondary-chain'), states, 0, [])).toEqual([
      { kind: 'stop', stop: 1 },
      { kind: 'mission', id: 'spherule-patch' },
      { kind: 'upgrade', id: 'antenna-1' },
    ])
    const atStop = refreshAvailability(states, missions, 1, ['battery-1'], 0)
    const ids = atStop.unlocked.map((mission) => mission.id)
    expect(ids).toEqual(expect.arrayContaining(['spherule-patch', 'pedestal-crater', 'float-rock']))
    expect(ids).not.toContain('secondary-chain')
  })

  it('stamps availableAt on an old save that never had it', () => {
    const states = normalizeMissions([{ id: 'test-flight', status: 'complete' }], missions)
    expect(states).toHaveLength(missions.length)
    expect(states[0]).toEqual({ id: 'test-flight', status: 'complete', taken: [], availableAt: null })
    expect(states[1]).toMatchObject({ id: 'first-hop', status: 'locked' })
    const fixed = refreshAvailability(states, missions, 0, [], 9)
    expect(fixed.states[0]?.availableAt).toBe(9)
  })
})

describe('judgeShot', () => {
  const chain: ShotDef = { label: 'Chain crater 1', site: 'chain-1', radius: 20, minAgl: 25, maxAgl: 60, landed: false, bytes: 1 }
  const at = { x: sites['chain-1'].x, z: sites['chain-1'].z }

  it('checks air or ground, then range, then height', () => {
    expect(judgeShot(chain, ctx({ ...at, crashed: true }))).toMatchObject({ ok: false, reason: 'crashed' })
    expect(judgeShot(chain, landedCtx(at.x, at.z))).toMatchObject({ ok: false, reason: 'lift-off' })
    expect(judgeShot(chain, ctx({ x: at.x + 40, z: at.z, agl: 5 }))).toEqual({
      ok: false,
      reason: 'too-far',
      message: 'Chain crater 1 is 40 m away, get within 20 m.',
    })
    expect(judgeShot(chain, ctx({ ...at, agl: 64.6 }))).toEqual({
      ok: false,
      reason: 'too-high',
      message: 'Too high: 65 m, stay under 60 m.',
    })
    expect(judgeShot(chain, ctx({ ...at, agl: 8.2 }))).toEqual({
      ok: false,
      reason: 'too-low',
      message: 'Too low: 8.2 m, climb to 25 m.',
    })
    expect(judgeShot(chain, ctx({ x: at.x + 19, z: at.z, agl: 25 }))).toEqual({ ok: true })
  })

  it('wants landed shots on the ground and ignores height there', () => {
    const flag = def('spherule-patch').shots[0]
    const site = sites.spherules
    expect(judgeShot(flag, ctx({ x: site.x, z: site.z, agl: 3 }))).toMatchObject({ reason: 'land' })
    expect(judgeShot(flag, landedCtx(site.x + 5, site.z))).toMatchObject({ reason: 'too-far' })
    expect(judgeShot(flag, landedCtx(site.x + 3, site.z))).toEqual({ ok: true })
  })

  it('never takes a picture for an arrive shot: landing in the circle is the shot', () => {
    const hop = def('first-hop')
    const site = sites['first-hop']
    expect(hop.shots).toEqual([{ label: 'Land on the mark', site: 'first-hop', radius: 5, landed: true, arrive: true, bytes: 0 }])
    expect(judgeShot(hop.shots[0], landedCtx(site.x + 1, site.z))).toMatchObject({ reason: 'arrive' })
  })

  it('measures rover shots from wherever the rover is', () => {
    const portrait = def('rover-portrait').shots[0]
    expect(judgeShot(portrait, ctx({ x: rover.x + 10, z: rover.z, agl: 20 }))).toEqual({ ok: true })
    expect(judgeShot(portrait, ctx({ x: rover.x + 30, z: rover.z, agl: 20 }))).toMatchObject({
      message: 'The rover is 30 m away, get within 25 m.',
    })
    const moved = ctx({ x: rover.x + 10, z: rover.z, agl: 20, rover: { x: 200, z: 200 } })
    expect(judgeShot(portrait, moved)).toMatchObject({ reason: 'too-far' })
  })
})

describe('mission flow', () => {
  const tracks = def('dust-devil-tracks')
  const active = (): MissionState[] => withStatus(initialMissions(missions), tracks.id, 'available')
  const stateOf = (states: MissionState[]) => states.find((state) => state.id === tracks.id)!

  it('takes shots on any offered mission without an accept step, never on a locked one', () => {
    const states = recordShot(active(), tracks, 0)
    expect(stateOf(states)).toMatchObject({ status: 'active', taken: [0] })
    const locked = recordShot(initialMissions(missions), tracks, 0)
    expect(stateOf(locked)).toMatchObject({ status: 'locked', taken: [] })
  })

  it('focuses the picked mission, else the one under way, else the first offered', () => {
    let states = withStatus(active(), 'rover-portrait', 'available')
    expect(focusedMission(states, missions, null)?.def.id).toBe('rover-portrait')
    expect(focusedMission(states, missions, tracks.id)?.def.id).toBe(tracks.id)
    states = recordShot(states, tracks, 0)
    expect(focusedMission(states, missions, null)?.def.id).toBe(tracks.id)
    expect(focusedMission(states, missions, 'float-rock')?.def.id).toBe(tracks.id)
  })

  it('takes ordered shots in order and captures after the last', () => {
    let states = active()
    expect(openShots(tracks, stateOf(states))).toEqual([0])
    const second = sites['tracks-2']
    const early = judgeMissionShot(tracks, stateOf(states), ctx({ x: second.x, z: second.z, agl: 30 }))
    expect(early).toMatchObject({ ok: false, reason: 'too-far', message: expect.stringMatching(/^Tracks 1 is/) })
    states = recordShot(states, tracks, 0)
    expect(judgeMissionShot(tracks, stateOf(states), ctx({ x: second.x, z: second.z, agl: 30 }))).toEqual({
      ok: true,
      index: 1,
    })
    states = recordShot(states, tracks, 1)
    expect(stateOf(states).status).toBe('active')
    states = recordShot(states, tracks, 2)
    expect(stateOf(states)).toMatchObject({ status: 'captured', taken: [0, 1, 2] })
    expect(judgeMissionShot(tracks, stateOf(states), ctx())).toBeNull()
    expect(markComplete(states, tracks.id).find((s) => s.id === tracks.id)?.status).toBe('complete')
  })

  it('lets unordered missions take any open shot', () => {
    const loose = { ...tracks, ordered: false }
    const states = active()
    expect(openShots(loose, stateOf(states))).toEqual([0, 1, 2])
    const third = sites['tracks-3']
    expect(judgeMissionShot(loose, stateOf(states), ctx({ x: third.x, z: third.z, agl: 30 }))).toEqual({
      ok: true,
      index: 2,
    })
  })
})

describe('framing', () => {
  const shot: ShotDef = { label: 'Rover from above', landed: false, frame: 'rover', overhead: true, bytes: 1 }
  const above = { x: rover.x, z: rover.z, y: 1 }
  const down = { x: rover.x, y: 15, z: rover.z, dx: 0, dy: -1, dz: 0 }

  it('passes with the rover under a camera looking straight down', () => {
    expect(judgeFrame(shot, ctx({ rover: above, view: down }))).toEqual({ ok: true })
  })

  it('refuses when the camera looks away from the rover', () => {
    const level = { ...down, dx: 1, dy: 0, dz: 0 }
    expect(judgeFrame(shot, ctx({ rover: above, view: level }))).toMatchObject({ reason: 'not-in-frame' })
    expect(judgeFrame(shot, ctx({ rover: above }))).toMatchObject({ reason: 'not-in-frame' })
  })

  it('refuses a shallow, side-on view when overhead is asked for, but not otherwise', () => {
    const from = { x: rover.x + 40, y: 11, z: rover.z }
    const length = Math.hypot(40, 10)
    const view = { ...from, dx: -40 / length, dy: -10 / length, dz: 0 }
    expect(judgeFrame(shot, ctx({ rover: above, view }))).toMatchObject({ reason: 'not-overhead' })
    expect(judgeFrame({ ...shot, overhead: false }, ctx({ rover: above, view }))).toEqual({ ok: true })
  })

  it('parses frame and overhead, and rejects overhead without a frame', () => {
    const base = { id: 'x', title: 'X', briefing: 'b', objective: 'o', insight: 1, bonusInsight: 0, bonusSols: 1 }
    const parsed = parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'rover', overhead: true }] }])
    expect(parsed[0]?.shots[0]).toMatchObject({ frame: 'rover', overhead: true })
    expect(() => parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, overhead: true }] }])).toThrow(/needs a "frame"/)
    expect(() => parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'flag' }] }])).toThrow(/can only be/)
  })

})

describe('shot conditions: night, light, instruments, samples, zoom', () => {
  const air: ShotDef = { label: 'Air', landed: false, bytes: 1 }
  const ground: ShotDef = { label: 'Ground', landed: true, bytes: 1 }
  const night = -0.1
  const day = 0.5

  it('night needs the sun at or below the horizon', () => {
    const shot = { ...air, night: true }
    expect(judgeShot(shot, ctx({ sunElevation: day }))).toMatchObject({ ok: false, reason: 'need-night' })
    expect(judgeShot(shot, ctx())).toMatchObject({ ok: false, reason: 'need-night' })
    expect(judgeShot(shot, ctx({ sunElevation: night }))).toEqual({ ok: true })
    expect(judgeShot(shot, ctx({ sunElevation: 0 }))).toEqual({ ok: true })
    expect(isNight(0)).toBe(true)
    expect(isNight(undefined)).toBe(false)
  })

  it('an ordinary photo is still allowed at night without the light', () => {
    expect(judgeShot(air, ctx({ sunElevation: night, lightOn: false }))).toEqual({ ok: true })
  })

  it('light needs the landing light on', () => {
    const shot = { ...air, night: true, light: true }
    expect(judgeShot(shot, ctx({ sunElevation: night }))).toMatchObject({ ok: false, reason: 'need-light' })
    expect(judgeShot(shot, ctx({ sunElevation: night, lightOn: true }))).toEqual({ ok: true })
  })

  it('a spectrometer reading is landed and needs the spectrometer', () => {
    const shot: ShotDef = { ...ground, instrument: 'spectrometer' }
    const down = ctx({ agl: 0, airborne: false, grounded: true })
    expect(judgeShot(shot, down)).toMatchObject({ ok: false, reason: 'need-instrument', message: expect.stringMatching(/spectrometer/) })
    expect(judgeShot(shot, { ...down, instruments: ['spectrometer'] })).toEqual({ ok: true })
    expect(judgeShot(shot, ctx({ instruments: ['spectrometer'] }))).toMatchObject({ reason: 'land', message: expect.stringMatching(/This reading/) })
  })

  it('a radar pass is flown and needs the radar', () => {
    const shot: ShotDef = { ...air, instrument: 'radar', maxAgl: 10 }
    expect(judgeShot(shot, ctx({ agl: 5, instruments: ['spectrometer'] }))).toMatchObject({ reason: 'need-instrument', message: expect.stringMatching(/ground radar/) })
    expect(judgeShot(shot, ctx({ agl: 5, instruments: ['radar'] }))).toEqual({ ok: true })
    expect(judgeShot(shot, ctx({ agl: 0, airborne: false, grounded: true, instruments: ['radar'] }))).toMatchObject({ reason: 'lift-off' })
  })

  it('samples: scoop by default, drill with the tool, refused with full hands', () => {
    const site = sites['first-hop']
    const scoop: ShotDef = { label: 'Scoop', landed: true, bytes: 0, site: site.id, radius: 5, sample: 'scoop' }
    const drill: ShotDef = { ...scoop, sample: 'drill' }
    const here = landedCtx(site.x, site.z)
    expect(judgeShot(scoop, here)).toEqual({ ok: true })
    expect(judgeShot(drill, here)).toMatchObject({ reason: 'need-tool', message: expect.stringMatching(/Needs the drill/) })
    expect(judgeShot(drill, { ...here, tools: ['scoop', 'drill'] })).toEqual({ ok: true })
    expect(judgeShot(scoop, { ...here, freeSlots: 0 })).toMatchObject({ reason: 'hands-full', message: expect.stringMatching(/Hands full: hand the sample to Percy first/) })
  })

  it('Camera II zoom relaxes only photos taken in the air', () => {
    const site = sites['first-hop']
    const photo: ShotDef = { ...air, site: site.id, radius: 10 }
    const from = ctx({ x: site.x + 13, z: site.z })
    expect(judgeShot(photo, from)).toMatchObject({ reason: 'too-far' })
    expect(judgeShot(photo, { ...from, radiusScale: 1.5 })).toEqual({ ok: true })
    expect(shotRadius(photo, 1.5)).toBe(15)
    expect(shotRadius({ ...photo, landed: true }, 1.5)).toBe(10)
    expect(shotRadius({ ...photo, instrument: 'radar' }, 1.5)).toBe(10)
    const landedPhoto: ShotDef = { ...ground, site: site.id, radius: 10 }
    expect(judgeShot(landedPhoto, { ...landedCtx(site.x + 13, site.z), radiusScale: 1.5 })).toMatchObject({ reason: 'too-far' })
  })

  it('parses the new conditions', () => {
    const base = { id: 'x', title: 'X', briefing: 'b', objective: 'o', insight: 1, bonusInsight: 0, bonusSols: 1 }
    const site = sites['first-hop'].id
    const parsed = parseMissions([
      {
        ...base,
        sample: { id: 's', name: 'S', hours: 2, result: 'r' },
        shots: [
          { label: 'a', bytes: 1, night: true, light: true },
          { label: 'b', bytes: 1, landed: true, instrument: 'spectrometer' },
          { label: 'c', site, radius: 4, landed: true, sample: 'drill' },
        ],
      },
    ])
    expect(parsed[0]?.shots[0]).toMatchObject({ night: true, light: true })
    expect(parsed[0]?.shots[1]).toMatchObject({ instrument: 'spectrometer', landed: true })
    expect(parsed[0]?.shots[2]).toMatchObject({ sample: 'drill', bytes: 0 })
    expect(() => parseMissions([{ ...base, sample: { id: 's', name: 'S', hours: 6, result: 'r' }, shots: [{ label: 'c', site, radius: 4, landed: true, sample: 'scoop' }] }])).toThrow(/1–4/)
    expect(() => parseMissions([{ ...base, shots: [{ label: 'c', site, radius: 4, sample: 'scoop' }] }])).toThrow(/landed/)
  })
})
