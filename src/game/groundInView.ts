import { waypointTuning } from '../config/exploration.ts'
import { playArea } from '../config/playArea.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { CameraView } from './mission.ts'
import { outsideWorld } from './playArea.ts'
import { terrainHeight } from './terrain.ts'

/**
 * Where the middle of the picture meets the ground, or null when it looks at the sky, past
 * `maxMetres`, or off the edge of the world.
 */
export function groundInView(view: CameraView, maxMetres: number = waypointTuning.maxMetres): { x: number; z: number; metres: number } | null {
  const above = (t: number) => view.y + view.dy * t - terrainHeight(view.x + view.dx * t, view.z + view.dz * t, terrainTuning)
  let near = 0
  // Steps grow with distance: what a step could miss far off is too small to see.
  for (let t = waypointTuning.stepMetres; near < maxMetres; t += Math.max(waypointTuning.stepMetres, t * waypointTuning.stepShare)) {
    const far = Math.min(t, maxMetres)
    if (above(far) > 0) {
      near = far
      continue
    }
    let low = near
    let high = far
    for (let i = 0; i < 16; i += 1) {
      const middle = (low + high) / 2
      if (above(middle) > 0) low = middle
      else high = middle
    }
    const x = view.x + view.dx * high
    const z = view.z + view.dz * high
    return outsideWorld(x, z, playArea) ? null : { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, metres: high }
  }
  return null
}
