import { describe, expect, it } from 'vitest'
import { padDeployTuning } from '../config/rover.ts'
import { initialPadDeploy, initialPadHold, padDeployPhases, padHoldsRover, padOpen, stepPadDeploy, stepPadHold, type PadDeploy, type PadHold } from './padDeploy.ts'

function run(deploy: PadDeploy, distance: number, seconds: number, overPad = false): PadDeploy {
  let d = deploy
  for (let t = 0; t < seconds; t += 1 / 60) d = stepPadDeploy(d, { distance, overPad, dt: 1 / 60 })
  return d
}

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
    let hold: PadHold = initialPadHold(0, true)
    hold = stepPadHold(hold, { distance: 2, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { distance: 8, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { distance: padDeployTuning.holdLeaveRadius + 1, grounded: false, deploy: open })
    expect(hold.away).toBe(true)
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { distance: 9, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { distance: padDeployTuning.holdReturnRadius, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(true)
    hold = stepPadHold(hold, { distance: 8, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(true)
    hold = stepPadHold(hold, { distance: 4, grounded: true, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold(hold, { distance: 2, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
    hold = stepPadHold({ away: true, holding: true }, { distance: padDeployTuning.stowRadius, grounded: false, deploy: open })
    expect(padHoldsRover(hold)).toBe(false)
  })

  it('is open at once whenever she is over it, as after a restart', () => {
    const far = initialPadDeploy({ distance: 500, overPad: false })
    expect(padOpen(stepPadDeploy(far, { distance: 0, overPad: true, dt: 1 / 60 }))).toBe(true)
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
