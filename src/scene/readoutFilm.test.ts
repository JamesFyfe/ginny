import { afterEach, describe, expect, it } from 'vitest'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { createCampaign, type Campaign } from '../game/campaign.ts'
import { missionById, missions, type ShutterContext } from '../game/mission.ts'
import { nextCrossing } from '../game/phobosSun.ts'
import { filmFrom } from '../test/work.ts'
import { useFlightHud, type HudState } from './hud.ts'
import { clockText, filmHint, filmReadout } from './readoutFilm.ts'
import { useRecording } from './recording.ts'

const def = missionById(missions, 'phobos-crosses-the-sun')!
const crossing = nextCrossing(0)!

function before(seconds: number): Campaign {
  const fresh = createCampaign()
  const absSeconds = crossing.start - seconds
  return {
    ...fresh,
    absSeconds,
    missions: fresh.missions.map((state) =>
      state.id === def.id ? { ...state, status: 'available', availableAt: crossing.start - phobosSunTuning.lead } : { ...state, status: 'locked' },
    ),
  }
}

function hudOf(ctx: ShutterContext, more: Partial<HudState> = {}): HudState {
  const { x, z, agl, airborne, grounded } = ctx
  return { ...useFlightHud.getState(), craftX: x, craftZ: z, agl, airborne, grounded, crashed: false, cameraMode: 'drone', view: ctx.view ?? null, ...more }
}

describe('what the board and the viewfinder say of a clip', () => {
  afterEach(() => useRecording.setState({ on: false, seconds: 0 }))

  it('takes the player through filming Phobos, one thing at a time', () => {
    const early = before(1800)
    const ctx = filmFrom(early, def.shots[0])
    expect(filmReadout(def, 0, hudOf({ ...ctx, grounded: false, airborne: true }), early)?.text).toBe('Land')
    expect(filmReadout(def, 0, hudOf(ctx, { cameraMode: 'chase' }), early)?.text).toBe('C')
    const down = { ...ctx.view!, dx: 0, dy: -1, dz: 0 }
    expect(filmReadout(def, 0, hudOf(ctx, { view: down }), early)?.text).toBe('Aim at the sun')
    expect(filmHint(early, hudOf(ctx, { view: down }))?.text).toMatch(/^Point the camera at the sun\. Phobos in \d:\d\d\.$/)
    expect(filmReadout(def, 0, hudOf(ctx), early)?.text).toMatch(/^Phobos in 1:\d\d$/)
    expect(filmHint(early, hudOf(ctx))?.text).toMatch(/^Wait for Phobos: 1:\d\d$/)
    const now = { ...early, absSeconds: crossing.middle }
    const there = hudOf(filmFrom(now, def.shots[0]))
    expect(filmReadout(def, 0, there, now)).toEqual({ text: 'V', good: true })
    expect(filmHint(now, there)?.text).toMatch(/^V to film/)
    useRecording.setState({ on: true })
    const held = { ...now, work: { 'phobos-crosses-the-sun/0': 3.24 } }
    expect(filmReadout(def, 0, there, held)).toEqual({ text: '3.2 / 6 s', good: true })
    expect(filmHint(held, there)?.text).toBe('Held 3.2 / 6 s')
  })

  it('leaves the viewfinder alone in flight, with the crossing still far off', () => {
    const early = before(1800)
    const ctx = filmFrom(early, def.shots[0])
    expect(filmHint(early, hudOf({ ...ctx, grounded: false, airborne: true }))).toBeNull()
  })

  it('counts the take in minutes and seconds', () => {
    expect([0, 7.9, 65].map(clockText)).toEqual(['0:00', '0:07', '1:05'])
  })
})
