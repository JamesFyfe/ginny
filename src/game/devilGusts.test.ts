/** The gusts round the dust devil (src/game/gusts.ts), and where its leaning column is. */
import { describe, expect, it } from 'vitest'
import { timeTuning } from '../config/time.ts'
import { dustDevilTuning } from '../config/urgent.ts'
import { gustTuning } from '../config/wind.ts'
import { devilAirAt, devilLean, dustDevilAt, insideDustDevil, type DevilAir } from './dustDevil.ts'
import { gustAt } from './gusts.ts'
import { missionById, missions, type MissionState } from './mission.ts'
import { startSeconds } from './time.ts'

const start = startSeconds(timeTuning)
const at = (seconds: number) => start + seconds * timeTuning.clockRate
const life = (missionById(missions, dustDevilTuning.mission)!.lifeSols! * timeTuning.solSeconds) / timeTuning.clockRate
const { after, near } = gustTuning.devil

/** The gust `t` real seconds into the game, `distance` metres from a devil that formed at `formed`. */
function gust(t: number, formed: number, distance: number) {
  const age = t - formed
  const devil: DevilAir | null = age < 0 || age > life + after + gustTuning.seconds.max ? null : { age, life, distance }
  return gustAt(at(t), null, devil)
}

function begins(from: number, to: number, formed: number, distance: number): number[] {
  const found: number[] = []
  for (let t = from, before = false; t < to; t += 0.1) {
    const now = gust(t, formed, distance) != null
    if (now && !before) found.push(t)
    before = now
  }
  return found
}

describe('gusts round the dust devil', () => {
  // In a quiet stretch, before the first spell.
  const formed = 60

  it('come several times as often as in a gusty spell while it is there, and more often near it', () => {
    const close = begins(formed, formed + life, formed, near.full)
    const far = begins(formed, formed + life, formed, near.gone + 200)
    expect(life / close.length).toBeLessThan(gustTuning.everySeconds / 3)
    expect(close.length).toBeGreaterThan(far.length * 1.7)
    expect(life / far.length).toBeLessThan(gustTuning.everySeconds / 1.5)
  })

  it('leave the air clear between them', () => {
    const times = begins(formed, formed + life, formed, 0)
    for (let i = 1; i < times.length; i += 1) {
      expect(gust(times[i] - 0.15, formed, 0)).toBeNull()
      expect(times[i] - times[i - 1]).toBeGreaterThan(8)
    }
  })

  it('blow harder near it, and die away after it breaks up', () => {
    const most = (from: number, to: number, distance: number) => {
      let best = 0
      for (let t = from; t < to; t += 0.1) best = Math.max(best, gust(t, formed, distance)?.strength ?? 0)
      return best
    }
    expect(most(formed, formed + life, 0)).toBeGreaterThan(most(formed, formed + life, near.gone) * 1.3)
    expect(most(formed, formed + life, 0)).toBeLessThanOrEqual(1)
    expect(most(formed + life + after / 2, formed + life + after, 0)).toBeGreaterThan(0)
    expect(most(formed + life + after / 2, formed + life + after, 0)).toBeLessThan(0.8)
    expect(most(formed + life + after, formed + life + after + 60, 0)).toBe(0)
  })

  it('never jump, wherever in a gusty spell it forms or breaks up', () => {
    const spell = gustTuning.firstSpell - 180
    for (let shift = 0; shift < 60; shift += 5) {
      for (const born of [spell + shift, spell + shift - life - after]) {
        for (const edge of [born, born + life, born + life + after]) {
          let last = gust(edge - 20, born, 0)
          for (let t = edge - 20; t < edge + 40; t += 0.1) {
            const now = gust(t, born, 0)
            expect(Math.abs((now?.strength ?? 0) - (last?.strength ?? 0))).toBeLessThan(0.15)
            // One gust blows one way from start to end.
            if (now && last) expect(now.fromDeg).toBeCloseTo(last.fromDeg, 6)
            last = now
          }
        }
      }
    }
  })
})

describe('the air of the dust devil', () => {
  const states = missions.map((def) => ({ id: def.id, status: def.id === dustDevilTuning.mission ? 'available' : 'locked', taken: [], availableAt: def.id === dustDevilTuning.mission ? 1000 : null })) as MissionState[]
  const when = (age: number) => 1000 + age * timeTuning.clockRate

  it('starts as it forms, follows it, and outlasts it by a while', () => {
    expect(devilAirAt(states, when(-1), { x: 0, z: 0 })).toBeNull()
    const devil = dustDevilAt(states, when(100))!
    expect(devilAirAt(states, when(100), { x: devil.x + 30, z: devil.z })!.distance).toBeCloseTo(30)
    expect(dustDevilAt(states, when(life + 30))).toBeNull()
    expect(devilAirAt(states, when(life + 30), devil)).not.toBeNull()
    expect(devilAirAt(states, when(life + after + 30), devil)).toBeNull()
  })

  it('tears Ginny apart in the column where it leans, not over its foot', () => {
    const devil = { ...dustDevilAt(states, when(100))!, x: 0, z: 0 }
    const up = 200
    const lean = devilLean(devil, up)
    expect(Math.hypot(lean.x, lean.z)).toBeGreaterThan(dustDevilTuning.coreRadius)
    expect(insideDustDevil(devil, lean.x, lean.z, up)).toBe(true)
    expect(insideDustDevil(devil, 0, 0, up)).toBe(false)
    expect(insideDustDevil(devil, 0, 0, 5)).toBe(true)
  })
})
