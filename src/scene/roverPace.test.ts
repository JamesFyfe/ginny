import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { roverTuning } from '../config/rover.ts'
import { roverLive, roverPace, useRoverArm } from './roverRig.ts'

// Only ever forward, as the real clock: the arm rig keeps its times between tests.
let clock = 1000

beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => clock * 1000)
  roverLive.mastAhead = true
})

afterEach(() => {
  useRoverArm.setState({ job: null })
  vi.restoreAllMocks()
})

/** Percy's pace each frame over `seconds`. */
function run(seconds: number, padHold = false): number[] {
  const out: number[] = []
  for (let t = 0; t < seconds; t += 1 / 60) {
    clock += 1 / 60
    out.push(roverPace(false, false, padHold))
  }
  return out
}

it.each(['the arm has a job on Ginny', 'the pad opens for her'])('eases Percy down to a stop when %s, never at once', (why) => {
  run(12)
  expect(roverPace(false)).toBe(1)
  const pad = why.startsWith('the pad')
  if (!pad) useRoverArm.setState({ job: { kind: 'clean', started: clock, applied: false, reachedAt: null } })
  const paces = run(roverTuning.stopRampSeconds + 0.2, pad)
  expect(paces[0]).toBeGreaterThan(0.95)
  for (let i = 1; i < paces.length; i += 1) {
    expect(paces[i]).toBeLessThanOrEqual(paces[i - 1])
    expect(paces[i - 1] - paces[i]).toBeLessThan(0.05)
  }
  expect(paces[paces.length - 1]).toBe(0)
})
