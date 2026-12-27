import { describe, expect, it } from 'vitest'
import { meteorTuning } from '../config/meteors.ts'
import { timeTuning } from '../config/time.ts'
import { meteorsAt, type Meteor } from './meteors.ts'
import { startSeconds } from './time.ts'

const start = startSeconds(timeTuning)
const at = (realSeconds: number, lingers = 0) => meteorsAt(start + realSeconds * timeTuning.clockRate, lingers)
const step = 0.2

/** Each meteor of so many real minutes, once, with when it was first seen. */
function watch(minutes: number): { t: number; meteor: Meteor }[] {
  const seen: { t: number; meteor: Meteor }[] = []
  for (let t = 0; t < minutes * 60; t += step) {
    for (const meteor of at(t)) if (meteor.age < step) seen.push({ t, meteor })
  }
  return seen
}

const night = watch(240)

describe('meteors', () => {
  it('shows one within about a minute to someone looking up at the sky', () => {
    // The camera's view at 16:9, looking north and 30° up.
    const [tall, wide] = [Math.tan((25 * Math.PI) / 180), (Math.tan((25 * Math.PI) / 180) * 16) / 9]
    const [sin, cos] = [Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)]
    const inView = ({ from, to }: Meteor) => {
      const x = from.x + to.x
      const y = from.y + to.y
      const north = -(from.z + to.z)
      const ahead = north * cos + y * sin
      return ahead > 0 && Math.abs(x / ahead) < wide && Math.abs((y * cos - north * sin) / ahead) < tall
    }
    const times = night.filter(({ meteor }) => inView(meteor)).map(({ t }) => t)
    const gap = (240 * 60) / times.length
    expect(gap).toBeGreaterThan(30)
    expect(gap).toBeLessThan(55)
    // Looking up at any moment, the share of the time one comes within 90 s.
    let lucky = 0
    for (let t = 0; t < 230 * 60; t += 10) if (times.some((time) => time >= t && time < t + 90)) lucky += 1
    expect(lucky / (23 * 60)).toBeGreaterThan(0.85)
  })

  it('crosses the sky downward, above the horizon, at a believable speed', () => {
    const lengths: number[] = []
    for (const { meteor } of night) {
      const { from, to, seconds } = meteor
      expect(Math.hypot(from.x, from.y, from.z)).toBeCloseTo(1)
      expect(Math.min(from.y, to.y)).toBeGreaterThan(0.1)
      const degrees = (Math.acos(from.x * to.x + from.y * to.y + from.z * to.z) * 180) / Math.PI
      lengths.push(degrees)
      expect(degrees / seconds).toBeLessThan(30)
    }
    // One coming nearly straight at Ginny is only a spark, but most draw a streak.
    lengths.sort((a, b) => a - b)
    expect(lengths[lengths.length >> 1]).toBeGreaterThan(4)
    expect(lengths[lengths.length - 1]).toBeLessThan(45)
  })

  it('has a few fireballs among many faint ones', () => {
    const fireballs = night.filter(({ meteor }) => meteor.fireball).length / night.length
    expect(fireballs).toBeGreaterThan(0.05)
    expect(fireballs).toBeLessThan(0.13)
    expect(night.filter(({ meteor }) => meteor.light < 2).length).toBeGreaterThan(night.length / 2)
  })

  it('is the same after a reload, and only its age moves on', () => {
    const { t, meteor } = night[5]
    const [later] = at(t + 0.1)
    expect(at(t)).toEqual(at(t))
    expect({ ...later, age: 0 }).toEqual({ ...meteor, age: 0 })
    expect(later.age).toBeCloseTo(meteor.age + 0.1)
  })

  it('keeps one a while after it goes out, for its trail', () => {
    const { t, meteor } = night[5]
    const gone = t - meteor.age + meteor.seconds + 1
    expect(at(gone).some((each) => each.tint === meteor.tint)).toBe(false)
    expect(at(gone, 2).some((each) => each.tint === meteor.tint)).toBe(true)
  })

  it('starts none before the game does', () => {
    expect(meteorsAt(start - 1000)).toEqual([])
    expect(night.length).toBeGreaterThan((240 * 60) / meteorTuning.everySeconds - 3)
  })
})
