import { describe, expect, it } from 'vitest'
import { joyTuning as tuning } from '../config/rover.ts'
import { joyMoves, noJoy, stepJoy, type Joy } from './joy.ts'

const near = { gifted: true, free: true, distance: tuning.greetWithin / 2, dt: 0.1 }
const run = (joy: Joy, now: typeof near, seconds: number) => {
  for (let t = 0; t < seconds; t += now.dt) joy = stepJoy(joy, now)
  return joy
}

describe('Percy glad to see Ginny', () => {
  it('waits for the ending', () => {
    expect(run(noJoy, { ...near, gifted: false }, 5).at).toBeNull()
  })

  it('starts when Ginny comes near, plays once and ends', () => {
    const begun = stepJoy(noJoy, near)
    expect(begun.at).toBe(0)
    expect(run(begun, near, tuning.seconds * 3)).toEqual({ at: null, missed: false })
  })

  it('happens again only after Ginny has been well away', () => {
    const over = run(noJoy, near, tuning.seconds * 2)
    expect(run(over, { ...near, distance: tuning.missedFrom - 5 }, 2).missed).toBe(false)
    const away = stepJoy(over, { ...near, distance: tuning.missedFrom + 5 })
    expect(stepJoy(away, near).at).toBe(0)
  })

  it('waits for Percy to finish what it is doing', () => {
    const busy = stepJoy(noJoy, { ...near, free: false })
    expect(busy.at).toBeNull()
    expect(stepJoy(busy, near).at).toBe(0)
  })

  it('starts and ends at rest', () => {
    for (const at of [null, 0, tuning.seconds]) expect(joyMoves(at)).toEqual({ nod: 0, shake: 0, rock: 0 })
    expect(Math.abs(joyMoves(tuning.seconds - 0.01).rock)).toBeLessThan(0.01)
  })
})
