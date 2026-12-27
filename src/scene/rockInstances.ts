import { Color, Object3D } from 'three'
import { beddedRocks, groundStones, roleStones, rockAssets, rockLodSettings, rockLook, stoneColors, type RockRole } from '../config/rocks.ts'
import { terrainTuning } from '../config/tuning.ts'
import { buildLodGrid, type LodGrid } from '../game/rockLod.ts'
import { groundColor } from '../game/groundColor.ts'
import { compileMap } from '../game/map.ts'
import { hash2 } from '../game/noise.ts'
import { rockGround, rockHeightRatio, rockOrientation, type RockInstance } from '../game/rocks.ts'
import { surfaceHeight } from '../game/terrain.ts'

/** Every placement of one rock asset, ready to copy into an instance buffer. */
export type RockVariantData = {
  count: number
  maxScale: number
  /** 16 floats per instance, column-major. */
  matrices: Float32Array
  /** 4 floats per instance: clean stone, linear RGB, then the scale from mesh height to skirt heights. */
  bodies: Float32Array
  /** 4 floats per instance: the dust round it, linear RGB, then its burial in skirt heights. */
  dusts: Float32Array
  grid: LodGrid
}

const dummy = new Object3D()
const groundAt = (x: number, z: number) => surfaceHeight(x, z, terrainTuning)
const stones = Object.fromEntries(Object.entries(stoneColors).map(([name, hex]) => [name, new Color(hex)])) as Record<keyof typeof stoneColors, Color>
const up = { x: 0, y: 1, z: 0 }
/** The terrain's shader takes this much off its vertex colours (terrainMaterial.ts groundTint). */
const groundShade = [0.71, 0.69, 0.68] as const

const bedded = ['pale'] as const

const noRocks: RockVariantData = {
  count: 0,
  maxScale: 0,
  matrices: new Float32Array(0),
  bodies: new Float32Array(0),
  dusts: new Float32Array(0),
  grid: buildLodGrid(new Float32Array(0), new Float32Array(0), new Float32Array(0), rockLodSettings.cell),
}

/** A ball round every rock in the chunk, as drawn, to pass over the whole chunk when none of it can be seen. */
export type RockBall = { x: number; y: number; z: number; radius: number }

/** `reaches` is how far each asset's mesh goes from its origin, at full size. */
export function rockBall(variants: readonly RockVariantData[], reaches: readonly number[]): RockBall {
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  let reach = 0
  variants.forEach(({ count, maxScale, grid }, asset) => {
    if (count === 0) return
    reach = Math.max(reach, reaches[asset] * maxScale)
    ;[grid.xs, grid.ys, grid.zs].forEach((values, axis) => {
      for (const value of values) {
        if (value < low[axis]) low[axis] = value
        if (value > high[axis]) high[axis] = value
      }
    })
  })
  if (low[0] > high[0]) return { x: 0, y: 0, z: 0, radius: 0 }
  const half = low.map((value, axis) => (high[axis] - value) / 2)
  return { x: low[0] + half[0], y: low[1] + half[1], z: low[2] + half[2], radius: Math.hypot(...half) + reach }
}

/** The same variants with only these roles left. Shares the kept arrays, so it costs nothing. */
export function keepRoles(variants: readonly RockVariantData[], roles: readonly RockRole[] | null): RockVariantData[] {
  return variants.map((variant, asset) => (!roles || roles.includes(rockAssets[asset].role) ? variant : noRocks))
}

/** Buffers to hand to postMessage without copying. */
export function variantTransfer(variants: readonly RockVariantData[]): ArrayBuffer[] {
  return variants.flatMap(({ matrices, bodies, dusts, grid }) =>
    [matrices, bodies, dusts, grid.start, grid.order, grid.xs, grid.ys, grid.zs].map((array) => array.buffer as ArrayBuffer),
  )
}

/** What the rock is made of, the dust on it, and how high the sand lies against it. */
function writeLook(rock: RockInstance, ground: number, bodies: Float32Array, dusts: Float32Array, offset: number) {
  const { file, role, radius, ground: own } = rockAssets[rock.asset]
  const ix = Math.round(rock.x * 50)
  const iz = Math.round(rock.z * 50)
  // A shape that belongs to one ground is made of it. On lava and silica so is everything else.
  const under = own ?? (terrainTuning.map ? rockGround(rock.x, rock.z, compileMap(terrainTuning.map)) : null)
  const choices = under && (own || under !== 'breccia') ? groundStones[under] : beddedRocks.has(file) ? bedded : roleStones[role]
  const stone = choices[Math.floor(hash2(ix, iz, 301) * choices.length)]
  const light = 0.84 + 0.34 * hash2(ix, iz, 302)
  const color = stones[stone]
  bodies[offset] = color.r * light
  bodies[offset + 1] = color.g * light
  bodies[offset + 2] = color.b * light
  groundColor(rock.x, rock.z, up, terrainTuning, dusts, offset, ground, false)
  for (let k = 0; k < 3; k += 1) dusts[offset + k] *= groundShade[k] * rockLook.dustLight
  const { share, min, max } = rockLook.skirt
  const shows = radius * rock.scale * rockHeightRatio[role] - rock.sink
  const skirt = Math.min(max, Math.max(min, shows * share))
  bodies[offset + 3] = rock.scale / skirt
  dusts[offset + 3] = rock.sink / skirt
}

/**
 * Splits one chunk's rocks by asset, with placement matrices, looks and a lookup grid.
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
    const bodies = new Float32Array(count * 4)
    const dusts = new Float32Array(count * 4)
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
      writeLook(rock, ground, bodies, dusts, index * 4)
      xs[index] = rock.x
      ys[index] = y
      zs[index] = rock.z
    }
    return { count, maxScale, matrices, bodies, dusts, grid: buildLodGrid(xs, ys, zs, rockLodSettings.cell) }
  })
}
