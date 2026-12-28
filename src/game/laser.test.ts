import { describe, expect, it } from 'vitest'
import { laserShine } from './laser.ts'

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
