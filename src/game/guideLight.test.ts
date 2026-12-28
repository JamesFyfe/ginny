import { describe, expect, it } from 'vitest'
import { cameraTuning } from '../config/tuning.ts'
import { padDeployTuning, roverPadTuning } from '../config/rover.ts'
import { guideRadius, guideShine, landingRoom } from './guideLight.ts'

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

describe('chase camera coming in to land', () => {
  const sinking = { speed: 0.5, climb: -0.5 }

  /** How far the ring's near edge is inside the bottom of the picture, radians. With `radius` 0, its dot. */
  const inView = (below: number, radius = guideRadius(below)) => {
    const room = landingRoom(1, below, sinking, 0)
    const up = cameraTuning.chaseHeight + room * cameraTuning.landingUp
    const down = up - cameraTuning.lookHeight + room * cameraTuning.landingDown
    const bottom = Math.atan2(down, cameraTuning.chaseDistance) + (cameraTuning.fov * Math.PI) / 360
    return bottom - Math.atan2(up + below, cameraTuning.chaseDistance - radius)
  }

  it('keeps the dot in the picture from 5 m down, and the whole ring from 3 m', () => {
    for (const below of [5, 4]) expect(inView(below, 0)).toBeGreaterThan(0)
    for (const below of [3, 2, 1, 0.3]) expect(inView(below)).toBeGreaterThan(0)
  })

  it('leaves the view alone taking off, looking up, travelling, higher up, or with the light off', () => {
    expect(landingRoom(1, 3, { ...sinking, climb: 2 }, 0)).toBe(0)
    expect(landingRoom(1, 3, sinking, -0.5)).toBe(0)
    expect(landingRoom(1, 3, { ...sinking, speed: 5 }, 0)).toBe(0)
    expect(landingRoom(1, 9, sinking, 0)).toBe(0)
    expect(landingRoom(0, 3, sinking, 0)).toBe(0)
  })
})
