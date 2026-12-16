import { describe, expect, it } from 'vitest'
import { horizonTuning } from '../config/horizon.ts'
import { buildHorizon, rangeElevation, shieldElevation } from './horizon.ts'

describe('horizon', () => {
  it('builds a small ring of silhouettes', () => {
    const mesh = buildHorizon(horizonTuning)
    const vertices = mesh.positions.length / 3
    expect(vertices).toBeGreaterThan(1000)
    expect(vertices).toBeLessThan(10000)
    expect(mesh.haze).toHaveLength(vertices)
    for (const index of mesh.indices) expect(index).toBeLessThan(vertices)
    for (let v = 0; v < vertices; v += 1) {
      const r = Math.hypot(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2])
      expect(r).toBeCloseTo(horizonTuning.radius, 1)
    }
  })

  it('puts Olympus Mons above the far range, a broad shield with a caldera, only on its bearing', () => {
    const [shield] = horizonTuning.shields
    const far = horizonTuning.ranges[0]
    const summitSide = shieldElevation(shield, shield.bearing + shield.halfWidth * 0.3)!
    expect(summitSide).toBeGreaterThan(far.peak)
    expect(shieldElevation(shield, shield.bearing)!).toBeLessThan(shieldElevation(shield, shield.bearing + shield.halfWidth * 0.15)!)
    expect(shieldElevation(shield, shield.bearing + 90)).toBeNull()
  })

  it('keeps partial ranges to their arcs and closes the full ring at north', () => {
    const near = horizonTuning.ranges[2]
    expect(rangeElevation(near, 300, horizonTuning.taper)).toBeNull()
    expect(rangeElevation(near, 352, horizonTuning.taper)).toBeGreaterThan(0)
    const far = horizonTuning.ranges[0]
    expect(rangeElevation(far, 0, 9)).toBeCloseTo(rangeElevation(far, 360, 9)!, 6)
  })
})
