import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { strata, strataHeight } from '../game/strata.ts'
import { cliffPixels } from './cliffTexture.ts'

/** Metres one tile covers, along the wall and up it. */
export const strataTile = { width: 80, height: strataHeight }
export const strataTexels = 1024
/** Slopes are stored over this range, metres out per metre along. */
export const strataSlopeRange = 4

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * The beds of game/strata.ts as an eroded wall, seen square on. R is how far the
 * rock stands out, G and B its slope along the wall and up it, and A each block's
 * own shade.
 */
function strataPixels(): Uint8Array {
  const size = strataTexels
  const texel = strataTile.width / size
  const out = new Float32Array(size * size)
  const data = new Uint8Array(size * size * 4)
  // The bed at each centimetre, so rows need no search.
  const steps = strataHeight * 100
  const bedAt = new Uint16Array(steps)
  strata.forEach((bed, k) => bedAt.fill(k, Math.round(bed.from * 100), Math.round(bed.to * 100)))
  const joints = strata.map((bed, k) => {
    if (!bed.joints) return null
    // Mostly short blocks with a few long unbroken runs, never an even row like bricks.
    const widths: number[] = []
    let total = 0
    while (total < strataTile.width) {
      const width = bed.joints * (0.3 + 3.2 * hash2(widths.length, k, 611) ** 2.6)
      widths.push(width)
      total += width
    }
    let along = 0
    return widths.map((width, i) => {
      const at = along / total * strataTile.width
      along += width
      const open = hash2(i, k, 614)
      return {
        at,
        // Most blocks sit a little back from the boldest. A few have fallen.
        back: hash2(i, k, 613) < 0.07 ? 0.45 : 0.3 * hash2(i, k, 612) ** 2,
        // Most joints are hairlines. A few gape.
        gap: 0.07 + 0.34 * open ** 4,
        cut: 0.1 + 0.5 * open ** 3,
        lean: 0.7 * (hash2(i, k, 616) - 0.5),
        shade: hash2(i, k, 615),
      }
    })
  })
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const noise = (n: number, m: number, seed: number) => periodicValue2(x * n / size, y * m / size, n, m, seed) - 0.5
      const broad = noise(14, 20, 301)
      const rough = noise(46, 74, 304)
      const chips = noise(90, 160, 302) + 0.5 * noise(230, 330, 303)
      // Beds pinch and swell along the wall.
      const v = ((y + 0.5) * texel + 0.42 * broad + 0.2 * rough + 0.1 * chips + strataHeight) % strataHeight
      const k = bedAt[Math.min(steps - 1, Math.floor(v * 100))]
      const bed = strata[k]
      const thick = bed.to - bed.from
      let h = bed.out
      let shade = 0.5
      let dune = 0
      const list = joints[k]
      // Hollows fill with sand and fallen rock for part of their length, so no dark line runs far.
      if (!list && bed.grain === 'plain') {
        const fill = periodicValue2(x * 5 / size, 0.5, 5, 1, 1100 + k) + 0.6 * periodicValue2(x * 17 / size, 0.5, 17, 1, 1300 + k)
        h += (0.62 - h) * smooth(0.55, 1.05, fill)
      }
      if (bed.grain === 'cobbles') {
        const lumps = Math.abs(noise(64, 84, 305)) + 0.7 * Math.abs(noise(131, 171, 306))
        h += 0.5 * (0.3 - lumps)
        shade = 0.5 + 1.1 * (0.28 - lumps)
      }
      if (bed.grain === 'dunes') {
        // Sets of sloping layers, each cut off by the one over it and leaning its own way.
        const set = Math.floor((v - bed.from) / 1.5 + 0.8 * broad)
        const lean = Math.round(58 * (hash2(set + 40, k, 617) - 0.35))
        const phase = x / size * lean + (v - bed.from) / 0.46 + 0.8 * rough
        const layer = Math.abs((phase - Math.floor(phase)) * 2 - 1)
        dune = 0.09 * (layer - 0.5)
      }
      if (list) {
        // Each ledge runs out along the wall, and starts again farther on.
        const run = periodicValue2(x * 7 / size, 0.5, 7, 1, 700 + k) + 0.5 * periodicValue2(x * 19 / size, 0.5, 19, 1, 900 + k)
        h -= (bed.grain === 'dunes' ? 0.2 : 0.5) * smooth(0.72, 1.2, run) * bed.out
        const u = ((x + 0.5) * texel + 0.3 * rough + 0.25 * chips + strataTile.width) % strataTile.width
        let j = 0
        for (let low = 0, high = list.length - 1; low <= high;) {
          const middle = (low + high) >> 1
          if (list[middle].at <= u) {
            j = middle
            low = middle + 1
          } else high = middle - 1
        }
        const block = list[j]
        const next = list[(j + 1) % list.length]
        const end = j + 1 < list.length ? next.at : strataTile.width
        const lean = v - (bed.from + bed.to) / 2
        const left = Math.abs(u - block.at - lean * block.lean) / block.gap
        const right = Math.abs(end - u + lean * next.lean) / next.gap
        const crack = Math.max(block.cut * (1 - smooth(0.2, 1.3, left)), next.cut * (1 - smooth(0.2, 1.3, right)))
        // Blocks round off at the top. Their undersides stay sharp.
        const crown = smooth(0, Math.min(0.34, 0.4 * thick), bed.to - v)
        h -= block.back + crack + 0.3 * smooth(0, 1.1, thick) * (1 - crown) - dune
        shade = block.shade + 1.4 * dune
      }
      out[i] = Math.min(1, Math.max(0, h + 0.26 * broad + 0.2 * rough + 0.15 * chips))
      data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, 0.5 + 0.34 * (shade - 0.5) + 0.7 * broad + 0.3 * rough + 0.2 * chips))
    }
  }
  const at = (x: number, y: number) => out[((y + size) % size) * size + (x + size) % size]
  const encode = (slope: number) => 128 + Math.round(127 * Math.min(1, Math.max(-1, slope / strataSlopeRange)))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      data[i] = 255 * at(x, y)
      data[i + 1] = encode((at(x + 1, y) - at(x - 1, y)) / (2 * texel))
      data[i + 2] = encode((at(x, y + 1) - at(x, y - 1)) / (2 * texel))
    }
  }
  return data
}

/** periodicValue with its own period each way. */
export function periodicValue2(x: number, y: number, nx: number, ny: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const fx = x - x0, fy = y - y0
  const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy)
  const x1 = (x0 + 1) % nx, y1 = (y0 + 1) % ny
  const a = hash2(x0 % nx, y0 % ny, seed), b = hash2(x1, y0 % ny, seed)
  const c = hash2(x0 % nx, y1, seed), d = hash2(x1, y1, seed)
  return a + (b - a) * tx + (c + (d - c) * tx - a - (b - a) * tx) * ty
}

/** How many times the broken rock repeats across its layer. */
export const cliffRepeats = 2

/**
 * Layer 0 holds the beds, layer 1 the broken rock of cliffTexture.ts. The ground's
 * shader is at the limit of sixteen textures, so the two share one.
 */
export function rockTiles() {
  const size = strataTexels
  const data = new Uint8Array(size * size * 8)
  data.set(strataPixels())
  const small = size / cliffRepeats
  const cliff = cliffPixels(small)
  for (let y = 0; y < size; y++) {
    const row = cliff.subarray((y % small) * small * 4, ((y % small) + 1) * small * 4)
    for (let n = 0; n < cliffRepeats; n++) data.set(row, (size * size + y * size + n * small) * 4)
  }
  const map = new DataArrayTexture(data, size, size, 2)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
