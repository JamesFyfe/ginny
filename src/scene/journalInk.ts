/**
 * A steady hand that is not quite steady: the lines of the field journal's drawings
 * (JournalArt.tsx), as SVG paths. The same seed always draws the same line.
 */
export type Point = readonly [number, number]

/** Repeatable numbers from 0 to 1. */
export function hand(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const n = (value: number) => Math.round(value * 100) / 100

/** A line through `points`, each a little off, with the corners rounded. */
export function inkLine(points: readonly Point[], seed: number, off = 0.5): string {
  const random = hand(seed)
  const at = points.map(([x, y]) => [x + (random() - 0.5) * 2 * off, y + (random() - 0.5) * 2 * off] as const)
  let path = `M${n(at[0][0])} ${n(at[0][1])}`
  for (let i = 1; i < at.length - 1; i += 1) {
    path += `Q${n(at[i][0])} ${n(at[i][1])} ${n((at[i][0] + at[i + 1][0]) / 2)} ${n((at[i][1] + at[i + 1][1]) / 2)}`
  }
  const last = at[at.length - 1]
  return `${path}L${n(last[0])} ${n(last[1])}`
}

/** A line from `x1` to `x2` at height `y` that wanders by `off`. */
export function level(x1: number, x2: number, y: number | ((x: number) => number), seed: number, off = 0.6): string {
  const steps = Math.max(3, Math.round(Math.abs(x2 - x1) / 9))
  const height = typeof y === 'number' ? () => y : y
  return inkLine(Array.from({ length: steps + 1 }, (_, i) => {
    const x = x1 + ((x2 - x1) * i) / steps
    return [x, height(x)] as const
  }), seed, off)
}

/** The corners of an uneven stone. */
export function corners(x: number, y: number, rx: number, ry: number, seed: number, count = 9, rough = 0.1): Point[] {
  const random = hand(seed)
  const turn = random() * Math.PI
  return Array.from({ length: count }, (_, i) => {
    const angle = turn + ((i + (random() - 0.5) * 0.5) / count) * Math.PI * 2
    const reach = 1 + (random() - 0.5) * 2 * rough
    return [x + Math.cos(angle) * rx * reach, y + Math.sin(angle) * ry * reach] as const
  })
}

/** Straight edges between `points`, closed. */
export function facets(points: readonly Point[]): string {
  return `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`
}

/** A smooth closed outline round `points`. */
export function rounded(points: readonly Point[]): string {
  const middle = (i: number) => {
    const [a, b] = [points[i % points.length], points[(i + 1) % points.length]]
    return `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`
  }
  return `M${middle(points.length - 1)}${points.map(([x, y], i) => `Q${n(x)} ${n(y)} ${middle(i)}`).join('')}Z`
}
