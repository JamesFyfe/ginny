import { describe, expect, it } from 'vitest'
import { bridlePoints, deployTuning as d, landingShots, landingTuning as t } from '../config/landing.ts'
import { deployPose, groundBlast, landingPose, landingShot } from './landing.ts'

const times = Array.from({ length: Math.round((t.end + 1) * 60) }, (_, i) => i / 60)

describe('landing', () => {
  it('runs its events in order', () => {
    const order = [0, t.lowerFrom, t.lowerTo, t.touchdown, t.cut, t.mastFrom, t.mastTo, t.deploy, d.swingFrom, d.swingTo, d.legsTo, d.drop, d.armFrom, d.driveFrom, d.driveTo, d.cameraTo, t.end]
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

  it('plugs the cable in at the middle of the three bridles', () => {
    for (const end of ['percy', 'stage'] as const) {
      const cable = bridlePoints.cable[end]
      const points = bridlePoints[end]
      // The same distance in from each side of the triangle they make.
      const inset = points.map((a, i) => {
        const b = points[(i + 1) % 3]
        return Math.abs((b.x - a.x) * (cable.z - a.z) - (b.z - a.z) * (cable.x - a.x)) / Math.hypot(b.x - a.x, b.z - a.z)
      })
      expect(Math.max(...inset) - Math.min(...inset)).toBeLessThan(0.05)
    }
  })

  it('keeps the bridles taut all the way to the cut', () => {
    for (const time of times.filter((time) => time < t.cut)) {
      const pose = landingPose(time)
      expect(pose.attached).toBe(true)
      expect(pose.stage.y - pose.percy - t.deck).toBeCloseTo(pose.bridle)
    }
    expect(landingPose(t.cut + 0.01).attached).toBe(false)
  })

  it('flies the stage up and well away, with Percy left standing', () => {
    const pose = landingPose(t.end)
    expect(Math.hypot(pose.stage.x, pose.stage.z)).toBeGreaterThan(90)
    expect(pose.stage.y).toBeGreaterThan(30)
    expect(pose).toMatchObject({ percy: 0, mast: 1, lean: t.lean.angle })
    expect(Math.abs(pose.hang)).toBeLessThan(1e-6)
  })

  it('cuts from shot to shot in order, and holds the last', () => {
    expect(landingShot(0)).toEqual({ shot: landingShots[0], share: 0 })
    expect(landingShot(landingShots[0].until).shot).toBe(landingShots[1])
    expect(landingShot(t.end + 50)).toEqual({ shot: landingShots.at(-1), share: 1 })
  })

  it('sets Ginny down upright before Percy moves off', () => {
    expect(deployPose(t.deploy)).toEqual({ arm: 0, held: true, fingers: 0, wrist: 0, fallen: 0, fold: 1, blades: 1, ahead: d.ahead, toGame: 0 })
    expect(deployPose(d.drop - 1e-6)).toMatchObject({ arm: 1, held: true, fallen: 0, fold: 0 })
    expect(deployPose(d.driveFrom)).toMatchObject({ held: false, fallen: 1, ahead: d.ahead })
  })

  it('swings Ginny clear of the ground and of the belly', () => {
    const { hinge, gap } = d
    // Her solar panel's edges and her body's underside, in her own frame (metres).
    const outline = [[0.21, 0.56], [-0.21, 0.56], [0.1, 0.13], [-0.1, 0.13]]
    for (const time of times.filter((time) => time < d.drop)) {
      const turn = (1 - deployPose(time).arm) * (Math.PI / 2)
      for (const [x, y] of outline) {
        const height = hinge.y + (x - hinge.x) * Math.sin(turn) + (y + gap - hinge.y) * Math.cos(turn)
        expect(height).toBeGreaterThan(0.05)
        expect(height).toBeLessThan(hinge.y)
      }
    }
  })

  it('leaves everything where the game starts', () => {
    expect(deployPose(t.end)).toEqual({ arm: 0, held: false, fingers: 0, wrist: 1, fallen: 1, fold: 0, blades: 0, ahead: 0, toGame: 1 })
  })

  it('works the ground harder the lower it is', () => {
    expect(groundBlast(30, 26, 1)).toBe(0)
    expect(groundBlast(5, 26, 1)).toBeGreaterThan(groundBlast(15, 26, 1))
    expect(groundBlast(5, 26, 0)).toBe(0)
  })
})
