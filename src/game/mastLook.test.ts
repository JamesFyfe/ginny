import { describe, expect, it } from 'vitest'
import { roverMastTuning as tuning } from '../config/rover.ts'
import { mosaicFrame, nodAngle, watchGinny, type GinnyWatch } from './mastLook.ts'

const dt = 1 / 60

function fly(watch: GinnyWatch, seconds: number, step: (t: number) => { landed: boolean; distance: number }, from = 0): boolean {
  let watching = false
  for (let t = dt; t <= seconds; t += dt) watching = watchGinny(watch, { ...step(t), time: from + t, dt })
  return watching
}

const parked = (distance: number): GinnyWatch => ({ until: 0, landed: true, distance, closing: 0 })

describe('watching Ginny', () => {
  it('ignores her parked, and watches her lift off for a while', () => {
    const watch = parked(6)
    expect(fly(watch, 2, () => ({ landed: true, distance: 6 }))).toBe(false)
    expect(fly(watch, 1, () => ({ landed: false, distance: 6 }), 2)).toBe(true)
    expect(fly(watch, tuning.attention.liftoffSeconds + 1, () => ({ landed: false, distance: 6 }), 3)).toBe(false)
  })

  it('watches her come in, but not hover about or leave', () => {
    const away = tuning.attention.eventRange
    const coming: GinnyWatch = { ...parked(away - 1), landed: false }
    expect(fly(coming, 3, (t) => ({ landed: false, distance: away - 1 - t * 3 }))).toBe(true)
    const hovering: GinnyWatch = { ...parked(15), landed: false }
    expect(fly(hovering, 3, () => ({ landed: false, distance: 15 }))).toBe(false)
    const leaving: GinnyWatch = { ...parked(5), landed: false }
    expect(fly(leaving, 3, (t) => ({ landed: false, distance: 5 + t * 3 }))).toBe(false)
  })

  it('does not take a restart for a landing', () => {
    const watch: GinnyWatch = { ...parked(400), landed: false }
    expect(watchGinny(watch, { landed: false, distance: 5, time: 1, dt })).toBe(false)
  })
})

describe('the head', () => {
  it('watches the tool, then steps through every frame', () => {
    expect(mosaicFrame(1)).toBeNull()
    const { watchSeconds, frameSeconds, frames } = tuning.mosaic
    const seen = frames.map((_, i) => mosaicFrame(watchSeconds + (i + 0.5) * frameSeconds))
    expect(seen).toEqual([...frames])
  })

  it('nods once and comes back level', () => {
    expect(nodAngle(0)).toBe(0)
    expect(nodAngle(tuning.nod.seconds / 2)).toBeCloseTo(tuning.nod.angle)
    expect(nodAngle(tuning.nod.seconds)).toBe(0)
  })
})
