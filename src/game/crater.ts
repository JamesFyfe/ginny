/**
 * The shape the meteorite leaves (src/config/meteorite.ts): a small crater with a raised rim, and
 * dark streaks where the blast swept the dust off. The ground under it never changes: the rim is
 * a mesh standing on it, drawn by src/scene/Meteorite.tsx and solid in physics.ts once it has hit.
 * Metres from the crater's middle, x east, z south.
 */
import { meteoriteLook } from '../config/meteorite.ts'
import { terrainTuning } from '../config/tuning.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from './heightTiles.ts'
import { impactSite } from './meteorite.ts'
import { fbm, hash2 } from './noise.ts'
import { createTerrain } from './terrain.ts'
import type { RockMesh } from './tube.ts'
import { clamp } from './vec.ts'

const { crater, streaks } = meteoriteLook
const seed = 6151
/** How far over the ground the mesh lies where it is thinnest, m. */
const lift = 0.02

function smooth(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

/** How high the crater stands over the ground round it at (x, z), m. 0 on its floor and beyond its skirt. */
export function craterHeight(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  // Never quite round, and the crest is notched.
  const wobble = fbm(Math.cos(angle) * 2, Math.sin(angle) * 2, 1.6, 2, seed)
  const r = Math.hypot(x, z) / (1 + 0.09 * wobble)
  const crest = crater.rim * (1 + 0.45 * fbm(Math.cos(angle) * 5, Math.sin(angle) * 5, 1.4, 2, seed + 1))
  if (r <= crater.radius) return crest * smooth(0.42 * crater.radius, crater.radius, r)
  const out = (r - crater.radius) / crater.skirt
  return out >= 1 ? 0 : crest * (1 - out) ** 2.2
}

/** The crater as a mesh in the world, over the ground as it is drawn. `shade` runs from 0 where the skirt meets the swept ground, through 1 on the crest, to 2 on the floor. */
export function craterMesh(): RockMesh & { shade: Float32Array } {
  const terrain = createTerrain(terrainTuning)
  const spokes = 56
  const reach = (crater.radius + crater.skirt) * 1.08
  const rings = [0, 0.12, 0.24, 0.32, 0.4, 0.46, 0.52, 0.6, 0.7, 0.82, 1].map((share) => share * reach)
  const positions: number[] = []
  const shade: number[] = []
  const index: number[] = []
  rings.forEach((r, j) => {
    for (let i = 0; i < spokes; i += 1) {
      const angle = (i / spokes) * Math.PI * 2
      const x = Math.cos(angle) * r
      const z = Math.sin(angle) * r
      const [wx, wz] = [impactSite.x + x, impactSite.z + z]
      const ground = tileSurfaceHeight(heightTile(terrain, tileIndex(wx), tileIndex(wz)), wx, wz)
      const last = j === rings.length - 1
      const clods = last ? 0 : 0.05 * fbm(wx, wz, 0.45, 2, seed + 2)
      // The outer edge runs into the ground, so no step shows.
      positions.push(wx, ground + (last ? -0.05 : lift + craterHeight(x, z) + Math.max(0, clods)), wz)
      shade.push(r < crater.radius ? 2 - smooth(crater.radius * 0.45, crater.radius, r) : 1 - smooth(crater.radius, reach * 0.94, r + 0.5 * clods * 20))
      if (last) continue
      const [a, b] = [j * spokes + i, j * spokes + ((i + 1) % spokes)]
      index.push(a, b, a + spokes, b, b + spokes, a + spokes)
    }
  })
  return { positions: new Float32Array(positions), indices: new Uint32Array(index), shade: new Float32Array(shade) }
}

/** How much dust the blast swept off at (x, z), 0..1: bare round the crater, then in rays that thin out. */
export function blastAt(x: number, z: number): number {
  const r = Math.hypot(x, z)
  if (r >= streaks.reach) return 0
  const angle = Math.atan2(z, x)
  const rough = fbm(x, z, 5, 3, seed + 3)
  let ray = 0
  for (let k = 0; k < streaks.count; k += 1) {
    const at = ((k + 0.75 * hash2(k, 1, seed)) / streaks.count) * Math.PI * 2
    const length = streaks.reach * (0.35 + 0.65 * hash2(k, 2, seed) ** 0.8)
    // About as wide all the way in metres, so narrower in angle further out.
    const wide = (0.8 + 1.5 * hash2(k, 3, seed)) * (1 + r / 26)
    const bend = 0.09 * (hash2(k, 4, seed) - 0.5) * (r / streaks.reach)
    let off = angle - at - bend
    off -= Math.PI * 2 * Math.round(off / (Math.PI * 2))
    if (Math.abs(off) > 1.2) continue
    const across = (r * Math.sin(off)) / wide
    ray = Math.max(ray, Math.exp(-across * across) * (1 - smooth(length * 0.45, length, r)))
  }
  const near = 1 - smooth(crater.radius * 2.2, crater.radius * 5.5, r + rough * 5)
  const halo = 0.3 * (1 - smooth(8, streaks.reach * 0.6, r + rough * 12))
  return clamp(Math.max(near * 0.95, ray * (0.78 + 0.6 * rough), halo) * (1 - smooth(streaks.reach * 0.85, streaks.reach, r)), 0, 1)
}

/** Stones thrown out of the crater: where they lie, m from its middle, and their size. */
export const craterStones: readonly { x: number; z: number; size: number; turn: number }[] = Array.from({ length: 70 }, (_, i) => {
  const angle = hash2(i, 11, seed) * Math.PI * 2
  const r = crater.radius * (1.05 + 9 * hash2(i, 12, seed) ** 2.2)
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r, size: 0.04 + 0.15 * hash2(i, 13, seed) ** 3, turn: hash2(i, 14, seed) * 6.28 }
})
