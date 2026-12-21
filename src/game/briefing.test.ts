import { describe, expect, it } from 'vitest'
import { compass, formatBriefingDist, resolveBriefing, roundMissionMetres, stopPoint } from './briefing.ts'

describe('briefing templates', () => {
  it('reads compass points with world z as south', () => {
    const o = { x: 0, z: 0 }
    expect(compass(o, { x: 0, z: -10 })).toBe('north')
    expect(compass(o, { x: 10, z: 0 })).toBe('east')
    expect(compass(o, { x: -10, z: -10 })).toBe('north-west')
    expect(compass(o, { x: 10, z: 10 })).toBe('south-east')
  })

  it('rounds distances to the compass steps', () => {
    expect(roundMissionMetres(40)).toBeNull()
    expect(roundMissionMetres(63)).toBe(50)
    expect(roundMissionMetres(80)).toBe(100)
    expect(roundMissionMetres(300)).toBe(300)
    expect(roundMissionMetres(436)).toBe(400)
    expect(formatBriefingDist(40)).toBe('<50 metres')
    expect(formatBriefingDist(63)).toBe('50 metres')
    expect(formatBriefingDist(436)).toBe('400 metres')
  })

  it('fills distances and directions from the stop, from the pad, and between sites', () => {
    expect(resolveBriefing('{dist:first-hop} {dir:first-hop}', 0)).toMatch(/^(<50|\d+) metres north/)
    expect(resolveBriefing('{dir:pad>first-hop}', 3)).toBe(resolveBriefing('{dir:first-hop}', 0))
    expect(stopPoint(0)).toEqual({ x: 0, z: 0 })
    expect(() => resolveBriefing('{dist:nowhere}', 0)).toThrow(/unknown site/)
  })
})
