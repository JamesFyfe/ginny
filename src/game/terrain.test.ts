import { describe, expect, it } from 'vitest'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { terrainHeight, terrainNormal } from './terrain.ts'

describe('terrain height', () => {
  it('is flat on the landing pad', () => {
    expect(terrainHeight(0, 0, terrainTuning)).toBe(0)
    expect(terrainHeight(4, -3, terrainTuning)).toBe(0)
  })

  it('stays inside the dune amplitude', () => {
    let peak = 0
    for (let x = -500; x <= 500; x += 50) {
      for (let z = -500; z <= 500; z += 50) {
        peak = Math.max(peak, Math.abs(terrainHeight(x, z, terrainTuning)))
      }
    }
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeLessThanOrEqual(terrainTuning.amplitude + 1e-6)
  })

  it('points straight up on the pad and leans on a dune', () => {
    const pad = terrainNormal(0, 0, terrainTuning)
    expect(pad.y).toBeCloseTo(1, 5)
    expect(Math.hypot(pad.x, pad.z)).toBeLessThan(1e-4)

    const slope = terrainNormal(0, terrainTuning.wavelength / 4, terrainTuning)
    expect(slope.y).toBeGreaterThan(0.9)
    expect(Math.hypot(slope.x, slope.z)).toBeGreaterThan(0.02)
  })

  it('keeps slopes gentler than a safe landing', () => {
    let maxTilt = 0
    for (let x = -240; x <= 240; x += 4) {
      for (let z = -240; z <= 240; z += 4) {
        const normal = terrainNormal(x, z, terrainTuning)
        maxTilt = Math.max(maxTilt, Math.acos(Math.min(1, normal.y)))
      }
    }
    const margin = (3 * Math.PI) / 180
    expect(maxTilt).toBeLessThan(flightTuning.hardLandingTilt - margin)
  })
})
