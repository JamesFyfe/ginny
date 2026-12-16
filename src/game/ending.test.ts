import { describe, expect, it } from 'vitest'
import { endingPhases, endingTuning } from '../config/ending.ts'
import { canSkip, endingAt, endingLength, endingStarts, phaseStart } from './ending.ts'

describe('the ending timeline', () => {
  it('runs between one and one and a half minutes before the end card', () => {
    expect(endingLength()).toBeGreaterThanOrEqual(60)
    expect(endingLength()).toBeLessThanOrEqual(90)
  })

  it('visits every phase in order and ends on the card', () => {
    const seen: string[] = []
    for (let t = 0; t <= endingLength() + 10; t += 0.25) {
      const { phase } = endingAt(t)
      if (seen[seen.length - 1] !== phase) seen.push(phase)
    }
    expect(seen).toEqual(endingPhases.map((phase) => phase.id))
    expect(endingAt(endingLength()).phase).toBe('card')
    expect(endingAt(1e9).phase).toBe('card')
    expect(endingAt(Infinity).phase).toBe('card')
  })

  it('reports progress through a phase', () => {
    const start = phaseStart('power')
    expect(endingAt(start + 5)).toMatchObject({ phase: 'power', local: 5, progress: 0.5 })
    expect(endingAt(-3)).toMatchObject({ phase: 'descent', local: 0, progress: 0 })
    expect(endingAt(Number.NaN).phase).toBe('descent')
  })

  it('lets the player skip only after a few seconds, and not on the card', () => {
    expect(canSkip(0)).toBe(false)
    expect(canSkip(endingTuning.skipAfter)).toBe(true)
    expect(canSkip(endingLength() + 1)).toBe(false)
  })

  it('starts on completing the last mission, not when loading a finished save', () => {
    expect(endingStarts(false, true)).toBe(true)
    expect(endingStarts(true, true)).toBe(false)
    expect(endingStarts(false, false)).toBe(false)
  })
})
