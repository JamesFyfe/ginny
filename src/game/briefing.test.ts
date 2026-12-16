import { describe, expect, it } from 'vitest'
import { compass, resolveBriefing, roundMetres, stopPoint } from './briefing.ts'

describe('briefing templates', () => {
  it('reads compass points with world z as south', () => {
    const o = { x: 0, z: 0 }
    expect(compass(o, { x: 0, z: -10 })).toBe('north')
    expect(compass(o, { x: 10, z: 0 })).toBe('east')
    expect(compass(o, { x: -10, z: -10 })).toBe('north-west')
    expect(compass(o, { x: 10, z: 10 })).toBe('south-east')
  })

  it('rounds distances to 5 m, or 10 m past 200 m', () => {
    expect(roundMetres(63)).toBe(65)
    expect(roundMetres(1)).toBe(5)
    expect(roundMetres(436)).toBe(440)
  })

  it('fills distances and directions from the stop, from the pad, and between sites', () => {
    expect(resolveBriefing('{dist:first-hop} {dir:first-hop}', 0)).toMatch(/^\d+ metres north/)
    expect(resolveBriefing('{dir:pad>first-hop}', 3)).toBe(resolveBriefing('{dir:first-hop}', 0))
    expect(stopPoint(0)).toEqual({ x: 0, z: 0 })
    expect(() => resolveBriefing('{dist:nowhere}', 0)).toThrow(/unknown site/)
  })
})
