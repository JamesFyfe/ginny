import { describe, expect, it } from 'vitest'
import { bladeBend, bladeSolid, legSwing, liftShare, rotorBlur, rotorCoast, rotorShake } from './craftMotion.ts'

describe('rotors', () => {
  it('follow the power up at once and coast down in a few seconds', () => {
    expect(rotorCoast(0.1, 0.8, 1 / 60)).toBe(0.8)
    let shown = 1
    let seconds = 0
    while (shown > 0 && seconds < 10) {
      shown = rotorCoast(shown, 0, 1 / 60)
      seconds += 1 / 60
    }
    expect(seconds).toBeGreaterThan(1.5)
    expect(seconds).toBeLessThan(3)
  })

  it('droop at rest and cone upward with the lift', () => {
    expect(bladeBend(0)).toBeLessThan(-0.01)
    expect(bladeBend(1)).toBeGreaterThan(0.015)
    for (let speed = 0.02; speed <= 1; speed += 0.02) expect(bladeBend(speed)).toBeGreaterThan(bladeBend(speed - 0.02))
  })

  it('carry her weight before full speed', () => {
    expect(liftShare(0)).toBe(0)
    expect(liftShare(0.5)).toBeLessThan(0.5)
    expect(liftShare(0.95)).toBe(1)
  })

  it('fade from blades to a blur without a jump', () => {
    expect(rotorBlur(0)).toBe(0)
    expect(bladeSolid(0)).toBe(1)
    expect(rotorBlur(1)).toBe(1)
    for (let speed = 0.01; speed <= 1; speed += 0.01) {
      expect(Math.abs(bladeSolid(speed) - bladeSolid(speed - 0.01))).toBeLessThan(0.04)
    }
  })

  it('shake her most on the way up to speed', () => {
    expect(rotorShake(0)).toBe(0)
    expect(rotorShake(0.2)).toBeGreaterThan(0.9)
    expect(rotorShake(0.9)).toBeLessThan(0.1)
  })
})

describe('legs', () => {
  it('swing at the hip as far as the body rises over the foot', () => {
    expect(0.3 * Math.sin(legSwing(0.02, 0.3))).toBeCloseTo(0.02)
    expect(legSwing(0, 0.3)).toBe(0)
  })
})
