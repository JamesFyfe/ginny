/**
 * Umbra Tube's roof. A heightfield cannot hold a cave, so the tube is a trench
 * cut to the tube floor (game/map.ts) under a roof of flat slabs from the
 * ceiling up to the ground beside it, open over the skylights. The same slabs
 * are drawn (scene/UmbraTube.tsx) and collided with (physics, as fixed boxes),
 * so the craft cannot fly out through the roof. World metres.
 */
import type { MapLayout } from '../config/map.ts'
import { compileMap, mapHeight } from './map.ts'
import type { Obstacle } from './obstacles.ts'

/** One roof slab: a box centred at (x, y, z), half-sizes, turned `yaw` about +y. Its long axis is local x. */
export type RoofPiece = { x: number; y: number; z: number; halfLength: number; halfWidth: number; halfHeight: number; yaw: number }

const cache = new WeakMap<MapLayout, RoofPiece[]>()

/** Ground beside the trench along a piece, so the slab top meets it. */
function groundBeside(layout: MapLayout, ax: number, az: number, bx: number, bz: number, reach: number): number {
  const length = Math.hypot(bx - ax, bz - az)
  const nx = -(bz - az) / length
  const nz = (bx - ax) / length
  let top = -Infinity
  for (let k = 0; k <= 4; k += 1) {
    const x = ax + ((bx - ax) * k) / 4
    const z = az + ((bz - az) * k) / 4
    for (const side of [-1, 1]) top = Math.max(top, mapHeight(x + nx * reach * side, z + nz * reach * side, layout))
  }
  return top
}

export function tubeRoof(layout: MapLayout): readonly RoofPiece[] {
  const hit = cache.get(layout)
  if (hit) return hit
  const map = compileMap(layout)
  const tube = map.tube
  const roof = layout.tube.roofHalfWidth
  // How far the roof stops short of a skylight centre: its corners just reach the rim.
  const gapAt = (p: { x: number; z: number }) => {
    const light = map.skylights.find((s) => Math.hypot(s.p.x - p.x, s.p.z - p.z) < 1)
    return light ? Math.sqrt(Math.max(0, light.radius ** 2 - roof ** 2)) : 0
  }
  const pieces: RoofPiece[] = []
  for (let i = 1; i < tube.points.length; i += 1) {
    const a = tube.points[i - 1]
    const b = tube.points[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const dx = (b.x - a.x) / length
    const dz = (b.z - a.z) / length
    const last = i === tube.points.length - 1
    const start = gapAt(a)
    // Past the east end, far enough to cover the trench's rounded end.
    const end = last ? length + tube.halfWidth + tube.wall + 1 : length - gapAt(b)
    const count = Math.max(1, Math.ceil((end - start) / layout.tube.roofPiece))
    const step = (end - start) / count
    for (let k = 0; k < count; k += 1) {
      const s0 = start + step * k
      const s1 = s0 + step
      const ax = a.x + dx * s0
      const az = a.z + dz * s0
      const bx = a.x + dx * s1
      const bz = a.z + dz * s1
      const top = Math.max(tube.ceiling + 1, groundBeside(layout, ax, az, bx, bz, roof + 1) + 0.3)
      pieces.push({
        x: (ax + bx) / 2,
        y: (tube.ceiling + top) / 2,
        z: (az + bz) / 2,
        // A little overlap so neighbouring slabs leave no slit.
        halfLength: step / 2 + 0.3,
        halfWidth: roof,
        halfHeight: (top - tube.ceiling) / 2,
        yaw: Math.atan2(-dz, dx),
      })
    }
  }
  cache.set(layout, pieces)
  return pieces
}

/** The roof as fixed boxes for the collision world. Rock, so a blade strike from below is a crash. */
export function tubeRoofObstacles(layout: MapLayout): Obstacle[] {
  return tubeRoof(layout).map((piece) => ({
    kind: 'box',
    surface: 'rock',
    solid: true,
    cx: piece.x,
    cy: piece.y,
    cz: piece.z,
    hx: piece.halfLength,
    hy: piece.halfHeight,
    hz: piece.halfWidth,
    yaw: piece.yaw,
  }))
}

/** True when (x, z) is under a roof slab: inside the tube, out of the sky. */
export function underTubeRoof(x: number, z: number, layout: MapLayout): boolean {
  return tubeRoof(layout).some((piece) => {
    const c = Math.cos(piece.yaw)
    const s = Math.sin(piece.yaw)
    const dx = x - piece.x
    const dz = z - piece.z
    // Inverse of the yaw rotation: local x along the piece, local z across it.
    const along = dx * c - dz * s
    const across = dx * s + dz * c
    return Math.abs(along) <= piece.halfLength && Math.abs(across) <= piece.halfWidth
  })
}
