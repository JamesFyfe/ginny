/**
 * Layered hills: what the wind has left of beds that once covered the plain.
 * Each stands on a rubble skirt, steps up through jointed cliffs, and shows the
 * same flat beds on every side. Game/map.ts adds them to the ground, and the
 * colours and the shader read `hillCover` to draw the bands.
 */
import type { MapHill } from '../config/map.ts'
import { fbm, hash2 } from './noise.ts'

export type Hill = {
  x: number
  z: number
  rx: number
  ry: number
  cos: number
  sin: number
  height: number
  crag: number
  seed: number
  /** Joint planes that square off the outline. */
  planes: { c: number; s: number; k: number }[]
  /** Where its cliffs stand, as a share of the way from top to foot, each with its share of the climb and how steep it is. */
  cliffs: { at: number; share: number; width: number; seed: number }[]
  /** How far off the middle its top sits, in half-widths, and how it tilts. */
  lean: { u: number; v: number }
  /** Metres one bed and its ledge take up. */
  bed: number
  dip?: { from: number; to: number; x: number; z: number; slope: number }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export function compileHill(hill: MapHill): Hill {
  const yaw = -(hill.yaw ?? 0)
  const turn = hash2(hill.seed, 1, 7) * Math.PI
  // Sheer hills have one or two tall faces, worn ones several low steps, no two alike.
  const count = 1 + Math.floor((2.6 - 1.2 * hill.crag) * hash2(hill.seed, 2, 14) + 0.9)
  const cliffs = Array.from({ length: count }, (_, k) => ({
    at: 0.27 + (0.36 * (k + 0.15 + 0.8 * hash2(hill.seed, k, 15))) / count,
    share: 0.5 + hash2(hill.seed, k, 16),
    width: (0.19 - 0.13 * hill.crag) * (0.7 + 0.8 * hash2(hill.seed, k, 17)),
    seed: hill.seed * 31 + 11 + k,
  }))
  const total = cliffs.reduce((sum, cliff) => sum + cliff.share, 0)
  for (const cliff of cliffs) cliff.share /= total
  const aim = hash2(hill.seed, 3, 18) * Math.PI * 2
  const off = 0.05 + 0.15 * hash2(hill.seed, 4, 18)
  return {
    cliffs,
    lean: { u: off * Math.cos(aim), v: off * Math.sin(aim) },
    x: hill.at[0],
    z: -hill.at[1],
    rx: hill.rx,
    ry: hill.ry,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
    height: hill.height,
    crag: hill.crag,
    seed: hill.seed * 31,
    planes: [0, 1, 2, 3].map((k) => {
      const angle = turn + (k + 0.55 * (hash2(hill.seed, k, 8) - 0.5)) * (Math.PI / 4)
      return { c: Math.cos(angle), s: Math.sin(angle), k: 0.94 + 0.3 * hash2(hill.seed, k, 9) }
    }),
    bed: Math.min(11, Math.max(4.5, hill.height / 6)),
    dip: hill.dip && {
      from: hill.dip.from,
      to: hill.dip.to,
      x: Math.cos(hill.dip.toward),
      z: -Math.sin(hill.dip.toward),
      slope: hill.dip.slope,
    },
  }
}

/** Share of its full height a hill reaches at a point, 0 at the foot and about 1 on top. */
export function hillRise(x: number, z: number, hill: Hill): number {
  const dx = x - hill.x
  const dz = z - hill.z
  const u = (dx * hill.cos + dz * hill.sin) / hill.rx
  const v = (-dx * hill.sin + dz * hill.cos) / hill.ry
  const r = Math.hypot(u, v)
  if (r >= 1) return 0
  const size = Math.min(hill.rx, hill.ry)
  // The top sits to one side, so one flank is long and the other short and steep.
  const pull = 1 - r
  const cu = u - hill.lean.u * pull
  const cv = v - hill.lean.v * pull
  let block = 0
  for (const plane of hill.planes) block = Math.max(block, Math.abs(cu * plane.c + cv * plane.s) * plane.k)
  const round = Math.hypot(cu, cv)
  const joint = fbm(x, z, size * 0.7, 4, hill.seed)
  const cracks = fbm(x, z, 11, 3, hill.seed + 3)
  const edges = smoothstep(0.02, 0.16, r)
  const shape = round + (block - round) * (0.3 + 0.45 * hill.crag)
  // Gullies run in from the foot and leave blunt spurs between them.
  const gully = Math.max(0, 1 - Math.abs(fbm(x, z, size * 0.55, 3, hill.seed + 5)) * 4)
  const wall = shape + edges * (0.3 * joint + 0.045 * cracks + 0.17 * gully * smoothstep(0.12, 0.5, r))
  // Rubble banks up against the cliffs, steepest where it meets them.
  const skirt = 1 - smoothstep(0.1, 1, wall)
  let steps = 0
  for (const cliff of hill.cliffs) {
    const edge = cliff.at + 0.1 * fbm(x, z, size * 0.8, 2, cliff.seed)
    steps += cliff.share * (1 - smoothstep(edge - cliff.width, edge, wall))
  }
  const share = 0.22 + 0.33 * hill.crag
  const rise = (1 - share) * skirt * (0.45 + 0.55 * skirt) + share * steps
  // Worn tops are domed and broken, not flat.
  const crown = (0.05 + 0.05 * (1 - hill.crag)) * (joint - 1.4 * (cu * hill.lean.u + cv * hill.lean.v) / 0.2)
  return Math.max(0, rise + edges * skirt * (crown + 0.022 * cracks)) * (1 - smoothstep(0.82, 1, r))
}

/** Metres to take off a height so points on the same bed share a level: 0 where the beds lie flat. */
export function dipOffset(x: number, z: number, height: number, hill: Hill): number {
  if (!hill.dip) return 0
  const { from, to, slope } = hill.dip
  const tilted = smoothstep(from - 1.5, from + 1.5, height) * (1 - smoothstep(to - 1.5, to + 1.5, height))
  return -tilted * slope * ((x - hill.x) * hill.dip.x + (z - hill.z) * hill.dip.z)
}

/**
 * Resistant beds stand out as ledges and the soft ones between wear back. `room`
 * is how many metres there are to the nearer of the foot and the top: the ledges
 * fade out toward both.
 */
export function ledges(x: number, z: number, height: number, bed: number, room: number, offset = 0): number {
  const level = (height - offset + 1.4 * fbm(x, z, 48, 3, 950)) / bed
  const phase = level - Math.floor(level)
  const ledge = smoothstep(0.24, 0.76, phase) - phase
  return height + smoothstep(0, bed * 0.9, room) * (0.4 * bed * ledge + 0.11 * bed * fbm(x, z, 6, 3, 951))
}
