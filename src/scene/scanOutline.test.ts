import { describe, expect, it } from 'vitest'
import { depositById } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from '../game/heightTiles.ts'
import { createTerrain } from '../game/terrain.ts'
import { scanOutline } from './scanOutline.ts'

describe('scanned deposit outline', () => {
  it('lays separate dashes on the terrain at the sampling radius', () => {
    const deposit = depositById('pad-drift-east')!
    const { width, lift, dashSegments } = scannerTuning.outline
    const terrain = createTerrain(terrainTuning)
    const geometry = scanOutline(deposit)
    const positions = geometry.getAttribute('position')
    const indices = geometry.getIndex()!
    expect(indices.count).toBeGreaterThan(0)
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i)
      const z = positions.getZ(i)
      const ground = tileSurfaceHeight(heightTile(terrain, tileIndex(x), tileIndex(z)), x, z)
      expect(positions.getY(i)).toBeCloseTo(ground + lift, 3)
      const radius = Math.hypot(x - deposit.x, z - deposit.z)
      expect(Math.abs(radius - deposit.radius)).toBeCloseTo(width / 2, 3)
    }
    // No triangle bridges the gap between neighbouring dashes.
    const perDash = 2 * (dashSegments + 1)
    for (let i = 0; i < indices.count; i += 3) {
      const dash = Math.floor(indices.getX(i) / perDash)
      expect(Math.floor(indices.getX(i + 1) / perDash)).toBe(dash)
      expect(Math.floor(indices.getX(i + 2) / perDash)).toBe(dash)
    }
    geometry.dispose()
  })
})
