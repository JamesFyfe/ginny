/**
 * What the load on the winch can touch: the ground, Percy's pad, and the rim of an opening
 * in the lava tube's roof. The terrain gives the tube's floor under the roof, so a load is
 * only let down there through an opening; anywhere else the plateau holds it up.
 */
import { winchTuning } from '../config/winch.ts'
import { compileMap, openingEdge } from './map.ts'
import { terrainHeight, type TerrainConfig } from './terrain.ts'
import type { Vec3 } from './vec.ts'
import type { LoadGround } from './winchLoad.ts'

/** A round deck above the ground: Percy's pad. */
export type LoadDeck = Vec3 & { radius: number }

/** Signed metres to the edge of the nearest opening in the tube: negative over it. */
export function overOpening(x: number, z: number, config: TerrainConfig): number {
  return config.map ? openingEdge(x, z, compileMap(config.map)) : Infinity
}

/** The plateau's height, the tube's openings and roof counted as if they were shut. */
export function rimHeight(x: number, z: number, config: TerrainConfig): number {
  return terrainHeight(x, z, config, true)
}

/** Heights closer than this are the same ground, not a roof over a floor, m. */
const sameGround = 0.5
/** How far a load is let into rock before it is pushed out toward Ginny's side, per step, m. */
const pushOut = 0.12

export function loadGround(config: TerrainConfig, anchor: Vec3, deck: LoadDeck | null = null) {
  return (x: number, y: number, z: number): LoadGround => {
    if (deck && y > deck.y - 0.6 && Math.hypot(x - deck.x, z - deck.z) < deck.radius) return { floor: deck.y }
    const low = terrainHeight(x, z, config)
    const top = terrainHeight(x, z, config, true)
    const roofed = top - low > sameGround
    if (roofed && y < top - 0.3) {
      const above = anchor.y > top - 0.3
      return { floor: low, wall: above ? shaftWall(x, z, config) : null }
    }
    if (roofed && overOpening(x, z, config) < 0) return { floor: low }
    // Ground higher than the drum itself: the load has swung into a cliff or the tube's side.
    if (top > anchor.y) return { floor: y - 1, wall: towards(x, z, anchor) }
    return { floor: top, normal: y <= top + 0.05 ? normalAt(x, z, config) : undefined }
  }
}

function towards(x: number, z: number, anchor: Vec3) {
  const dx = anchor.x - x
  const dz = anchor.z - z
  const d = Math.hypot(dx, dz)
  return d < 1e-3 ? null : { x: dx / d, z: dz / d, depth: pushOut }
}

/** Under the rim of an opening, the load keeps to the shaft of it. */
function shaftWall(x: number, z: number, config: TerrainConfig): LoadGround['wall'] {
  const depth = overOpening(x, z, config) + winchTuning.loadRadius
  if (depth <= 0) return null
  const step = 0.3
  const gx = overOpening(x - step, z, config) - overOpening(x + step, z, config)
  const gz = overOpening(x, z - step, config) - overOpening(x, z + step, config)
  const g = Math.hypot(gx, gz)
  if (g < 1e-6) return null
  return { x: gx / g, z: gz / g, depth: Math.min(depth, pushOut) }
}

function normalAt(x: number, z: number, config: TerrainConfig): Vec3 {
  const step = 0.25
  const nx = rimHeight(x - step, z, config) - rimHeight(x + step, z, config)
  const nz = rimHeight(x, z - step, config) - rimHeight(x, z + step, config)
  const length = Math.hypot(nx, step * 2, nz)
  return { x: nx / length, y: (step * 2) / length, z: nz / length }
}
