import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { terrainHeight } from './terrain.ts'
import {
  expireMissions,
  endIsForeseen,
  expiresAt,
  focusedMission,
  initialMissions,
  judgeFrame,
  judgeMissionShot,
  judgeShot,
  hiddenByGround,
  isNight,
  lockReasons,
  shotRadius,
  shotDistance,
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
import { trackForSite } from './siteGround.ts'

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

function lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
  const length = Math.hypot(tx - x, ty - y, tz - z)
  return { x, y, z, dx: (tx - x) / length, dy: (ty - y) / length, dz: (tz - z) / length }
}

/** `back` m south of a site and `agl` up, the onboard camera on it. */
function facing(id: string, agl: number, back = 20): ShutterContext {
  const site = sites[id as keyof typeof sites]
  const ground = terrainHeight(site.x, site.z, terrainTuning)
  return ctx({ x: site.x, z: site.z + back, agl, view: lookAt(site.x, ground + agl, site.z + back, site.x, ground + 0.5, site.z) })
}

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
  purpose: ['science'],
  shots: [{ label: 's', bytes: 1 }],
  insight: 1,
}

describe('parseMissions', () => {
  it('allows steps without a briefing and keeps an objective for the log', () => {
    const [stepsOnly] = parseMissions([{ ...minimal, briefing: undefined }])
    expect(stepsOnly.briefing).toBeUndefined()
    expect(stepsOnly.objective).toBe(minimal.objective)
    expect(parseMissions([{ ...minimal, objective: undefined }])[0].objective).toBe(minimal.briefing)
    expect(() => parseMissions([{ ...minimal, briefing: undefined, objective: undefined }])).toThrow(/objective/)
  })

  it('fills defaults: stop 0, no requirements, ordered, airborne shots', () => {
    const [parsed] = parseMissions([minimal])
    expect(parsed).toMatchObject({ stop: 0, requires: [], upgrades: [], ordered: true })
    expect(parsed.shots[0]).toEqual({ label: 's', bytes: 1, landed: false })
  })

  it('rejects bad content', () => {
    const shot = (extra: object) => [{ ...minimal, shots: [{ label: 's', bytes: 1, ...extra }] }]
    expect(() => parseMissions(shot({ site: 'nowhere', radius: 5 }))).toThrow(/unknown site "nowhere"/)
    expect(() => parseMissions(shot({ site: 'ventifacts', frame: 'none' }))).toThrow(/radius/)
    // A framed picture is judged by what is in it: no zone to stand in.
    expect(() => parseMissions(shot({ site: 'ventifacts' }))).not.toThrow()
    expect(() => parseMissions(shot({ site: 'ventifacts', radius: 5 }))).toThrow(/framed picture has no "radius"/)
    expect(() => parseMissions(shot({ site: 'ventifacts', minRange: 5 }))).toThrow(/close up or whole/)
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
    expect(() => parseMissions(shot({ site: 'rover' }))).not.toThrow()
    // Percy at a place: the radius is where Percy has to be.
    expect(() => parseMissions(shot({ site: 'stair-2', radius: 120, frame: 'rover' }))).not.toThrow()
  })

  it('only counts a roverWorking shot while Percy is at work', () => {
    const shot: ShotDef = { label: 'Arm at work', landed: false, bytes: 10, roverWorking: true }
    expect(judgeShot(shot, ctx())).toMatchObject({ ok: false, reason: 'rover-idle' })
    expect(judgeShot(shot, ctx({ roverWorking: true }))).toEqual({ ok: true })
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, roverWorking: 'yes' }] }])).toThrow(/roverWorking/)
    expect(parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, roverWorking: true }] }])[0].shots[0].roverWorking).toBe(true)
  })

  it('counts minAltitude from the landing site, not from the ground below', () => {
    const [parsed] = parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, minAltitude: 50 }] }])
    const shot = parsed.shots[0]
    expect(shot.minAltitude).toBe(50)
    const at = (agl: number, y: number) => ctx({ agl, view: { x: 0, y, z: 0, dx: 0, dy: -1, dz: 0 } })
    // Low over a high hilltop counts; the same height above a hollow does not.
    expect(judgeShot(shot, at(5, 60))).toEqual({ ok: true })
    expect(judgeShot(shot, at(60, 32))).toEqual({
      ok: false,
      reason: 'too-low',
      message: 'Altitude 32 m. Climb to an altitude of at least 50 m.',
    })
    // With no camera view it falls back to the height above the ground.
    expect(judgeShot(shot, ctx({ agl: 20 }))).toMatchObject({ reason: 'too-low' })
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, landed: true, minAltitude: 50 }] }])).toThrow(/minAltitude/)
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, minAltitude: 0 }] }])).toThrow(/positive/)
  })

  it('can photograph both ways round the butte from its east side, from 50 m up', () => {
    const [south, north] = def('route-bend').shots
    const from = (id: 'route-south' | 'route-north', x: number, z: number, altitude: number) => {
      const site = sites[id]
      const ground = terrainHeight(site.x, site.z, terrainTuning)
      return ctx({ x, z, agl: altitude - terrainHeight(x, z, terrainTuning), view: lookAt(x, altitude, z, site.x, ground, site.z) })
    }
    expect(judgeShot(south, from('route-south', -400, -430, 60))).toEqual({ ok: true })
    expect(judgeShot(north, from('route-north', -455, -690, 60))).toEqual({ ok: true })
    expect(judgeShot(south, from('route-south', -400, -430, 40))).toMatchObject({ reason: 'too-low' })
  })

  it('takes an orLanded picture from the ground or the air', () => {
    const [def] = parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, orLanded: true }] }])
    const shot = def.shots[0]
    expect(judgeShot(shot, ctx())).toEqual({ ok: true })
    expect(judgeShot(shot, ctx({ agl: 0, airborne: false, grounded: true }))).toEqual({ ok: true })
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, landed: true, orLanded: true }] }])).toThrow(/orLanded/)
  })

  it('needs Percy driving for a roverDriving picture', () => {
    const [driving] = parseMissions([
      { ...minimal, shots: [{ label: 'Percy on the way', site: 'rover', frame: 'rover', roverDriving: true, bytes: 1, arrivalStop: 1 }] },
    ])
    const shot = driving.shots[0]
    const percy = { ...rover, y: 1 }
    const at = ctx({ x: rover.x + 10, z: rover.z, agl: 6, rover: percy, view: lookAt(rover.x + 10, 7, rover.z, rover.x, 1, rover.z) })
    expect(judgeShot(shot, at)).toMatchObject({ ok: false, reason: 'rover-idle' })
    expect(judgeShot(shot, { ...at, roverStop: 0 })).toMatchObject({ ok: false, reason: 'rover-idle' })
    expect(judgeShot(shot, { ...at, roverStop: 1 })).toEqual({ ok: true })
    expect(judgeShot(shot, { ...at, roverDriving: true })).toEqual({ ok: true })
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 's', bytes: 1, roverDriving: true }] }])).toThrow(/roverDriving/)
  })

  it('requires both Ginny and Percy at the rendezvous, with Ginny on the ground', () => {
    const [shot] = parseMissions([{ ...minimal, shots: [{ label: 'Meet', site: 'stair-3', radius: 10, landed: true, frame: 'rover', bytes: 1 }] }])[0].shots
    const { x, z } = sites['stair-3']
    const y = terrainHeight(x, z, terrainTuning)
    const at = { ...landedCtx(x + 5, z), rover: { x, y: y + 1, z }, view: lookAt(x + 5, y + 0.4, z, x, y + 1, z) }
    expect(judgeShot(shot, at)).toEqual({ ok: true })
    expect(judgeShot(shot, { ...at, x: x + 12 })).toMatchObject({ reason: 'too-far' })
    expect(judgeShot(shot, { ...at, onPad: true })).toMatchObject({ reason: 'land' })
    expect(judgeShot(shot, { ...at, rover: { x: x + 12, z } })).toMatchObject({ reason: 'rover-idle' })
  })

  it('ships every mission against real sites', () => {
    expect(missions).toHaveLength(46)
    for (const mission of missions) {
      expect(mission.purpose.length, mission.id).toBeGreaterThan(0)
      for (const shot of mission.shots) {
        if (shot.site && shot.site !== 'rover') expect(sites).toHaveProperty(shot.site)
        if (shot.arrive || shot.sample) {
          // Arrivals are landings; the scoop needs a landing, the drill a landing or a low hover.
          expect(shot).toMatchObject({ landed: Boolean(shot.arrive && !shot.check), bytes: 0 })
          continue
        }
        // The rotor wash and the winch leave nothing to send.
        if (shot.work?.kind === 'clear' || shot.work?.kind === 'winch') {
          expect(shot).toMatchObject({ landed: false, bytes: 0 })
          continue
        }
        expect(shot.bytes).toBeGreaterThan(0)
      }
    }
    expect(def('ventifacts').shots.map((shot) => shot.site)).toEqual(['tracks-1', 'tracks-2'])
    expect(def('butte-lookout')).toMatchObject({ stop: 2, requires: ['rounded-pebbles'], upgrades: [] })
    // The float rock is cleared by the rotor wash, then a picture from the ground or the air; the spherules are a sample only.
    expect(def('float-rock')).toMatchObject({ upgrades: [], requires: ['spherule-patch'] })
    expect(def('float-rock').shots).toEqual([
      expect.objectContaining({ work: { kind: 'clear', seconds: 10 } }),
      expect.objectContaining({ orLanded: true, landed: false, reach: 10 }),
    ])
    expect(def('ventifacts').shots[1]).toMatchObject({ minAgl: 20, reach: 70 })
    expect(def('spherule-patch').shots).toEqual([expect.objectContaining({ sample: 'scoop', patch: 'spherule-glass' })])
    expect(def('rounded-pebbles').shots[0]).toMatchObject({ frame: 'patch', patch: 'river-pebbles', reach: 10 })
    expect(def('land-on-pad').shots[0]).toMatchObject({ arrive: true, fromPad: true })
    expect(def('land-on-pad').shots[1]).toMatchObject({ check: 'charge', chargeFraction: 0.8 })
    expect(def('five-metre-hop').shots).toEqual([
      expect.objectContaining({ check: 'reach', reachAgl: 5 }),
      expect.objectContaining({ arrive: true, ground: true }),
    ])
    expect(def('fit-scanner').shots).toEqual([expect.objectContaining({ check: 'install', installId: 'scanner-1' })])
  })
})

describe('availability', () => {
  it('starts everything locked, then offers only Check on Percy at the pad', () => {
    const start = initialMissions(missions)
    expect(start.every((state) => state.status === 'locked' && state.availableAt === null)).toBe(true)
    const { states, unlocked } = refreshAvailability(start, missions, 0, [], 100)
    expect(unlocked.map((mission) => mission.id)).toEqual(['test-flight'])
    expect(states[0]).toEqual({ id: 'test-flight', status: 'available', taken: [], availableAt: 100, availableStop: 0 })
    const again = refreshAvailability(states, missions, 0, [], 200)
    expect(again.states).toBe(states)
    expect(again.unlocked).toEqual([])
  })

  it('opens missions as their requirements complete', () => {
    let states = refreshAvailability(initialMissions(missions), missions, 0, [], 0).states
    states = withStatus(states, 'test-flight', 'complete')
    const next = refreshAvailability(states, missions, 0, [], 50)
    expect(next.unlocked.map((mission) => mission.id)).toEqual(['five-metre-hop'])
    expect(next.states.find((state) => state.id === 'five-metre-hop')?.availableAt).toBe(50)
  })

  it('waits on the rover stop and on owned upgrades', () => {
    const states = initialMissions(missions)
    expect(lockReasons(def('spherule-patch'), states, 0, [])).toEqual([
      { kind: 'stop', stop: 1 },
      { kind: 'mission', id: 'route-bend' },
      { kind: 'upgrade', id: 'scoop-1' },
    ])
    expect(lockReasons(def('spherule-patch'), states, 1, ['scoop-1'])).toEqual([{ kind: 'mission', id: 'route-bend' }])
    expect(lockReasons(def('float-rock'), states, 1, ['scoop-1'])).toEqual([{ kind: 'mission', id: 'spherule-patch' }])
    expect(lockReasons(def('butte-lookout'), states, 0, [])).toEqual([
      { kind: 'stop', stop: 2 },
      { kind: 'mission', id: 'rounded-pebbles' },
    ])
    // Only the current chain mission opens: Check on Percy, not the spherules.
    const atStop = refreshAvailability(states, missions, 1, ['scoop-1'], 0)
    const ids = atStop.unlocked.map((mission) => mission.id)
    expect(ids).toEqual(['test-flight'])
    expect(ids).not.toContain('spherule-patch')
    expect(ids).not.toContain('float-rock')
    expect(ids).not.toContain('butte-lookout')
  })

  it('restores just the first chain offer while keeping an urgent event open', () => {
    const saved = [
      { id: 'test-flight', status: 'complete' },
      { id: 'five-metre-hop', status: 'available' },
      { id: 'percy-on-the-move', status: 'available' },
      { id: 'dust-devil', status: 'available', availableAt: 42 },
    ] as const
    const restored = normalizeMissions(saved, missions)
    expect(restored.filter((state) => state.status === 'available').map((state) => state.id))
      .toEqual(['five-metre-hop', 'dust-devil'])
    expect(restored.find((state) => state.id === 'dust-devil')?.availableAt).toBe(42)
  })

  it('does not send a returning player back to a missed driving photo', () => {
    const restored = normalizeMissions([{ id: 'percy-stair', status: 'expired' }], missions, 8)
    const { states } = refreshAvailability(restored, missions, 8, ['sampler-1'], 100, ['sinter-texture'])
    expect(states.find((state) => state.id === 'percy-stair')?.status).toBe('complete')
    expect(states.filter((state) => state.status === 'available').map((state) => state.id)).toEqual(['sinter-texture'])
  })

  it('surveys shortened in old saves never wait for a shot that no longer exists', () => {
    const restored = (id: string, taken: number[]) =>
      normalizeMissions([{ id, status: 'active', taken }], missions).find((state) => state.id === id)
    expect(restored('ventifacts', [0, 1])).toMatchObject({ status: 'captured', taken: [0, 1] })
    expect(restored('the-tone', [0, 1])).toMatchObject({ status: 'complete' })
    // A mission that is gone drops out of the save.
    expect(restored('island-tops', [0])).toBeUndefined()
    for (const id of ['rounded-pebbles']) {
      // The second of the old two pictures must not count as a scoop.
      expect(restored(id, [0, 1])).toMatchObject({ status: 'active', taken: [0] })
      expect(restored(id, [0, 1, 2])).toMatchObject({ status: 'captured', taken: [0, 1] })
    }
  })

  it('stamps availableAt on an old save that never had it', () => {
    const states = normalizeMissions([{ id: 'first-hop', status: 'available' }], missions)
    expect(states).toHaveLength(missions.length)
    expect(states[2]).toEqual({ id: 'first-hop', status: 'available', taken: [], availableAt: null })
    expect(states[3]).toMatchObject({ id: 'land-on-pad', status: 'locked' })
    // A mission the save never had, which a later one it holds needs, counts as done:
    // an old save on the landing mark has the five-metre hop behind it.
    expect(states[0]).toMatchObject({ id: 'test-flight', status: 'complete' })
    expect(states[1]).toMatchObject({ id: 'five-metre-hop', status: 'complete' })
    expect(normalizeMissions([{ id: 'test-flight', status: 'locked' }], missions)[0].status).toBe('locked')
    const fixed = refreshAvailability(states, missions, 0, [], 9)
    expect(fixed.states[2]?.availableAt).toBe(9)
  })
})

describe('judgeShot', () => {
  const chain: ShotDef = { label: 'Chain crater 1', site: 'pedestal-crater', radius: 20, minAgl: 25, maxAgl: 60, landed: false, bytes: 1 }
  const at = { x: sites['pedestal-crater'].x, z: sites['pedestal-crater'].z }

  it('checks air or ground, then range, then height', () => {
    expect(judgeShot(chain, ctx({ ...at, crashed: true }))).toMatchObject({ ok: false, reason: 'crashed' })
    expect(judgeShot(chain, landedCtx(at.x, at.z))).toMatchObject({ ok: false, reason: 'lift-off' })
    expect(judgeShot(chain, ctx({ x: at.x + 40, z: at.z, agl: 5 }))).toEqual({
      ok: false,
      reason: 'too-far',
      message: expect.stringMatching(/^Pedestal crater is .* away, get within 20 m\.$/),
    })
    expect(judgeShot(chain, ctx({ ...at, agl: 64.6 }))).toEqual({
      ok: false,
      reason: 'too-high',
      message: 'At 65 m. Descend to 60 m or lower.',
    })
    expect(judgeShot(chain, ctx({ ...at, agl: 8.2 }))).toEqual({
      ok: false,
      reason: 'too-low',
      message: 'At 8.2 m. Climb to at least 25 m.',
    })
    expect(judgeShot(chain, ctx({ x: at.x + 19, z: at.z, agl: 25 }))).toEqual({ ok: true })
  })

  it('wants landed shots on the ground and ignores height there', () => {
    const flag = parseMissions([{ ...minimal, shots: [{ label: 's', site: 'spherules', radius: 4, landed: true, bytes: 1 }] }])[0].shots[0]
    const site = sites.spherules
    expect(judgeShot(flag, ctx({ x: site.x, z: site.z, agl: 3 }))).toMatchObject({ reason: 'land' })
    expect(judgeShot(flag, landedCtx(site.x + 5, site.z))).toMatchObject({ reason: 'too-far' })
    expect(judgeShot(flag, landedCtx(site.x + 3, site.z))).toEqual({ ok: true })
  })

  it('never takes a picture for an arrive shot: landing in the circle is the shot', () => {
    const hop = def('first-hop')
    const site = sites['first-hop']
    expect(hop.shots).toEqual([{ label: 'Land on the flat summit', site: 'first-hop', radius: 9, landed: true, arrive: true, bytes: 0 }])
    expect(judgeShot(hop.shots[0], landedCtx(site.x + 1, site.z))).toMatchObject({ reason: 'arrive' })
  })

  it('measures rover shots from wherever the rover is', () => {
    const check = def('test-flight').shots[0]
    const percy = { ...rover, y: 1 }
    const from = (dx: number) =>
      ctx({ x: rover.x + dx, z: rover.z, agl: 0, airborne: false, grounded: true, rover: percy, view: lookAt(rover.x + dx, 1, rover.z, rover.x, 1, rover.z) })
    expect(judgeShot(check, from(10))).toEqual({ ok: true })
    expect(judgeShot(check, from(50))).toMatchObject({ message: 'The rover is 50 m away, get within 40 m.' })
    const moved = { ...from(10), rover: { x: 200, z: 200, y: 1 } }
    expect(judgeShot(check, moved)).toMatchObject({ reason: 'too-far' })
  })

  it('takes Check on Percy from Percy’s deck pad, with no flight', () => {
    // Ginny starts on the ground beside Percy; the first mission is a picture from there, and also counts from the pad.
    const check = def('test-flight').shots[0]
    expect(def('test-flight').shots.every((shot) => shot.fromPad)).toBe(true)
    const percy = { ...rover, y: 1 }
    const onPad = ctx({
      x: rover.x,
      z: rover.z + 0.55,
      agl: 0,
      airborne: false,
      grounded: true,
      onPad: true,
      rover: percy,
      view: lookAt(rover.x, 2.3, rover.z + 0.55, rover.x, 1.2, rover.z - 1),
    })
    expect(judgeShot(check, onPad)).toEqual({ ok: true })
    // Other landed shots still want the ground.
    expect(judgeShot({ ...check, fromPad: undefined }, onPad)).toMatchObject({ reason: 'land' })
  })
})

describe('mission flow', () => {
  const tracks = def('ventifacts')
  const active = (): MissionState[] => withStatus(initialMissions(missions), tracks.id, 'available')
  const stateOf = (states: MissionState[]) => states.find((state) => state.id === tracks.id)!

  it('takes shots on any offered mission without an accept step, never on a locked one', () => {
    const states = recordShot(active(), tracks, 0)
    expect(stateOf(states)).toMatchObject({ status: 'active', taken: [0] })
    const locked = recordShot(initialMissions(missions), tracks, 0)
    expect(stateOf(locked)).toMatchObject({ status: 'locked', taken: [] })
  })

  it('focuses the picked mission, else the one under way, else the first offered', () => {
    let states = withStatus(active(), 'ventifacts', 'available')
    expect(focusedMission(states, missions, null)?.def.id).toBe('ventifacts')
    expect(focusedMission(states, missions, tracks.id)?.def.id).toBe(tracks.id)
    states = recordShot(states, tracks, 0)
    expect(focusedMission(states, missions, null)?.def.id).toBe(tracks.id)
    expect(focusedMission(states, missions, 'float-rock')?.def.id).toBe(tracks.id)
  })

  it('takes ordered shots in order and captures after the last', () => {
    const strict = { ...tracks, ordered: true }
    let states = active()
    expect(openShots(strict, stateOf(states))).toEqual([0])
    const early = judgeMissionShot(strict, stateOf(states), facing('tracks-2', 22))
    expect(early).toMatchObject({ ok: false, message: expect.stringMatching(/^First dark line is/) })
    states = recordShot(states, strict, 0)
    expect(judgeMissionShot(strict, stateOf(states), facing('tracks-2', 22))).toEqual({
      ok: true,
      index: 1,
    })
    states = recordShot(states, tracks, 1)
    expect(stateOf(states)).toMatchObject({ status: 'captured', taken: [0, 1] })
    expect(judgeMissionShot(tracks, stateOf(states), ctx())).toBeNull()
    expect(markComplete(states, tracks.id).find((s) => s.id === tracks.id)?.status).toBe('complete')
  })

  it('lets unordered missions take any open shot', () => {
    const states = active()
    expect(openShots(tracks, stateOf(states))).toEqual([0, 1])
    expect(judgeMissionShot(tracks, stateOf(states), facing('tracks-2', 22))).toEqual({
      ok: true,
      index: 1,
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
    const base = { id: 'x', title: 'X', briefing: 'b', objective: 'o', insight: 1, purpose: ['science'] }
    const parsed = parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'rover', overhead: true }] }])
    expect(parsed[0]?.shots[0]).toMatchObject({ frame: 'rover', overhead: true })
    expect(() => parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, overhead: true }] }])).toThrow(/needs a framed subject/)
    expect(() => parseMissions([{ ...base, shots: [{ label: 'l', bytes: 1, frame: 'flag' }] }])).toThrow(/must be "rover", "site", "dust-devil", "phobos", "earth" or "none"/)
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
    const scoop: ShotDef = { label: 'Scoop', landed: false, bytes: 0, site: site.id, radius: 5, sample: 'scoop' }
    const drill: ShotDef = { ...scoop, sample: 'drill' }
    const here = landedCtx(site.x, site.z)
    expect(judgeShot(scoop, here)).toEqual({ ok: true })
    expect(judgeShot(drill, here)).toMatchObject({ reason: 'need-tool', message: expect.stringMatching(/Needs the drill/) })
    expect(judgeShot(drill, { ...here, tools: ['scoop', 'drill'] })).toEqual({ ok: true })
    expect(judgeShot(scoop, { ...here, freeSlots: 0 })).toMatchObject({ reason: 'hands-full', message: expect.stringMatching(/Hands full: land on Percy's pad/) })
  })

  it('zoom relaxes only photos taken in the air', () => {
    const site = sites['first-hop']
    const photo: ShotDef = { ...air, site: site.id, radius: 10 }
    const y = terrainHeight(site.x, site.z, terrainTuning) + 15
    const from = ctx({ x: site.x + 13, z: site.z, view: { x: site.x + 13, y, z: site.z, dx: -1, dy: 0, dz: 0 } })
    expect(judgeShot(photo, from)).toMatchObject({ reason: 'too-far' })
    expect(judgeShot(photo, { ...from, radiusScale: 1.5 })).toEqual({ ok: true })
    // Past the circle, only when the lens is on it.
    expect(judgeShot(photo, { ...from, view: { ...from.view!, dx: 1 }, radiusScale: 1.5 })).toMatchObject({ reason: 'not-in-frame' })
    expect(shotRadius(photo, 1.5)).toBe(15)
    expect(shotRadius({ ...photo, landed: true }, 1.5)).toBe(10)
    expect(shotRadius({ ...photo, instrument: 'radar' }, 1.5)).toBe(10)
    const landedPhoto: ShotDef = { ...ground, site: site.id, radius: 10 }
    expect(judgeShot(landedPhoto, { ...landedCtx(site.x + 13, site.z), radiusScale: 1.5 })).toMatchObject({ reason: 'too-far' })
  })

  it('parses the new conditions', () => {
    const base = { id: 'x', title: 'X', briefing: 'b', objective: 'o', insight: 1, purpose: ['science'] }
    const site = sites['first-hop'].id
    const parsed = parseMissions([
      {
        ...base,
        sample: { id: 's', name: 'S', result: 'r' },
        shots: [
          { label: 'a', bytes: 1, night: true, light: true },
          { label: 'b', bytes: 1, landed: true, instrument: 'spectrometer' },
          { label: 'c', site, radius: 4, sample: 'drill' },
          { label: 'd', sample: 'drill', anyPatch: true },
          { label: 'e', bytes: 1, maxRange: 10, anyPatch: true },
        ],
      },
    ])
    expect(parsed[0]?.shots[0]).toMatchObject({ night: true, light: true })
    expect(parsed[0]?.shots[1]).toMatchObject({ instrument: 'spectrometer', landed: true })
    expect(parsed[0]?.shots[2]).toMatchObject({ sample: 'drill', bytes: 0 })
    // Any patch of the material: no place of its own, for a sample or a picture.
    expect(parsed[0]?.shots[3]).toMatchObject({ sample: 'drill', patch: 's' })
    expect(parsed[0]?.shots[4]).toMatchObject({ frame: 'patch', patch: 's', reach: 10 })
    const shot = (value: object) => () => parseMissions([{ ...base, sample: { id: 's', name: 'S', result: 'r' }, shots: [value, { label: 'c', site, radius: 4, sample: 'scoop' }] }])
    expect(shot({ label: 'x', site, radius: 4, sample: 'scoop', anyPatch: true })).toThrow(/no "site"/)
    expect(shot({ label: 'x', sample: 'scoop' })).toThrow(/"site" or "anyPatch"/)
    expect(shot({ label: 'x', bytes: 1, landed: true, anyPatch: true })).toThrow(/air photo/)
    // The tool decides how a sample is taken: content does not say.
    expect(() =>
      parseMissions([{ ...base, sample: { id: 's', name: 'S', result: 'r' }, shots: [{ label: 'c', site, radius: 4, landed: true, sample: 'scoop' }] }]),
    ).toThrow(/no "landed"/)
  })
})

describe('framing a site: in the picture, close up or whole', () => {
  const [chain, crater] = parseMissions([
    {
      ...minimal,
      shots: [
        { label: 'Crater', site: 'pedestal-crater', bytes: 1, maxRange: 85 },
        { label: 'All of it', site: 'pedestal-crater', minAgl: 50, overhead: true, whole: true, bytes: 1 },
      ],
    },
  ])[0].shots

  it('counts a site photo from anywhere it is in frame, close up or far enough back, within reach', () => {
    expect(chain).toMatchObject({ frame: 'site' })
    expect(chain.radius).toBeUndefined()
    expect(judgeShot(chain, facing('pedestal-crater', 30, 30))).toEqual({ ok: true })
    // From any side: no zone to stand in.
    const north = ctx({ x: sites['pedestal-crater'].x, z: sites['pedestal-crater'].z - 30, agl: 30 })
    const ground = terrainHeight(sites['pedestal-crater'].x, sites['pedestal-crater'].z, terrainTuning)
    north.view = lookAt(north.x, ground + 30, north.z, sites['pedestal-crater'].x, ground + 0.5, sites['pedestal-crater'].z)
    expect(judgeShot(chain, north)).toEqual({ ok: true })
    // A close-up counts too.
    expect(judgeShot(chain, facing('pedestal-crater', 5, 2))).toEqual({ ok: true })
    // Too far for a thing that size, or looking away: no.
    expect(judgeShot(chain, facing('pedestal-crater', 30, 120))).toMatchObject({ reason: 'too-far' })
    const away = { ...facing('pedestal-crater', 30, 30), view: { ...facing('pedestal-crater', 30, 30).view!, dx: 0, dy: 0, dz: 1 } }
    expect(judgeShot(chain, away)).toMatchObject({ reason: 'not-in-frame' })
  })

  it.each(def('ventifacts').shots)('accepts a photo anywhere along $site, including both ends', (shot) => {
    const points = trackForSite(shot.site!)!
    const a = points[5]
    const b = points[6]
    const between = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    for (const { x, z } of [points[0], between, points[Math.floor(points.length / 2)], points.at(-1)!]) {
      const ground = terrainHeight(x, z, terrainTuning)
      const down = (agl: number) => ctx({ x, z, agl, view: { x, y: ground + agl, z, dx: 0, dy: -1, dz: 0 } })
      expect(shotDistance(shot, down(25))).toBeCloseTo(0)
      expect(judgeShot(shot, down(20))).toEqual({ ok: true })
      expect(judgeShot(shot, down(69.9))).toEqual({ ok: true })
      expect(judgeShot(shot, down(19))).toMatchObject({ reason: 'too-low' })
      expect(judgeShot(shot, down(72))).toMatchObject({ reason: 'too-far' })
      const away = down(25)
      away.view = { ...away.view!, dy: 1 }
      expect(judgeShot(shot, away)).toMatchObject({ reason: 'not-in-frame' })
    }
  })

  it('counts a tilted view of a different stretch when the nearest point is outside the picture', () => {
    const shot = def('ventifacts').shots[0]
    const points = trackForSite(shot.site!)!
    const { x, z } = points[0]
    const aim = points[18]
    const view = lookAt(x, terrainHeight(x, z, terrainTuning) + 22, z, aim.x, terrainHeight(aim.x, aim.z, terrainTuning), aim.z)
    expect(judgeShot(shot, ctx({ x, z, agl: 22, view }))).toEqual({ ok: true })
  })

  it('wants the whole subject when the shot says so', () => {
    expect(crater.whole).toBe(true)
    const above = (agl: number) => facing('pedestal-crater', agl, 0.5)
    expect(judgeShot(crater, above(12))).toMatchObject({ reason: 'too-low' })
    expect(judgeShot(crater, above(40))).toMatchObject({ reason: 'too-low' })
    expect(judgeShot(crater, above(60))).toEqual({ ok: true })
  })

  it('refuses a subject hidden behind the ground', () => {
    const site = sites['pedestal-crater']
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    const subject = { x: site.x, y: ground - 30, z: site.z }
    expect(hiddenByGround({ x: site.x, y: ground - 30, z: site.z + 60 }, subject, 12)).toBe(true)
    expect(hiddenByGround({ x: site.x, y: ground + 200, z: site.z + 60 }, { ...subject, y: ground }, 12)).toBe(false)
  })

  it('lets content turn the framing off', () => {
    const parsed = parseMissions([{ ...minimal, shots: [{ label: 'w', bytes: 1, site: 'pedestal-crater', radius: 10, frame: 'none' }] }])
    expect(parsed[0]?.shots[0]?.frame).toBeUndefined()
    expect(() => parseMissions([{ ...minimal, shots: [{ label: 'w', bytes: 1, whole: true }] }])).toThrow(/needs a framed subject/)
  })
})

describe('expiry', () => {
  const sol = 1000
  const devil = def('dust-devil')

  it('says when it will end only for what keeps to a timetable', () => {
    expect(missions.filter((item) => item.urgent === 'fleeting' && endIsForeseen(item)).map((item) => item.id).sort()).toEqual(['earth-photo', 'phobos-sun'])
  })

  const offered = (at: number, stop = 3): MissionState[] =>
    initialMissions(missions).map((state) =>
      state.id === devil.id ? { ...state, status: 'available', availableAt: at, availableStop: stop } : state,
    )

  it('takes a fleeting event off the board after its short life', () => {
    const states = offered(0)
    const life = expiresAt(devil, states.find((s) => s.id === devil.id)!, sol)!
    expect(life).toBeGreaterThan(0)
    expect(expireMissions(states, missions, 3, life - 1, sol).expired).toEqual([])
    const late = expireMissions(states, missions, 3, life + 1, sol)
    expect(late.expired.map((d) => d.id)).toEqual([devil.id])
    expect(late.states.find((s) => s.id === devil.id)?.status).toBe('expired')
  })

  it('expires a started fleeting event unless every shot is in', () => {
    // One with a second step, so that it can be part way through.
    const longer = { ...devil, shots: [...devil.shots, ...devil.shots] }
    const defs = missions.map((item) => (item.id === devil.id ? longer : item))
    const started = recordShot(offered(0), longer, 0)
    expect(expireMissions(started, defs, 3, 1, sol).expired).toEqual([])
    const life = expiresAt(longer, started.find((s) => s.id === devil.id)!, sol)!
    expect(expireMissions(started, defs, 3, life + 1, sol).expired.map((d) => d.id)).toEqual([devil.id])
    expect(expireMissions(recordShot(started, longer, 1), defs, 3, life + 1, sol).expired).toEqual([])
  })

  it('never expires a chain mission', () => {
    const states = initialMissions(missions).map((state) =>
      state.id === 'ventifacts' ? { ...state, status: 'available' as const, availableAt: 0, availableStop: 0 } : state,
    )
    expect(expireMissions(states, missions, 5, 1e9, sol).expired).toEqual([])
    expect(() => parseMissions([{ ...minimal, required: true }])).toThrow(/purpose/)
    expect(() => parseMissions([{ ...minimal, lifeSols: 1 }])).toThrow(/fleeting/)
  })
})
