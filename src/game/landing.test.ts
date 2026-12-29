import { describe, expect, it } from 'vitest'
import { landingShots, landingTuning as t } from '../config/landing.ts'
import { groundBlast, landingPose, landingShot } from './landing.ts'

const times = Array.from({ length: Math.round((t.end + 1) * 60) }, (_, i) => i / 60)

describe('landing', () => {
  it('runs its events in order', () => {
    const order = [0, t.lowerFrom, t.lowerTo, t.touchdown, t.cut, t.mastFrom, t.mastTo, t.end]
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('brings Percy down without a jump, and never into the ground', () => {
    let last = landingPose(0)
    expect(last.percy).toBeGreaterThan(40)
    for (const time of times.slice(1)) {
      const pose = landingPose(time)
      expect(pose.percy).toBeGreaterThanOrEqual(0)
      expect(pose.percy).toBeLessThanOrEqual(last.percy + 1e-9)
      expect(last.percy - pose.percy).toBeLessThan(0.3)
      expect(Math.abs(pose.stage.y - last.stage.y)).toBeLessThan(0.6)
      last = pose
    }
    expect(landingPose(t.touchdown).percy).toBe(0)
    expect(landingPose(t.touchdown - 1 / 60).percy).toBeLessThan(0.05)
  })

  it('has Percy at the end of the bridles, still and square, at touchdown', () => {
    const pose = landingPose(t.touchdown)
    expect(pose.bridle).toBe(t.bridle.long)
    expect(pose.swing).toBeCloseTo(0)
    expect(pose.turn).toBeCloseTo(0)
    expect(pose.stage.y).toBeCloseTo(t.deck + t.bridle.long)
  })

  it('never stretches the bridles, and lets them go slack before the cut', () => {
    for (const time of times.filter((time) => time < t.cut)) {
      const pose = landingPose(time)
      expect(pose.stage.y - pose.percy - t.deck).toBeLessThanOrEqual(pose.bridle + 1e-9)
    }
    const before = landingPose(t.cut - 0.01)
    expect(before.attached).toBe(true)
    expect(before.stage.y - t.deck).toBeLessThan(before.bridle - 0.3)
    expect(landingPose(t.cut + 0.01).attached).toBe(false)
  })

  it('flies the stage up and well away, with Percy left standing', () => {
    const pose = landingPose(t.end)
    expect(Math.hypot(pose.stage.x, pose.stage.z)).toBeGreaterThan(150)
    expect(pose.stage.y).toBeGreaterThan(40)
    expect(pose).toMatchObject({ percy: 0, mast: 1, lean: t.lean.angle })
    expect(Math.abs(pose.hang)).toBeLessThan(1e-6)
  })

  it('cuts from shot to shot in order, and holds the last', () => {
    expect(landingShot(0)).toEqual({ shot: landingShots[0], share: 0 })
    expect(landingShot(landingShots[0].until).shot).toBe(landingShots[1])
    expect(landingShot(t.end + 50)).toEqual({ shot: landingShots.at(-1), share: 1 })
  })

  it('works the ground harder the lower it is', () => {
    expect(groundBlast(30, 26, 1)).toBe(0)
    expect(groundBlast(5, 26, 1)).toBeGreaterThan(groundBlast(15, 26, 1))
    expect(groundBlast(5, 26, 0)).toBe(0)
  })
})
