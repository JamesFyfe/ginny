/**
 * Paints the ground radar's picture into plain pixels: one column of ground, top to bottom,
 * from what lies under a point (src/game/survey.ts). Rock is dim warm layers, ice a bright cold
 * band, a hollow a black arch with bright edges, and with no signal it is all static.
 */
import { fbm } from '../game/noise.ts'
import { underground } from '../game/survey.ts'

/** RGBA pixels, as ImageData holds them. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

const look = {
  rock: [20, 15, 13],
  layer: [150, 98, 60],
  ice: [178, 226, 250],
  hollow: [4, 4, 6],
  rim: [255, 214, 150],
  surface: [235, 214, 190],
  layers: 5,
  /** Metres: a layer's softness, and the bright rims of a hollow. */
  layerWidth: 0.11,
  rimWidth: 0.22,
  speckle: 0.16,
  static: 150,
} as const

type Rgb = readonly [number, number, number]

/** The layers' depths under a point: they rise and dip together, so they read as beds. */
function layerDepths(x: number, z: number, depth: number, out: number[]): number[] {
  const dip = fbm(x, z, 46, 2, 910)
  for (let i = 0; i < look.layers; i += 1) {
    out[i] = ((i + 0.75) * depth) / look.layers + dip * (0.3 + 0.12 * i) + 0.18 * fbm(x, z, 15, 1, 911 + i)
  }
  return out
}

const beds: number[] = []
const pixel: [number, number, number] = [0, 0, 0]

function set(to: Rgb, share = 1): void {
  for (let c = 0; c < 3; c += 1) pixel[c] += (to[c] - pixel[c]) * share
}

/**
 * Column `column` of `pixels`: the ground under (x, z), `depth` metres from top to bottom.
 * `clear` 1 is the whole picture, 0 only static. `random` gives 0..1.
 */
export function paintColumn(pixels: Pixels, column: number, x: number, z: number, inside: boolean, depth: number, clear: number, random: () => number = Math.random): void {
  const { data, width, height } = pixels
  const seen = clear > 0
  const { ice, hollow } = seen ? underground(x, z, inside) : { ice: null, hollow: null }
  if (seen) layerDepths(x, z, depth, beds)
  for (let row = 0; row < height; row += 1) {
    const d = ((row + 0.5) / height) * depth
    const at = (row * width + column) * 4
    pixel[0] = look.rock[0]
    pixel[1] = look.rock[1]
    pixel[2] = look.rock[2]
    if (seen) {
      const fade = Math.exp((-0.9 * d) / depth)
      let bright = 0
      for (let i = 0; i < look.layers; i += 1) bright = Math.max(bright, (1 - 0.1 * i) * Math.exp(-(((d - beds[i]) / look.layerWidth) ** 2)))
      set(look.layer, bright * fade * 0.8)
      if (ice && d >= ice.depth && d <= ice.depth + ice.thickness) {
        // Brightest where the echo first comes back, then glowing down to its floor.
        const into = (d - ice.depth) / Math.max(0.2, ice.thickness)
        set(look.ice, 0.98 - 0.42 * Math.min(1, into * 1.4))
      }
      if (hollow && d >= hollow.depth - look.rimWidth && d <= hollow.depth + hollow.height + look.rimWidth) {
        const open = d >= hollow.depth && d <= hollow.depth + hollow.height
        set(open ? look.hollow : look.rim, open ? 1 : d < hollow.depth ? 1 : 0.55)
      }
      if (row === 0) set(look.surface, 0.9)
      const speckle = 1 + (random() - 0.5) * 2 * look.speckle
      for (let c = 0; c < 3; c += 1) pixel[c] *= speckle
    }
    if (clear < 1) {
      const grey = random() * look.static
      set([grey, grey, grey * 0.96], seen ? 1 - clear : 1)
    }
    data[at] = pixel[0]
    data[at + 1] = pixel[1]
    data[at + 2] = pixel[2]
    data[at + 3] = 255
  }
}

/** The ground across Ginny's path, left to right: `swath` metres to each side of her, square to her heading. */
export function paintAcross(pixels: Pixels, x: number, z: number, headingDeg: number, swath: number, inside: boolean, depth: number, clear: number, random?: () => number): void {
  const heading = (headingDeg * Math.PI) / 180
  for (let column = 0; column < pixels.width; column += 1) {
    const off = (((column + 0.5) / pixels.width) * 2 - 1) * swath
    paintColumn(pixels, column, x + Math.cos(heading) * off, z + Math.sin(heading) * off, inside, depth, clear, random)
  }
}
