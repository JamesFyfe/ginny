import { Color, Object3D } from 'three'
import { rockAssets, rockLodSettings, type RockRole } from '../config/rocks.ts'
import { terrainTuning } from '../config/tuning.ts'
import { buildLodGrid, type LodGrid } from '../game/rockLod.ts'
import { rockOrientation, type RockInstance } from '../game/rocks.ts'
import { surfaceHeight } from '../game/terrain.ts'

/** Every placement of one rock asset, ready to copy into an instance buffer. */
export type RockVariantData = {
  count: number
  maxScale: number
  /** 16 floats per instance, column-major. */
  matrices: Float32Array
  /** 3 floats per instance. */
  colors: Float32Array
  grid: LodGrid
}

const dummy = new Object3D()
const groundAt = (x: number, z: number) => surfaceHeight(x, z, terrainTuning)
const tint = new Color()
const lightDust = new Color('#e6d4c0')
const darkDust = new Color('#b89a80')

const noRocks: RockVariantData = {
  count: 0,
  maxScale: 0,
  matrices: new Float32Array(0),
  colors: new Float32Array(0),
  grid: buildLodGrid(new Float32Array(0), new Float32Array(0), new Float32Array(0), rockLodSettings.cell),
}

/** The same variants with only these roles left. Shares the kept arrays, so it costs nothing. */
export function keepRoles(variants: readonly RockVariantData[], roles: readonly RockRole[] | null): RockVariantData[] {
  return variants.map((variant, asset) => (!roles || roles.includes(rockAssets[asset].role) ? variant : noRocks))
}

/** Buffers to hand to postMessage without copying. */
export function variantTransfer(variants: readonly RockVariantData[]): ArrayBuffer[] {
  return variants.flatMap(({ matrices, colors, grid }) =>
    [matrices, colors, grid.start, grid.order, grid.xs, grid.ys, grid.zs].map((array) => array.buffer as ArrayBuffer),
  )
}

/**
 * Splits one chunk's rocks by asset, with placement matrices, tints and a lookup grid.
 * Samples the ground three times a rock: tens of milliseconds for a full chunk, so the
 * game runs it in the rock worker.
 */
export function buildVariants(rocks: readonly RockInstance[]): RockVariantData[] {
  const groups: RockInstance[][] = rockAssets.map(() => [])
  for (const rock of rocks) groups[rock.asset].push(rock)
  return groups.map((group) => {
    const count = group.length
    let maxScale = 0
    const matrices = new Float32Array(count * 16)
    const colors = new Float32Array(count * 3)
    const xs = new Float32Array(count)
    const ys = new Float32Array(count)
    const zs = new Float32Array(count)
    for (let index = 0; index < count; index += 1) {
      const rock = group[index]
      maxScale = Math.max(maxScale, rock.scale)
      const ground = surfaceHeight(rock.x, rock.z, terrainTuning)
      const y = ground - rock.sink
      const turn = rockOrientation(rock, groundAt, rockAssets[rock.asset].radius * rock.scale, ground)
      dummy.position.set(rock.x, y, rock.z)
      dummy.quaternion.set(turn.x, turn.y, turn.z, turn.w)
      dummy.scale.setScalar(rock.scale)
      dummy.updateMatrix()
      dummy.matrix.toArray(matrices, index * 16)
      tint.copy(lightDust).lerp(darkDust, rock.yaw / (Math.PI * 2))
      tint.toArray(colors, index * 3)
      xs[index] = rock.x
      ys[index] = y
      zs[index] = rock.z
    }
    return { count, maxScale, matrices, colors, grid: buildLodGrid(xs, ys, zs, rockLodSettings.cell) }
  })
}
