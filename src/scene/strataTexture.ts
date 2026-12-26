import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { hash2 } from '../game/noise.ts'
import { lavaBeds, strata, strataFoot, strataHeight, strataSlabs, strataTop, type Bed } from '../game/strata.ts'
import { cliffPixels } from './cliffTexture.ts'

/** Metres one tile covers, along the wall and up it. */
export const strataTile = { width: 84, height: strataHeight }
export const strataTexels = 1024
/** Slopes are stored over this range, metres out per metre along. */
export const strataSlopeRange = 4

/** What each layer of rockTiles holds: the lake and river beds in slabs, bottom to top, then lava, then the broken rock of cliffTexture.ts. */
export const rockLayers = { slabs: strataSlabs, lava: strataSlabs, cliff: strataSlabs + 1 } as const

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Adds noise of `n` by `m` cells over the whole tile to `out`, -0.5 to 0.5 times `share`. The same as periodicValue2, a row at a time. */
function addNoise(out: Float32Array, n: number, m: number, seed: number, share = 1) {
  const size = strataTexels
  const cells = new Float32Array((n + 1) * (m + 1))
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) cells[j * (n + 1) + i] = share * (hash2(i % n, j % m, seed) - 0.5)
  const column = new Uint16Array(size)
  const across = new Float32Array(size)
  for (let x = 0; x < size; x++) {
    const at = x * n / size
    column[x] = Math.floor(at)
    const f = at - column[x]
    across[x] = f * f * (3 - 2 * f)
  }
  const row = new Float32Array(n + 1)
  for (let y = 0; y < size; y++) {
    const at = y * m / size
    const j = Math.floor(at)
    const f = at - j
    const up = f * f * (3 - 2 * f)
    for (let i = 0; i <= n; i++) row[i] = cells[j * (n + 1) + i] * (1 - up) + cells[(j + 1) * (n + 1) + i] * up
    for (let x = 0; x < size; x++) out[y * size + x] += row[column[x]] + (row[column[x] + 1] - row[column[x]]) * across[x]
  }
  return out
}

type Noise = { broad: Float32Array; rough: Float32Array; chips: Float32Array; lumps: Float32Array }

/** The noise every layer is worn by. It runs on from the top of one slab to the foot of the next. */
function wear(): Noise {
  const blank = () => new Float32Array(strataTexels ** 2)
  const lumps = addNoise(blank(), 64, 84, 305)
  const small = addNoise(blank(), 131, 171, 306)
  for (let i = 0; i < lumps.length; i++) lumps[i] = Math.abs(lumps[i]) + 0.7 * Math.abs(small[i])
  return {
    broad: addNoise(blank(), 14, 20, 301),
    rough: addNoise(blank(), 46, 74, 304),
    chips: addNoise(addNoise(blank(), 90, 160, 302), 230, 330, 303, 0.5),
    lumps,
  }
}

type Block = { at: number; back: number; gap: number; cut: number; lean: number; shade: number; top: number }

/** The blocks a bed breaks into, left to right along the tile. */
function blocksOf(bed: Bed, k: number): Block[] | null {
  if (!bed.joints) return null
  const columns = bed.grain === 'columns'
  // Mostly short blocks with a few long unbroken runs, never an even row like bricks. Columns are nearly alike.
  const widths: number[] = []
  let total = 0
  while (total < strataTile.width) {
    const share = hash2(widths.length, k, 611)
    const width = bed.joints * (columns ? 0.5 + 1.1 * share ** 1.4 : 0.3 + 3.2 * share ** 2.6)
    widths.push(width)
    total += width
  }
  let along = 0
  return widths.map((width, i) => {
    const at = along / total * strataTile.width
    along += width
    const open = hash2(i, k, 614)
    const fallen = hash2(i, k, 613)
    return {
      at,
      // Most blocks sit a little back from the boldest. A few have fallen.
      back: columns ? 0.1 * hash2(i, k, 612) + 0.14 * hash2(Math.floor(i / 5), k, 621) : fallen < 0.07 ? 0.45 : 0.3 * hash2(i, k, 612) ** 2,
      // Most joints are hairlines. A few gape.
      gap: columns ? 0.1 + 0.2 * open ** 3 : 0.07 + 0.34 * open ** 4,
      cut: columns ? 0.05 + 0.42 * open ** 2.5 : 0.1 + 0.5 * open ** 3,
      lean: (columns ? (bed.joints < 1 ? 0.5 : 0.09) : 0.7) * (hash2(i, k, 616) - 0.5),
      shade: hash2(i, k, 615),
      // Columns snap off, in clumps, and leave a stump. Share of the bed's thickness left standing.
      top: columns && hash2(Math.floor(i / 4), k, 618) < 0.3 ? 0.25 + 0.75 * hash2(i, k, 619) : 2,
    }
  })
}

/**
 * One layer of beds as an eroded wall, seen square on, written into `data` from `offset`.
 * `bottom` is the level of the lowest row. Past the ends of `beds` they start again if they
 * are to repeat, and otherwise the last one goes on. R is how far
 * the rock stands out, G and B its slope along the wall and up it, and A each block's own shade.
 */
function strataPixels(data: Uint8Array, offset: number, beds: readonly Bed[], bottom: number, noise: Noise, seed: number, repeats: boolean) {
  const size = strataTexels
  const texel = strataTile.width / size
  const out = new Float32Array(size * size)
  const foot = beds[0].from
  const span = beds.at(-1)!.to - foot
  // The bed at each centimetre, so rows need no search.
  const steps = Math.round(span * 100)
  const bedAt = new Uint16Array(steps)
  beds.forEach((bed, k) => bedAt.fill(k, Math.round((bed.from - foot) * 100), Math.round((bed.to - foot) * 100)))
  const blocks: (Block[] | null)[] = []
  /** How far each bed has filled in, or run out, along the wall. */
  const runs: Float32Array[] = []
  const prepare = (k: number) => {
    const id = seed + k
    const list = blocks[k] = blocksOf(beds[k], id)
    runs[k] = Float32Array.from({ length: size }, (_, x) => {
      const wave = (n: number, salt: number) => periodicValue2(x * n / size, 0.5, n, 1, salt + id)
      if (beds[k].grain === 'columns') return 0
      return list ? smooth(0.72, 1.2, wave(7, 1700) + 0.5 * wave(19, 2900)) : smooth(0.55, 1.05, wave(5, 4100) + 0.6 * wave(17, 5300))
    })
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const broad = noise.broad[i], rough = noise.rough[i], chips = noise.chips[i]
      // Beds pinch and swell along the wall.
      const rise = bottom - foot + (y + 0.5) * texel + 0.42 * broad + 0.2 * rough + 0.1 * chips
      const v = repeats ? rise % span : rise
      const k = bedAt[Math.min(steps - 1, Math.max(0, Math.floor(v * 100)))]
      if (!runs[k]) prepare(k)
      const bed = beds[k]
      const thick = bed.to - bed.from
      const up = v + foot - bed.from
      let h = bed.out
      let shade = 0.5
      let dune = 0
      const list = blocks[k]
      const run = runs[k][x]
      // Hollows fill with sand and fallen rock for part of their length, so no dark line runs far.
      if (!list && bed.grain === 'plain') h += (0.62 - h) * run
      if (bed.grain === 'cobbles') {
        const lumps = noise.lumps[i]
        h += 0.5 * (0.3 - lumps)
        shade = 0.5 + 1.1 * (0.28 - lumps)
      }
      if (bed.grain === 'dunes') {
        // Sets of sloping layers, each cut off by the one over it and leaning its own way.
        const set = Math.floor(up / 1.5 + 0.8 * broad)
        const lean = Math.round(58 * (hash2(set + 40, k, 617) - 0.35))
        const phase = x / size * lean + up / 0.46 + 0.8 * rough
        const layer = Math.abs((phase - Math.floor(phase)) * 2 - 1)
        dune = 0.09 * (layer - 0.5)
      }
      if (list) {
        // Each ledge runs out along the wall, and starts again farther on.
        h -= (bed.grain === 'dunes' ? 0.2 : 0.5) * run * bed.out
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
        const lean = up - thick / 2
        const left = Math.abs(u - block.at - lean * block.lean) / block.gap
        const right = Math.abs(end - u + lean * next.lean) / next.gap
        const crack = Math.max(block.cut * (1 - smooth(0.2, 1.3, left)), next.cut * (1 - smooth(0.2, 1.3, right)))
        shade = block.shade + 1.4 * dune
        if (bed.grain === 'columns') {
          // Each column is cut across by joints of its own, and the snapped ones end in a stump.
          const part = up / (1.6 + 3 * block.shade) + 11 * block.back
          const across = Math.abs(part - Math.floor(part) - 0.5) * 2
          h -= block.back + crack + 0.08 * smooth(0.9, 1, across)
          if (up > block.top * thick) h -= 0.34
          shade += 0.35 * (hash2(j, Math.floor(part), 620) - 0.5)
        } else {
          // Blocks round off at the top. Their undersides stay sharp.
          const crown = smooth(0, Math.min(0.34, 0.4 * thick), thick - up)
          h -= block.back + crack + 0.3 * smooth(0, 1.1, thick) * (1 - crown) - dune
        }
      }
      // Lake beds are soft, and worn smoother.
      const worn = bed.facies === 'lake' ? 0.72 : 1
      out[i] = Math.min(1, Math.max(0, h + worn * (0.26 * broad + 0.2 * rough + 0.15 * chips)))
      data[offset + i * 4 + 3] = 255 * Math.min(1, Math.max(0, 0.5 + 0.34 * (shade - 0.5) + 0.7 * broad + 0.3 * rough + 0.2 * chips))
    }
  }
  const mask = size - 1
  const scale = 127 / (strataSlopeRange * 2 * texel)
  const encode = (rise: number) => 128 + Math.round(Math.min(127, Math.max(-127, rise * scale)))
  for (let y = 0; y < size; y++) {
    const row = y * size, over = ((y + 1) & mask) * size, under = ((y - 1) & mask) * size
    for (let x = 0; x < size; x++) {
      const i = offset + (row + x) * 4
      data[i] = 255 * out[row + x]
      data[i + 1] = encode(out[row + ((x + 1) & mask)] - out[row + ((x - 1) & mask)])
      data[i + 2] = encode(out[over + x] - out[under + x])
    }
  }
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
 * The rock of the cliffs in one array texture, by rockLayers. The ground's shader is at
 * the limit of sixteen textures, so they share one.
 */
export function rockTiles() {
  const size = strataTexels
  const layerBytes = size * size * 4
  const layers = rockLayers.cliff + 1
  const data = new Uint8Array(layerBytes * layers)
  const noise = wear()
  for (let n = 0; n < rockLayers.slabs; n++) strataPixels(data, n * layerBytes, strata, strataFoot + n * strataHeight, noise, 0, false)
  // The shader finds a level at the same row of every layer.
  strataPixels(data, rockLayers.lava * layerBytes, lavaBeds, strataTop, noise, 500, true)
  const small = size / cliffRepeats
  const cliff = cliffPixels(small)
  for (let y = 0; y < size; y++) {
    const row = cliff.subarray((y % small) * small * 4, ((y % small) + 1) * small * 4)
    for (let n = 0; n < cliffRepeats; n++) data.set(row, rockLayers.cliff * layerBytes + (y * size + n * small) * 4)
  }
  const map = new DataArrayTexture(data, size, size, layers)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
