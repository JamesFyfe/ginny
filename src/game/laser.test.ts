import { describe, expect, it } from 'vitest'
import { cameraTuning } from '../config/tuning.ts'
import { landingRoom, laserShine } from './laser.ts'

const landing = { airborne: true, crashed: false, below: 3, speed: 1 }

describe('landing laser', () => {
  it('shines while she comes in low and slow, and not on the ground, up high, at speed or crashed', () => {
    expect(laserShine(landing)).toBe(1)
    expect(laserShine({ ...landing, airborne: false })).toBe(0)
    expect(laserShine({ ...landing, crashed: true })).toBe(0)
    expect(laserShine({ ...landing, below: 5.1 })).toBe(0)
    expect(laserShine({ ...landing, speed: 11 })).toBe(0)
  })

  it('is off until she is within 5 m of the spot below, and fully on soon after', () => {
    expect(laserShine({ ...landing, below: 5 })).toBe(0)
    expect(laserShine({ ...landing, below: 4.5 })).toBe(1)
  })
})

describe('chase camera coming in to land', () => {
  const sinking = { speed: 0.5, climb: -0.5 }

  /** How far the laser's dot is inside the bottom of the picture, radians. */
  const inView = (below: number) => {
    const room = landingRoom(true, below, sinking, 0)
    const up = cameraTuning.chaseHeight + room * cameraTuning.landingUp
    const down = up - cameraTuning.lookHeight + room * cameraTuning.landingDown
    const bottom = Math.atan2(down, cameraTuning.chaseDistance) + (cameraTuning.fov * Math.PI) / 360
    return bottom - Math.atan2(up + below, cameraTuning.chaseDistance)
  }

  it('keeps the laser’s dot in the picture from 5 m down', () => {
    for (const below of [5, 4, 3, 2, 1, 0.3]) expect(inView(below)).toBeGreaterThan(0)
  })

  it('leaves the view alone taking off, looking up, travelling, higher up, or on the ground', () => {
    expect(landingRoom(true, 3, { ...sinking, climb: 2 }, 0)).toBe(0)
    expect(landingRoom(true, 3, sinking, -0.5)).toBe(0)
    expect(landingRoom(true, 3, { ...sinking, speed: 5 }, 0)).toBe(0)
    expect(landingRoom(true, 9, sinking, 0)).toBe(0)
    expect(landingRoom(false, 3, sinking, 0)).toBe(0)
  })
})
