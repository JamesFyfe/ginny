import { rockKeepOuts } from '../config/keepOuts.ts'
import { rockArea, rockAssets } from '../config/rocks.ts'
import { roverTuning } from '../config/rover.ts'
import { siteRocks } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { peekRockChunk, rockChunksInRect, rockField } from '../game/rockChunks.ts'
import { rockHeightRatio, type RockInstance } from '../game/rocks.ts'
import { wheelOverRock, type WheelLift } from '../game/rover.ts'

/**
 * The rocks under Percy's wheels. Read from the rock chunk cache the renderer and
 * the physics already fill, never scattered here, so a rover far from Ginny costs
 * nothing until its ground is loaded. Bigger rocks are kept off its track, so in
 * practice these are the pebbles and cobbles it rolls over.
 */
type Bump = { x: number; z: number; radius: number; top: number }

const field = rockField(terrainTuning, rockAssets, rockKeepOuts, rockArea)
const reach = 4.5
const moveBeforeRefresh = 1.5
const retrySeconds = 1.5
const wheelHalfWidth = 0.2

const cache = {
  x: Number.NaN,
  z: Number.NaN,
  bumps: [] as Bump[],
  complete: false,
  checkedAt: -Infinity,
  version: 0,
}

function bumpOf(rock: RockInstance): Bump | null {
  const asset = rockAssets[rock.asset]
  if (!asset) return null
  const radius = asset.radius * rock.scale
  const top = radius * rockHeightRatio[asset.role] - rock.sink
  if (top < 0.015) return null
  return { x: rock.x, z: rock.z, radius: radius * 0.85, top }
}

/** Rocks near (x, z), refreshed as the rover moves or its ground loads. `version` changes with them. */
export function roverBumps(x: number, z: number, seconds: number): { bumps: readonly Bump[]; version: number } {
  const moved = !(Math.hypot(x - cache.x, z - cache.z) < moveBeforeRefresh)
  const retry = !cache.complete && seconds - cache.checkedAt > retrySeconds
  if (!moved && !retry) return cache
  const bounds = { minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach }
  const bumps: Bump[] = []
  let complete = true
  for (const { ix, iz } of rockChunksInRect(field, bounds)) {
    const chunk = peekRockChunk(field, ix, iz, 0)
    if (!chunk) {
      complete = false
      continue
    }
    for (const rock of chunk.rocks) {
      if (rock.x < bounds.minX || rock.x >= bounds.maxX || rock.z < bounds.minZ || rock.z >= bounds.maxZ) continue
      const bump = bumpOf(rock)
      if (bump) bumps.push(bump)
    }
  }
  for (const rock of siteRocks) {
    if (Math.abs(rock.x - x) > reach || Math.abs(rock.z - z) > reach) continue
    const bump = bumpOf(rock)
    if (bump) bumps.push(bump)
  }
  const changed = bumps.length !== cache.bumps.length || moved
  cache.x = x
  cache.z = z
  cache.bumps = bumps
  cache.complete = complete
  cache.checkedAt = seconds
  if (changed) cache.version += 1
  return cache
}

/** Wheel lift from a list of rocks: the tyre climbs whichever is highest under it. */
export function liftFrom(bumps: readonly Bump[]): WheelLift {
  return (x, z, forwardX, forwardZ) => {
    let lift = 0
    for (const bump of bumps) {
      const dx = bump.x - x
      const dz = bump.z - z
      const along = dx * forwardX + dz * forwardZ
      const side = Math.abs(dx * forwardZ - dz * forwardX)
      if (side > bump.radius + wheelHalfWidth) continue
      const offset = Math.abs(along) - bump.radius
      lift = Math.max(lift, wheelOverRock(offset, bump.top, roverTuning.wheelRadius))
    }
    return lift
  }
}
