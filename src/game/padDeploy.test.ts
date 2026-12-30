import { describe, expect, it } from 'vitest'
import { padDeployTuning } from '../config/rover.ts'
import { createCampaign } from './campaign.ts'
import { initialPadDeploy, initialPadHold, padDeployPhases, padHoldsRover, padOpen, padReturning, padUnlocked, stepPadDeploy, stepPadHold, type PadDeploy, type PadHold } from './padDeploy.ts'

function run(deploy: PadDeploy, distance: number, seconds: number, overPad = false): PadDeploy {
  let d = deploy
  for (let t = 0; t < seconds; t += 1 / 60) d = stepPadDeploy(d, { distance, overPad, dt: 1 / 60 })
  return d
}

/** Straight up from the pad, so the distance is all height. */
const up = (y: number) => ({ x: 0, y, z: 0 })
const at = (distance: number) => ({ distance, position: up(distance), touching: false })

describe("Percy's deck pad deploy", () => {
  it('starts open with Ginny near or on it, folded away with her far off', () => {
    expect(padOpen(initialPadDeploy({ distance: 0, overPad: true }))).toBe(true)
    expect(padOpen(initialPadDeploy({ distance: 10, overPad: false }))).toBe(true)
    expect(initialPadDeploy({ distance: 500, overPad: false }).share).toBe(0)
  })

  it('opens as she comes within range, in time for her to land flying flat out', () => {
    let d = initialPadDeploy({ distance: 500, overPad: false })
    d = run(d, padDeployTuning.deployRadius - 1, 0.5)
    expect(d.share).toBeGreaterThan(0)
    expect(padOpen(d)).toBe(false)
    d = run(d, 10, padDeployTuning.deploySeconds)
    expect(padOpen(d)).toBe(true)
    expect(padDeployTuning.deployRadius).toBe(10)
    expect(padDeployTuning.stowRadius).toBe(20)
  })

  it('keeps doing what it was doing between the two radii, and folds away past the far one', () => {
    const between = (padDeployTuning.deployRadius + padDeployTuning.stowRadius) / 2
    let d = run(initialPadDeploy({ distance: 0, overPad: true }), between, 10)
    expect(padOpen(d)).toBe(true)
    d = run(d, padDeployTuning.stowRadius + 1, padDeployTuning.stowSeconds + 0.1)
    expect(d.share).toBe(0)
    d = run(d, between, 10)
    expect(d.share).toBe(0)
  })

  it('does not stop Percy on takeoff, only after she leaves 10 m and comes back within 8 m', () => {
    const open = initialPadDeploy({ distance: 0, overPad: true })
    let hold: PadHold = initialPadHold(0, true, up(0))
    hold = stepPadHold(hold, { ...at(2), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { ...at(8), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { ...at(padDeployTuning.holdLeaveRadius + 1), grounded: false, deploy: open })
    expect(hold.farthest).toBe(padDeployTuning.holdLeaveRadius + 1)
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { ...at(9), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { ...at(padDeployTuning.holdReturnRadius), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(true)
    hold = stepPadHold(hold, { ...at(8), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(true)
    hold = stepPadHold(hold, { ...at(0.2), grounded: true, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { ...at(2), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold({ farthest: 50, from: up(0), flown: 50, holding: true }, { ...at(padDeployTuning.stowRadius), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
  })

  it('holds for her sooner when she turns back before going far, at half the way she went', () => {
    const open: PadDeploy = { share: 1, opening: true }
    const fly = (...distances: number[]) =>
      distances.reduce((hold, distance) => stepPadHold(hold, { ...at(distance), grounded: false, deploy: open }), initialPadHold(0, true, up(0)))
    // Taking off and hovering close by is no return.
    expect(padHoldsRover(fly(1, 3, 1))).toBe(false)
    expect(padHoldsRover(fly(2, 6, 3.5))).toBe(false)
    expect(padHoldsRover(fly(2, 6, 3))).toBe(true)
    expect(padHoldsRover(fly(4, 2))).toBe(true)
    // Once it holds, it does not let go for a little drift outwards.
    expect(padHoldsRover(fly(6, 3, 7))).toBe(true)
  })

  it('does not take a takeoff for a return after a touch that never settled', () => {
    const open: PadDeploy = { share: 1, opening: true }
    let hold = initialPadHold(0, true, up(0))
    for (const distance of [3, 6, 3, 1]) hold = stepPadHold(hold, { ...at(distance), grounded: false, deploy: open })
    expect(padReturning(hold)).toBe(true)
    hold = stepPadHold(hold, { ...at(0), touching: true, grounded: false, deploy: open })
    // A bounce: Percy still waits, with nothing offered.
    hold = stepPadHold(hold, { ...at(0.5), grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(true)
    expect(padReturning(hold)).toBe(false)
    for (const distance of [1.5, 3, 5, 7]) {
      hold = stepPadHold(hold, { ...at(distance), grounded: false, deploy: open })
      expect(padHoldsRover(hold)).toBe(false)
    }
    hold = stepPadHold(hold, { ...at(3), grounded: false, deploy: open })
    expect(padReturning(hold)).toBe(true)
  })

  it('counts what she has flown, not how far off she was parked', () => {
    const open: PadDeploy = { share: 1, opening: true }
    const beside = (x: number, y: number) => ({ distance: Math.hypot(x, y), position: { x, y, z: 0 }, touching: false, deploy: open })
    let hold = stepPadHold(initialPadHold(12, false, { x: 12, y: 0, z: 0 }), { ...beside(5, 0), grounded: true })
    hold = stepPadHold(hold, { ...beside(2.4, 0.5), grounded: false })
    expect(padHoldsRover(hold)).toBe(false)
    // Climbing counts as much as crossing.
    hold = stepPadHold(hold, { ...beside(2.4, 5), grounded: false })
    hold = stepPadHold(hold, { ...beside(2, 1), grounded: false })
    expect(padReturning(hold)).toBe(true)
  })

  it('is open at once whenever she is over it, as after a restart', () => {
    const far = initialPadDeploy({ distance: 500, overPad: false })
    expect(padOpen(stepPadDeploy(far, { distance: 0, overPad: true, dt: 1 / 60 }))).toBe(true)
  })

  it('stays folded until the mission to land on it has opened', () => {
    const fresh = createCampaign().missions
    expect(padUnlocked(fresh)).toBe(false)
    for (const status of ['available', 'active', 'complete'] as const) {
      expect(padUnlocked(fresh.map((state) => (state.id === 'land-on-pad' ? { ...state, status } : state)))).toBe(true)
    }
    // Near, over it, any time: folded, not landable, and Percy does not hold for it.
    let d = initialPadDeploy({ distance: 2, overPad: false, locked: true })
    let hold: PadHold = { farthest: 50, from: up(0), flown: 50, holding: false }
    for (let t = 0; t < 10; t += 0.1) {
      d = stepPadDeploy(d, { distance: 1, overPad: t > 5, locked: true, dt: 0.1 })
      hold = stepPadHold(hold, { ...at(1), grounded: false, deploy: d })
      expect(d).toEqual({ share: 0, opening: false })
      expect(padHoldsRover(hold)).toBe(false)
    }
    // The mission opens with her near: it fans out.
    expect(padOpen(run(d, 5, padDeployTuning.deploySeconds + 0.1))).toBe(true)
  })

  it('does not drop her when an old save has her parked on it already', () => {
    let d = initialPadDeploy({ distance: 0, overPad: true, locked: true })
    d = stepPadDeploy(d, { distance: 0, overPad: true, locked: true, dt: 1 })
    expect(padOpen(d)).toBe(true)
    d = stepPadDeploy(d, { distance: 3, overPad: false, locked: true, dt: 60 })
    expect(d.share).toBe(0)
  })

  it('rises, swings the tube up, then fans, in that order', () => {
    expect(padDeployPhases(0)).toEqual({ rise: 0, swing: 0, fan: 0 })
    const risen = padDeployPhases(padDeployTuning.riseShare)
    expect(risen.rise).toBe(1)
    expect(risen.swing).toBe(0)
    const swung = padDeployPhases(padDeployTuning.riseShare + padDeployTuning.swingShare)
    expect(swung.swing).toBe(1)
    expect(swung.fan).toBe(0)
    expect(padDeployPhases(1)).toEqual({ rise: 1, swing: 1, fan: 1 })
  })
})
