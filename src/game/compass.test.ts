import { describe, expect, it } from 'vitest'
import { bearingTo, headingFromLook, headingFromYaw, wrapDegrees } from './compass.ts'
import { formatCompassDist, roundMissionMetres } from './finding.ts'

describe('compass headings', () => {
  it('wraps into 0..360', () => {
    expect(wrapDegrees(-90)).toBe(270)
    expect(wrapDegrees(360)).toBe(0)
    expect(wrapDegrees(450)).toBe(90)
  })

  it('reads a look vector with north as -z and east as +x', () => {
    expect(headingFromLook(0, -1)).toBeCloseTo(0, 5)
    expect(headingFromLook(1, 0)).toBeCloseTo(90, 5)
    expect(headingFromLook(0, 1)).toBeCloseTo(180, 5)
    expect(headingFromLook(-1, 0)).toBeCloseTo(270, 5)
  })

  it('matches Ginny yaw: 0 is north, -π/2 is east', () => {
    expect(headingFromYaw(0)).toBeCloseTo(0, 5)
    expect(headingFromYaw(-Math.PI / 2)).toBeCloseTo(90, 5)
    expect(headingFromYaw(Math.PI / 2)).toBeCloseTo(270, 5)
  })

  it('keeps bearings on the same convention', () => {
    expect(bearingTo(0, 0, 0, -10)).toBeCloseTo(0, 5)
    expect(bearingTo(0, 0, 10, 0)).toBeCloseTo(90, 5)
  })

  it('shows mission distance on the same coarse steps as the briefing', () => {
    expect(roundMissionMetres(49)).toBeNull()
    expect(formatCompassDist(24)).toBe('<25 m')
    expect(formatCompassDist(38)).toBe('40 m')
    expect(formatCompassDist(63)).toBe('50 m')
    expect(formatCompassDist(275)).toBe('300 m')
    expect(formatCompassDist(436)).toBe('400 m')
    expect(formatCompassDist(1240)).toBe('1.2 km')
  })
})
