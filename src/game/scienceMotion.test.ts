import { describe, expect, it } from 'vitest'
import { roverScienceMotion as tuning } from '../config/rover.ts'
import { scienceMotion, scienceRoundSeconds, type ScienceMotion } from './scienceMotion.ts'

const at = (kind: 'drill' | 'abrade' | 'proximity', t: number): ScienceMotion =>
  scienceMotion(kind, t, { height: 0, feed: 0, spin: 0, grit: 0, puff: false })

/** How deep the bit's tip is in the rock, metres. */
const depth = (pose: ScienceMotion) => pose.feed - tuning.bitBack - pose.height

describe('the tool on the rock', () => {
  it('has the bit running before it touches, and makes dust only as it cuts', () => {
    for (const kind of ['drill', 'abrade'] as const) {
      let puffed = false
      for (let t = 0; t < scienceRoundSeconds(kind) * 2; t += 0.05) {
        const pose = at(kind, t)
        if (depth(pose) > 0.002) expect(pose.spin).toBeGreaterThan(0.5)
        if (pose.grit > 0) expect(pose.height).toBeLessThan(0.003)
        if (pose.puff) {
          puffed = true
          expect(pose.height).toBeCloseTo(tuning.round.clear, 3)
        }
      }
      expect(puffed).toBe(true)
    }
  })

  it('never jumps', () => {
    for (const kind of ['drill', 'abrade'] as const) {
      let last = at(kind, 0)
      for (let t = 1 / 120; t < scienceRoundSeconds(kind) * 2; t += 1 / 120) {
        const pose = at(kind, t)
        expect(Math.abs(pose.height - last.height)).toBeLessThan(0.004)
        expect(Math.abs(pose.feed - last.feed)).toBeLessThan(0.004)
        last = pose
      }
    }
  })

  it('cores deeper than it abrades', () => {
    const deepest = (kind: 'drill' | 'abrade') => Math.max(...Array.from({ length: 600 }, (_, i) => depth(at(kind, i / 10))))
    expect(deepest('drill')).toBeGreaterThan(deepest('abrade') + 0.03)
  })

  it('eases in on its focus for a close-up, without touching', () => {
    expect(at('proximity', 0).height).toBeCloseTo(tuning.closeUp.far)
    expect(at('proximity', tuning.closeUp.spotSeconds - 0.1).height).toBeCloseTo(tuning.closeUp.near)
  })
})
