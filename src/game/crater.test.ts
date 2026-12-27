import { describe, expect, it } from 'vitest'
import { meteoriteLook } from '../config/meteorite.ts'
import { terrainTuning } from '../config/tuning.ts'
import { blastAt, craterHeight, craterMesh } from './crater.ts'
import { impactSite } from './meteorite.ts'
import { terrainHeight } from './terrain.ts'

const { crater, streaks } = meteoriteLook

describe('the crater', () => {
  it('has a floor at the ground, a raised rim and nothing beyond its skirt', () => {
    expect(craterHeight(0, 0)).toBe(0)
    for (let a = 0; a < 6.28; a += 0.4) {
      const at = (r: number) => craterHeight(Math.cos(a) * r, Math.sin(a) * r)
      const crest = Math.max(...Array.from({ length: 30 }, (_, i) => at(1.6 + i * 0.04)))
      expect(crest).toBeGreaterThan(crater.rim * 0.5)
      expect(crest).toBeLessThan(crater.rim * 1.6)
      expect(at(crater.radius + crater.skirt * 1.2)).toBe(0)
    }
  })

  it('stands on the ground, facing up', () => {
    const { positions, indices } = craterMesh()
    for (let i = 0; i < positions.length; i += 3) {
      const over = positions[i + 1] - terrainHeight(positions[i], positions[i + 2], terrainTuning)
      expect(over).toBeGreaterThan(-0.25)
      expect(over).toBeLessThan(1)
    }
    const at = (n: number) => positions.subarray(indices[n] * 3, indices[n] * 3 + 3)
    for (let t = 60; t < indices.length; t += 3) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)]
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
      expect(up).toBeGreaterThanOrEqual(0)
    }
  })

  it('sweeps the dust off in rays that end', () => {
    expect(blastAt(3, 0)).toBeGreaterThan(0.6)
    expect(blastAt(streaks.reach + 1, 0)).toBe(0)
    const round = Array.from({ length: 180 }, (_, i) => blastAt(Math.cos(i / 28.6) * 30, Math.sin(i / 28.6) * 30))
    expect(Math.max(...round)).toBeGreaterThan(0.5)
    expect(Math.min(...round)).toBeLessThan(0.25)
    expect(impactSite.id).toBe('impact')
  })
})
