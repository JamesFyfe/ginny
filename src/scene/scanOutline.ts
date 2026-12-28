import { BufferAttribute, BufferGeometry } from 'three'
import type { Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from '../game/heightTiles.ts'
import { createTerrain } from '../game/terrain.ts'

const terrain = createTerrain(terrainTuning)

/** Short, flat dashes following the same ground triangles Ginny lands on. */
export function scanOutline({ x, z, radius }: Deposit): BufferGeometry {
  const { width, lift, dashPeriod, dashFill, minDashes, dashSegments } = scannerTuning.outline
  const count = Math.max(minDashes, Math.round((2 * Math.PI * radius) / dashPeriod))
  const step = (2 * Math.PI) / count
  const edges = [radius - width / 2, radius + width / 2]
  const positions: number[] = []
  const indices: number[] = []
  for (let dash = 0; dash < count; dash++) {
    for (let i = 0; i <= dashSegments; i++) {
      const angle = (dash + (i / dashSegments) * dashFill) * step
      const a = positions.length / 3
      for (const r of edges) {
        const px = x + r * Math.cos(angle)
        const pz = z + r * Math.sin(angle)
        const tile = heightTile(terrain, tileIndex(px), tileIndex(pz))
        positions.push(px, tileSurfaceHeight(tile, px, pz) + lift, pz)
      }
      if (i < dashSegments) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  return geometry
}
