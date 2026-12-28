import { describe, expect, it } from 'vitest'
import { padDeployTuning, roverPadTuning } from '../config/rover.ts'
import { guideRadius, guideShine } from './guideLight.ts'

const landing = { airborne: true, crashed: false, agl: 3, speed: 1 }

describe('guide light', () => {
  it('shines while she comes in low and slow, and not on the ground, up high, at speed or crashed', () => {
    expect(guideShine(landing)).toBe(1)
    expect(guideShine({ ...landing, airborne: false })).toBe(0)
    expect(guideShine({ ...landing, crashed: true })).toBe(0)
    expect(guideShine({ ...landing, agl: 30 })).toBe(0)
    expect(guideShine({ ...landing, speed: 11 })).toBe(0)
  })

  it('is fully on over the pad by the time the last metres to it begin', () => {
    expect(guideShine({ ...landing, agl: roverPadTuning.y + 5 })).toBe(1)
    expect(guideShine({ ...landing, agl: padDeployTuning.deployRadius })).toBeGreaterThan(0.5)
  })

  it('closes in as she sinks, and fits on the pad well before touchdown', () => {
    expect(guideRadius(4)).toBeGreaterThan(guideRadius(2))
    expect(guideRadius(2)).toBeLessThan(roverPadTuning.radius)
    expect(guideRadius(0)).toBeLessThan(roverPadTuning.radius / 2)
  })
})
