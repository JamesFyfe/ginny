/**
 * Percy's planned route is straight pieces between points. This rounds it: each place on the
 * line is the average of the line around it, nearer parts counting for more, so corners become
 * bends whose steering comes on and goes off smoothly. Metres are still measured along the
 * straight pieces, so stops, saves and everything else placed by distance stay where they are.
 */
type P = { x: number; z: number }

export type StraightLine = {
  points: readonly P[]
  /** Metres along the line at each point. */
  cumulative: readonly number[]
}

export type RoundPoint = {
  x: number
  z: number
  /** The way it runs here. Shorter than 1 in a bend, which cuts the corner. */
  dx: number
  dz: number
}

/** Metres along the line at each of its points. */
export function lineCumulative(points: readonly P[]): number[] {
  const out = [0]
  for (let i = 1; i < points.length; i += 1) {
    out.push(out[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
  }
  return out
}

/** Index of the straight piece containing `s` metres. */
function pieceAt(cumulative: readonly number[], s: number): number {
  let lo = 0
  let hi = cumulative.length - 2
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (cumulative[mid] <= s) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Unit direction of piece `i`; nothing for a piece with no length. */
function direction({ points, cumulative }: StraightLine, i: number): P {
  const length = cumulative[i + 1] - cumulative[i]
  if (!(length > 0)) return { x: 0, z: 0 }
  return { x: (points[i + 1].x - points[i].x) / length, z: (points[i + 1].z - points[i].z) / length }
}

/**
 * The rounded line `s` metres along, averaged over `reach` metres either side. A corner nearer
 * than that to either end is averaged over less, so the line still starts and finishes on its
 * end points.
 */
export function roundPoint(line: StraightLine, s: number, reach: number): RoundPoint {
  const { points, cumulative } = line
  const total = cumulative[cumulative.length - 1]
  const piece = pieceAt(cumulative, s)
  const way = direction(line, piece)
  const into = s - cumulative[piece]
  const out = { x: points[piece].x + way.x * into, z: points[piece].z + way.z * into, dx: way.x, dz: way.z }
  // Each corner within reach pulls the line toward its inside: the average of a straight line
  // is the line itself, so only the changes of direction count.
  const pull = (corner: number, side: 1 | -1) => {
    const w = Math.min(reach, cumulative[corner], total - cumulative[corner])
    const left = w - Math.abs(s - cumulative[corner])
    if (!(left > 0)) return
    const before = direction(line, corner - 1)
    const after = direction(line, corner)
    const shift = left ** 3 / (6 * w * w)
    const rate = (side * left * left) / (2 * w * w)
    out.x += (after.x - before.x) * shift
    out.z += (after.z - before.z) * shift
    out.dx += (after.x - before.x) * rate
    out.dz += (after.z - before.z) * rate
  }
  for (let i = piece; i > 0 && s - cumulative[i] < reach; i -= 1) pull(i, -1)
  for (let i = piece + 1; i < points.length - 1 && cumulative[i] - s < reach; i += 1) pull(i, 1)
  return out
}
