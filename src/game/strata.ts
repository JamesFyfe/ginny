/**
 * The beds of the layered cliffs, bottom to top. Each kind of rock comes once, as the
 * country was built. The beds climb east with the land they were laid down on (`bedTilt`):
 * - lake beds up to the old lake's level, lying nearly flat: mudstone and thin plates, with pale sulfate seams;
 * - river beds over them, which slope with the plateau and so meet the lake beds at an angle: cliffs of cross-bedded sandstone, ledges, rubbly channel gravel
 *   and thin red mudstone, each river's deposit unlike the next;
 * - in the east, lava on top: flows of dark basalt, jointed into columns, rubble between them.
 * Differential erosion shapes them: hard beds stand out and break into blocks along
 * joints, soft ones wear back.
 * The shader's relief and colours and the ledges cut into the ground's mesh all read
 * this column, so they agree on where each bed is.
 */
import { hash2 } from './noise.ts'

/** How a bed's face looks: plain, laid down as sloping dune faces, full of cobbles, or cooled into upright columns. */
export type Grain = 'plain' | 'dunes' | 'cobbles' | 'columns'
export type Facies = 'lake' | 'river' | 'lava'

export type Bed = {
  /** Metres above the datum. */
  from: number
  to: number
  /** How far it stands out, 0 the deepest hollow and 1 the boldest ledge. */
  out: number
  /** Metres between its joints, or 0 where it crumbles instead of breaking into blocks. */
  joints: number
  grain: Grain
  facies: Facies
  /** Multiplies the colour of the cliff, linear. */
  tint: readonly [number, number, number]
}

/** Metres where one kind of rock gives way to the next. */
export const contacts = { river: 58, lava: 285 } as const
/** The lava thins out westward: it fades in between these metres east. */
export const lavaFadeIn = { from: 1950, to: 2250 } as const
/** Round the lava tube's mouth it fills an old valley down to `base`, over these metres from the lip. */
export const lavaFill = { base: 205, from: 90, to: 170 } as const

/** Metres of the column one layer of the shader's texture holds. */
export const strataHeight = 84
/** Layers that hold the lake and river beds, and the level the lowest starts at. */
export const strataSlabs = 5
export const strataFoot = -36
export const strataTop = strataFoot + strataSlabs * strataHeight
/** Metres between the deepest hollow and the boldest ledge. */
export const strataDepth = 1.15

/** The beds rise and fall gently across the country: metres, and turns per metre east and south. */
export const strataWaves = [
  { height: 0.8, east: 0.033, south: 0.021 },
  { height: 2.6, east: 0.0083, south: -0.0117 },
] as const
/** Rivers and lava scoured what they buried, so the contacts are uneven. The beds near them follow, out to `contactReach` metres. */
export const contactWaves = [
  { height: 1.5, east: 0.071, south: 0.058 },
  { height: 0.9, east: -0.151, south: 0.137 },
  { height: 0.4, east: 0.33, south: 0.29 },
] as const
export const contactReach = 14

const waveAt = (waves: typeof strataWaves | typeof contactWaves, x: number, z: number) => {
  let sum = 0
  for (const wave of waves) sum += wave.height * Math.sin(x * wave.east + z * wave.south)
  return sum
}

/**
 * How the beds climb eastward, metres up per metre: as the plateau does from the lake shore to
 * the narrows. They ease in and out over `round`. The river beds also dip a little north, out to
 * where the lava lies level on them, and are placed so a level there is a height.
 */
export const bedTilt = {
  river: { from: -300, to: 1230, round: 150, slope: 0.17 },
  lake: { from: -300, to: 450, round: 100, slope: 0.064 },
  north: { from: 1100, to: 2700, slope: 0.03, fade: [1230, 1900] },
} as const

const eased = (d: number, round: number) => (d <= -round ? 0 : d >= round ? d : (d + round) ** 2 / (4 * round))
const climb = (x: number, { from, to, round, slope }: typeof bedTilt.river | typeof bedTilt.lake) =>
  slope * (eased(x - from, round) - eased(x - to, round))

/** Metres the river beds have climbed at a point, from the lake shore. */
export function bedClimb(x: number, z: number): number {
  const { from, to, slope, fade } = bedTilt.north
  const t = Math.min(1, Math.max(0, (x - fade[0]) / (fade[1] - fade[0])))
  return climb(x, bedTilt.river) - slope * Math.min(to - from, Math.max(0, -z - from)) * (1 - t * t * (3 - 2 * t))
}

/** The river beds' level less the height, at the lake shore. */
export const riverFoot = bedTilt.river.slope * (bedTilt.river.to - bedTilt.river.from)

/**
 * A point's level in each set of beds, and how many metres it lies above the lake beds' top.
 * `dip`: metres the beds are tilted up there.
 */
export function strataLevels(x: number, y: number, z: number, dip = 0) {
  const even = evenLevel(x, y, z, dip)
  return { above: even - contacts.river, lake: even - climb(x, bedTilt.lake), river: even - bedClimb(x, z) + riverFoot }
}

/** Level among the beds at a world point. */
export function strataLevel(x: number, y: number, z: number, dip = 0): number {
  const { above, lake, river } = strataLevels(x, y, z, dip)
  return above < 0 ? lake : river
}

function evenLevel(x: number, y: number, z: number, dip: number): number {
  const level = y - dip + waveAt(strataWaves, x, z)
  let near = 0
  for (const contact of [contacts.river, contacts.lava]) {
    near += Math.max(0, 1 - ((level - contact) / contactReach) ** 2) ** 2
  }
  return near ? level + near * waveAt(contactWaves, x, z) : level
}

type Tint = Bed['tint']
const tints = {
  silt: [1.16, 1.32, 1.4],
  redSilt: [1.12, 1.05, 1.02],
  plates: [0.86, 1.02, 1.12],
  sulfate: [1.8, 2, 2.1],
  sandstone: [1.66, 1.55, 1.34],
  ledges: [1.06, 0.94, 0.82],
  parting: [1.1, 0.86, 0.73],
  gravel: [0.94, 0.88, 0.84],
  basalt: [1, 1, 1],
  clinker: [1.16, 1.06, 0.98],
} as const satisfies Record<string, Tint>

function layer(facies: Facies, seed: number) {
  const beds: Bed[] = []
  let at = 0
  let n = 0
  /** Every package of beds has a cast of its own. */
  let cast: Tint = [1, 1, 1]
  const random = () => hash2(n++, seed, 4021)
  const between = (a: number, b: number) => a + (b - a) * random()
  const lay = (thickness: number, out: number, joints: number, tint: Tint, grain: Grain = 'plain') => {
    beds.push({ from: at, to: at + thickness, out, joints, tint: [tint[0] * cast[0], tint[1] * cast[1], tint[2] * cast[2]], grain, facies })
    at += thickness
  }
  return {
    recast() {
      const light = between(0.88, 1.12), warm = between(-0.05, 0.05)
      cast = [light * (1 + warm), light, light * (1 - warm)]
    },
    /** Soft and smooth, with a harder bed or none. */
    mudstone(thickness: number, red = false) {
      const tint = red ? tints.redSilt : tints.silt
      const split = between(0.3, 0.75)
      lay(thickness * split, between(0.46, 0.52), 0, tint)
      lay(between(0.16, 0.3), between(0.58, 0.66), between(1.2, 3), tint)
      lay(thickness * (1 - split), between(0.44, 0.52), 0, tint)
    },
    /** Thin plates, as in Gale crater: fine lines, all standing about as far out. */
    plates(count: number) {
      for (let i = 0; i < count; i += 1) {
        lay(between(0.16, i % 2 ? 0.4 : 0.6), i % 2 ? between(0.47, 0.54) : between(0.56, 0.68), i % 2 ? 0 : between(1, 3), tints.plates)
      }
    },
    sulfate(thickness: number) {
      lay(thickness, between(0.56, 0.64), between(3, 6), tints.sulfate)
    },
    /** One thick cliff-former, laid down as dunes. Hardly a line across it. */
    sandstone(thickness: number) {
      lay(thickness, between(0.8, 0.94), between(8, 14), tints.sandstone, 'dunes')
    },
    /** Hard beds of any thickness, mostly thin, with narrow partings. One in four is a real hollow. */
    ledges(count: number) {
      for (let i = 0; i < count; i += 1) {
        lay(0.4 + 2.6 * random() ** 2.2, between(0.68, 1), between(1.6, 5), tints.ledges)
        const deep = random() < 0.25
        lay(deep ? between(0.35, 0.7) : between(0.1, 0.26), deep ? between(0.06, 0.2) : between(0.4, 0.55), 0, tints.ledges)
      }
    },
    /** Red silt between two rivers' sands, worn well back. */
    parting(thickness: number) {
      lay(thickness, between(0.31, 0.42), 0, tints.parting)
    },
    /** Cobbles in the bed of a channel. */
    gravel(thickness: number) {
      lay(thickness, between(0.56, 0.7), 0, tints.gravel, 'cobbles')
    },
    /** One lava flow: rubble under it, columns, a hackly upper part and a broken crust. */
    flow(thickness: number) {
      lay(between(0.5, 1.1), between(0.3, 0.4), 0, tints.clinker, 'cobbles')
      lay(thickness * between(0.3, 0.55), between(0.86, 0.94), between(1.2, 2.2), tints.basalt, 'columns')
      lay(thickness * between(0.25, 0.45), between(0.74, 0.86), between(0.7, 0.98), tints.basalt, 'columns')
      lay(between(1, 2), between(0.42, 0.52), 0, tints.clinker, 'cobbles')
    },
    /** Fit what was laid between two levels. */
    between(from: number, to: number) {
      const scale = (to - from) / at
      for (const bed of beds) {
        bed.from = from + bed.from * scale
        bed.to = from + bed.to * scale
      }
      return beds
    },
  }
}

function column(): Bed[] {
  const deep = layer('lake', 11)
  deep.mudstone(6)
  deep.plates(16)
  deep.recast()
  deep.mudstone(5, true)
  deep.plates(12)
  deep.sulfate(0.3)
  deep.plates(9)
  deep.recast()
  deep.mudstone(7)
  deep.plates(18)
  deep.sulfate(0.24)
  deep.mudstone(4, true)
  deep.plates(14)
  deep.recast()
  deep.sulfate(0.4)
  deep.mudstone(5.5)
  deep.plates(20)
  deep.mudstone(4.5, true)
  deep.sulfate(0.26)
  deep.plates(12)
  deep.mudstone(5)

  const shore = layer('lake', 12)
  shore.mudstone(2.4)
  shore.sulfate(0.3)
  shore.plates(11)
  shore.mudstone(2.2, true)

  const [first, second, third, fourth] = [layer('river', 21), layer('river', 22), layer('river', 23), layer('river', 24)]
  first.gravel(1.6)
  first.sandstone(10)
  first.ledges(4)
  first.parting(1.5)
  first.recast()
  first.gravel(2.6)
  first.ledges(6)
  first.sandstone(6)
  first.parting(0.8)
  first.recast()
  first.ledges(7)
  first.gravel(1.2)
  first.sandstone(8)
  first.parting(2.2)
  first.recast()
  first.ledges(3)
  first.sandstone(5)

  second.sandstone(6)
  second.ledges(3)
  second.parting(1)
  second.recast()
  second.ledges(8)
  second.parting(2.6)
  second.recast()
  second.gravel(3.2)
  second.sandstone(13)
  second.ledges(2)
  second.parting(0.7)
  second.recast()
  second.sandstone(4.5)
  second.ledges(9)
  second.gravel(1.4)
  second.recast()
  second.parting(1.8)
  second.ledges(4)
  second.sandstone(7)

  third.sandstone(3.5)
  third.parting(1.3)
  third.recast()
  third.gravel(2)
  third.ledges(5)
  third.sandstone(9)
  third.parting(0.6)
  third.recast()
  third.ledges(10)
  third.gravel(2.8)
  third.recast()
  third.sandstone(15)
  third.parting(2.4)
  third.recast()
  third.ledges(6)
  third.sandstone(5)
  third.parting(0.9)
  third.ledges(4)
  third.sandstone(5)

  fourth.sandstone(5)
  fourth.parting(1.6)
  fourth.recast()
  fourth.ledges(5)
  fourth.gravel(1.8)
  fourth.sandstone(11)
  fourth.parting(0.7)
  fourth.recast()
  fourth.ledges(8)
  fourth.sandstone(4)
  fourth.parting(2.1)
  fourth.recast()
  fourth.gravel(3)
  fourth.ledges(4)
  fourth.sandstone(8)
  fourth.parting(1)
  fourth.recast()
  fourth.ledges(7)
  fourth.sandstone(12)

  const joins = [0, 1, 2, 3, 4, 5].map((n) => strataFoot + n * strataHeight)
  const parts = [
    deep.between(joins[0], joins[1]), shore.between(joins[1], contacts.river),
    first.between(contacts.river, joins[2]), second.between(joins[2], joins[3]), third.between(joins[3], joins[4]),
    fourth.between(joins[4], joins[5]),
  ]
  // Where one layer of the texture ends and the next begins, a single even bed spans the join: filtering would draw a line there.
  const beds: Bed[] = []
  for (const part of parts) {
    const last = beds.at(-1)
    const [bed, ...rest] = part
    if (last && last.facies === bed.facies && last.grain === bed.grain) {
      last.to = bed.to
      beds.push(...rest)
    } else beds.push(...part)
  }
  return beds
}

/** The lake and river beds, from strataFoot to strataTop. */
export const strata: readonly Bed[] = column()

function flows(): Bed[] {
  const lava = layer('lava', 31)
  for (const thickness of [8, 4.5, 15, 6, 3.5, 11, 18, 5]) {
    lava.recast()
    lava.flow(thickness)
  }
  return lava.between(contacts.lava, contacts.lava + strataHeight)
}

/** The lava flows, up from their contact. Alike all the way, so these repeat above and below. */
export const lavaBeds: readonly Bed[] = flows()

/** Colours to the metre in strataTints. */
export const strataTintSteps = 2

/** The colour at each half metre, averaged over it, from the first bed to the last: scene/strataRelief.ts tints the cliffs with these. */
export function strataTints(beds: readonly Bed[]): [number, number, number][] {
  const foot = beds[0].from
  const step = 1 / strataTintSteps
  const sums = Array.from({ length: Math.round((beds.at(-1)!.to - foot) / step) }, (): [number, number, number] => [0, 0, 0])
  for (const bed of beds) {
    for (let k = Math.floor((bed.from - foot) / step); k < sums.length && foot + k * step < bed.to; k += 1) {
      const share = Math.max(0, Math.min(bed.to, foot + (k + 1) * step) - Math.max(bed.from, foot + k * step)) / step
      for (let c = 0; c < 3; c += 1) sums[k][c] += share * bed.tint[c]
    }
  }
  return sums
}

/** Boxes of ground that belong to the canyon and its arms, faded at the edges: metres east, then north. */
export const gorges = [
  { east: [-400, -120, 2780, 2900], north: [1150, 1450, 2220, 2450] },
  { east: [1380, 1560, 2150, 2300], north: [2100, 2250, 3200, 3330] },
] as const
