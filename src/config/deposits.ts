/**
 * Resource deposits: spots Ginny samples with F for a material, with no mission
 * attached (docs/upgrades.md, "Materials"). World metres like src/config/sites.ts:
 * x east, z south. Each sits where the geology fits (docs/map.md). The sample goes
 * through the hand-over like a mission's, then straight into Percy's store with no
 * analysis; the first sample of each material pays a little Insight, so a
 * player is never stuck short of a required upgrade (content.test.ts).
 *
 * Pure data and lookups: the rules for taking a sample are in src/game/deposits.ts,
 * the ground height (for a subject point) in depositSubject there.
 */
import type { SampleTool } from '../game/mission.ts'
import { sites, type SiteId } from './sites.ts'

export type Deposit = {
  id: string
  /** src/content/materials.json id. */
  material: string
  /** Short place name for hints and the map: "Hematite spherules on the crater floor". */
  label: string
  x: number
  z: number
  /** Ginny's arm reaches it within this many metres of the centre. */
  radius: number
  /** Scoop for loose grains and pebbles, drill for rock and ice. */
  tool: SampleTool
  /**
   * The route stop whose area it belongs to. Its Insight and its units count toward
   * that stop's required upgrades in the softlock test.
   */
  stop: number
  /** The site it lies at or beside (missionPatches, float-iron): laid out so a mission always has a patch near Percy. */
  site?: SiteId
}

/** How a deposit lies on the ground. */
export type DepositForm = 'drift' | 'silt' | 'ripple' | 'glass' | 'bead' | 'pebble' | 'scrap' | 'vein' | 'crust' | 'chunk' | 'ice'
export function depositForm(material: string): DepositForm {
  switch (material) {
    case 'basalt-sand':
    case 'olivine-sand':
      return 'drift'
    case 'clay':
      return 'silt'
    case 'magnetite':
      return 'ripple'
    case 'spherule-glass':
      return 'glass'
    case 'hematite':
      return 'bead'
    case 'river-pebbles':
      return 'pebble'
    case 'meteoric-iron':
      return 'scrap'
    case 'gypsum':
      return 'vein'
    case 'sulfur':
    case 'opal':
      return 'crust'
    case 'ice':
      return 'ice'
    default:
      return 'chunk'
  }
}

/** The shapes and stuff a deposit's stones are made of. */
export type StoneKind = 'glass' | 'bead' | 'pebble' | 'metal' | 'shard' | 'ice'

export type DepositLook = {
  /**
   * The thin layer lying over the ground: how wide it is against its length, how deep in the middle, m
   * (Ginny lands on it, so centimetres), how much of the ground it hides, and how far it lies in
   * ripples, 0 to 1. `vein` lays it as two crooked seams instead.
   */
  layer: { wide: number; depth: number; cover: number; ripple: number; vein?: boolean }
  /** The stones on it: half widths in metres, most of them small, how flat they are, and how far they sit in the ground, 0 to 1. */
  stones: { kind: StoneKind; count: number; min: number; max: number; flat: number; sunk: number }
}

export const depositLooks: Record<DepositForm, DepositLook> = {
  drift: { layer: { wide: 0.6, depth: 0.05, cover: 1, ripple: 0.12 }, stones: { kind: 'shard', count: 26, min: 0.008, max: 0.035, flat: 0.7, sunk: 0.4 } },
  silt: { layer: { wide: 0.8, depth: 0.03, cover: 0.95, ripple: 0 }, stones: { kind: 'shard', count: 40, min: 0.012, max: 0.07, flat: 0.35, sunk: 0.35 } },
  ripple: { layer: { wide: 0.75, depth: 0.03, cover: 1, ripple: 1 }, stones: { kind: 'shard', count: 16, min: 0.008, max: 0.03, flat: 0.7, sunk: 0.4 } },
  glass: { layer: { wide: 0.8, depth: 0.01, cover: 0.45, ripple: 0 }, stones: { kind: 'glass', count: 120, min: 0.012, max: 0.085, flat: 1, sunk: 0.3 } },
  bead: { layer: { wide: 0.8, depth: 0.01, cover: 0.4, ripple: 0 }, stones: { kind: 'bead', count: 120, min: 0.015, max: 0.075, flat: 1, sunk: 0.35 } },
  pebble: { layer: { wide: 0.7, depth: 0.015, cover: 0.28, ripple: 0 }, stones: { kind: 'pebble', count: 120, min: 0.02, max: 0.15, flat: 0.6, sunk: 0.35 } },
  scrap: { layer: { wide: 0.8, depth: 0.01, cover: 0.3, ripple: 0 }, stones: { kind: 'metal', count: 34, min: 0.02, max: 0.2, flat: 0.7, sunk: 0.35 } },
  vein: { layer: { wide: 0.45, depth: 0.03, cover: 1, ripple: 0, vein: true }, stones: { kind: 'shard', count: 44, min: 0.015, max: 0.1, flat: 0.45, sunk: 0.4 } },
  crust: { layer: { wide: 0.75, depth: 0.02, cover: 0.42, ripple: 0 }, stones: { kind: 'shard', count: 60, min: 0.02, max: 0.2, flat: 0.5, sunk: 0.45 } },
  chunk: { layer: { wide: 0.8, depth: 0.01, cover: 0.24, ripple: 0 }, stones: { kind: 'shard', count: 54, min: 0.02, max: 0.28, flat: 0.55, sunk: 0.4 } },
  ice: { layer: { wide: 0.8, depth: 0.02, cover: 0.7, ripple: 0 }, stones: { kind: 'ice', count: 50, min: 0.02, max: 0.24, flat: 0.6, sunk: 0.4 } },
}

/** Drawing them. */
export const depositDrawing = {
  /** Only this many of the nearest beds are drawn, within this many metres of the camera. */
  beds: 40,
  within: 700,
  /** The camera moves this far, m, before they are picked again. */
  moved: 20,
  /** Points along and across the layer. */
  columns: 25,
  rows: 13,
  /** Metres from one ripple to the next. */
  rippleSpacing: 0.45,
} as const

/** Store and deposit tuning. */
export const storeTuning = {
  /** Units Percy's store holds. */
  storeSlots: 16,
  /** Units a sample adds to the store, mission or deposit. */
  unitsPerSample: 1,
  /**
   * Insight each sample of a material pays: the first, then every one after. Each
   * deposit gives one sample, so this has to cover a stop's tools (content.test.ts).
   */
  sampleInsight: [10, 5],
  /**
   * How far a deposit's sand and stones lean toward the colour of the ground they lie on, 0 to 1,
   * so a bright bed is there to find without shining. `groundBlend` is for any not listed:
   * the dark ones (basalt, hematite, impact glass) keep their own colour.
   */
  groundBlend: 0,
  groundBlends: {
    'river-pebbles': 0.62,
    'olivine-sand': 0.5,
    gypsum: 0.35,
    carbonate: 0.35,
    opal: 0.35,
    sulfur: 0.3,
  } as Record<string, number>,
  /**
   * Metres from a stop that count as in reach on stock hardware: about half a stock
   * pack's cruise range, out and back (docs/plan.md).
   */
  reachMetres: 550,
  /** Real seconds a deposit stays whole after it is sampled, before it starts to go. */
  fadeDelaySeconds: 30,
  /** Real seconds it then takes: the layer thins out and the stones sink into the ground. */
  fadeSeconds: 12,
  /** Height of a deposit's subject point above its ground, m, for framing and line-of-sight checks. */
  subjectHeight: 0.2,
} as const

const scoop = 'scoop' as const
const drill = 'drill' as const

/**
 * The patches laid out for missions, at their sites (config/sites.ts), so each has one within
 * reach of Percy. Ordinary deposits in every way: the same beds, and any other of the
 * material does for the mission too ("anyPatch" in missions.json). No mission names them.
 */
const missionPatches: readonly Deposit[] = (
  [
    { site: 'basalt-sand', material: 'basalt-sand', tool: scoop, stop: 1 },
    { site: 'spherules', material: 'spherule-glass', tool: scoop, stop: 1 },
    { site: 'knoll-top', material: 'river-pebbles', tool: scoop, stop: 2 },
    { site: 'hematite-nodules', material: 'hematite', tool: scoop, stop: 3 },
    { site: 'shore-cap', material: 'carbonate', tool: drill, stop: 4 },
    { site: 'ripples-1', material: 'magnetite', tool: scoop, stop: 4 },
    { site: 'gypsum-veins', material: 'gypsum', tool: drill, stop: 6 },
    { site: 'sinter', material: 'opal', tool: drill, stop: 8 },
    { site: 'olivine-sand', material: 'olivine-sand', tool: scoop, stop: 8 },
    { site: 'dim-eye', material: 'ice', tool: drill, stop: 9 },
  ] as const
).map((patch) => ({ ...patch, id: `site-${patch.site}`, label: sites[patch.site].label, x: sites[patch.site].x, z: sites[patch.site].z, radius: 4 }))

export const deposits: readonly Deposit[] = [
  ...missionPatches,
  // Stop 1, the flats: impact glass, sand drifts, and gravel from an old channel.
  { id: 'float-iron', material: 'meteoric-iron', label: 'Meteoric iron by the float rock', x: -149, z: -393, radius: 4, tool: scoop, stop: 1, site: 'float-rock' },
  { id: 'flats-iron', material: 'meteoric-iron', label: 'Meteoric iron in the flats', x: -84, z: -221, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-west', material: 'spherule-glass', label: 'Impact glass, west', x: -260, z: -250, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-east', material: 'spherule-glass', label: 'Impact glass, east', x: -105, z: -320, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-south', material: 'spherule-glass', label: 'Impact glass, south', x: -310, z: -300, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-drift', material: 'basalt-sand', label: 'Drift in the flats, north', x: -185, z: -365, radius: 4, tool: scoop, stop: 1 },
  { id: 'pad-drift', material: 'basalt-sand', label: 'Drift by the landing area', x: -70, z: -80, radius: 4, tool: scoop, stop: 1 },
  { id: 'pad-drift-east', material: 'basalt-sand', label: 'Drift east of the landing area', x: 70, z: -90, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-drift-south', material: 'basalt-sand', label: 'Drift in the flats, south', x: -130, z: -130, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-drift-west', material: 'basalt-sand', label: 'Drift in the flats, west', x: -330, z: -170, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-near', material: 'spherule-glass', label: 'Impact glass, near the start', x: 20, z: -150, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-mid', material: 'spherule-glass', label: 'Impact glass, middle', x: -170, z: -165, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-north', material: 'spherule-glass', label: 'Impact glass, north', x: -215, z: -400, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-glass-far-east', material: 'spherule-glass', label: 'Impact glass, far east', x: 30, z: -290, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-pebbles', material: 'river-pebbles', label: 'Old channel gravel in the flats', x: -60, z: -420, radius: 4, tool: scoop, stop: 1 },
  { id: 'flats-pebbles-west', material: 'river-pebbles', label: 'Old channel gravel, west', x: -370, z: -380, radius: 4, tool: scoop, stop: 1 },
  // Stop 2, the hills: river gravel on the tops and at their feet, drifts, and olivine sand blown in from the lava.
  { id: 'hills-iron', material: 'meteoric-iron', label: 'Meteoric iron below the hills', x: -352, z: -701, radius: 4, tool: scoop, stop: 2 },
  { id: 'east-knoll-pebbles', material: 'river-pebbles', label: 'East hill gravel', x: -103, z: -640, radius: 4, tool: scoop, stop: 2 },
  { id: 'north-knoll-pebbles', material: 'river-pebbles', label: 'North hill gravel', x: -457, z: -976, radius: 4, tool: scoop, stop: 2 },
  { id: 'knolls-drift', material: 'basalt-sand', label: 'Drift in the hills', x: -380, z: -640, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-olivine', material: 'olivine-sand', label: 'Olivine sand below the hills', x: -330, z: -560, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-olivine-north', material: 'olivine-sand', label: 'Olivine sand, north of the hills', x: -420, z: -884, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-pebbles-west', material: 'river-pebbles', label: 'Hill foot gravel, west', x: -446, z: -654, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-pebbles-east', material: 'river-pebbles', label: 'Hill foot gravel, east', x: -230, z: -672, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-pebbles-north', material: 'river-pebbles', label: 'Hill foot gravel, north', x: -330, z: -878, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-drift-east', material: 'basalt-sand', label: 'Drift east of the hills', x: -178, z: -570, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-drift-north', material: 'basalt-sand', label: 'Drift north of the hills', x: -516, z: -834, radius: 4, tool: scoop, stop: 2 },
  { id: 'butte-drift-east', material: 'basalt-sand', label: 'Drift by the butte', x: -490, z: -688, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-glass', material: 'spherule-glass', label: 'Impact glass below the hills', x: -294, z: -450, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-glass-west', material: 'spherule-glass', label: 'Impact glass by the butte', x: -500, z: -520, radius: 4, tool: scoop, stop: 2 },
  { id: 'flats-glass-northwest', material: 'spherule-glass', label: 'Impact glass in the flats, north-west', x: -458, z: -342, radius: 4, tool: scoop, stop: 2 },
  { id: 'hills-glass-north', material: 'spherule-glass', label: 'Impact glass, north of the hills', x: -560, z: -986, radius: 4, tool: scoop, stop: 2 },
  // Stop 3, the crater rim: gravel on the south-west hill, nodules and sand on the crater floor.
  { id: 'crater-iron', material: 'meteoric-iron', label: 'Meteoric iron on the crater floor', x: -1210, z: -631, radius: 4, tool: scoop, stop: 3 },
  { id: 'rim-iron', material: 'meteoric-iron', label: 'Meteoric iron outside the crater rim', x: -812, z: -912, radius: 4, tool: scoop, stop: 3 },
  { id: 'west-knoll-pebbles', material: 'river-pebbles', label: 'South-west hill gravel', x: -716, z: -600, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-nodules', material: 'hematite', label: 'Hematite spherules on the crater floor', x: -1130, z: -600, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-clay', material: 'clay', label: 'Crater floor clay', x: -1280, z: -700, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-sand', material: 'basalt-sand', label: 'Crater floor sand', x: -1200, z: -480, radius: 4, tool: scoop, stop: 3 },
  // The crater beyond the rim track: more nodules and clay on the floor, impact glass on the rim and ejecta, a rim drift.
  { id: 'quarry-nodules-south', material: 'hematite', label: 'Hematite spherules on the crater floor, south', x: -1384, z: -694, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-clay-west', material: 'clay', label: 'Crater floor clay, west', x: -1448, z: -550, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-ejecta-glass', material: 'spherule-glass', label: 'Impact glass south of the crater', x: -1020, z: -226, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-west-glass', material: 'spherule-glass', label: 'Impact glass west of the crater', x: -1874, z: -594, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-north-glass', material: 'spherule-glass', label: 'Impact glass north of the crater', x: -1522, z: -988, radius: 4, tool: scoop, stop: 3 },
  { id: 'quarry-rim-drift', material: 'basalt-sand', label: 'Crater rim drift, north', x: -1052, z: -942, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-rim-glass', material: 'spherule-glass', label: 'Impact glass on the crater rim', x: -860, z: -894, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-rim-olivine', material: 'olivine-sand', label: 'Crater rim olivine sand', x: -684, z: -874, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-rim-pebbles', material: 'river-pebbles', label: 'Crater rim gravel', x: -634, z: -994, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-rim-sand', material: 'basalt-sand', label: 'Crater rim drift, east', x: -800, z: -960, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-nodules-east', material: 'hematite', label: 'Hematite spherules on the crater floor, east', x: -1080, z: -520, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-nodules-north', material: 'hematite', label: 'Hematite spherules on the crater floor, north', x: -1250, z: -770, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-nodules-west', material: 'hematite', label: 'Hematite spherules on the crater floor, west', x: -1494, z: -614, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-clay-east', material: 'clay', label: 'Crater floor clay, east', x: -1088, z: -680, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-clay-south', material: 'clay', label: 'Crater floor clay, south', x: -1330, z: -420, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-sand-west', material: 'basalt-sand', label: 'Crater floor sand, west', x: -1432, z: -458, radius: 4, tool: scoop, stop: 3 },
  { id: 'crater-nodules-rim', material: 'hematite', label: 'Hematite spherules outside the crater rim', x: -878, z: -1003, radius: 4, tool: scoop, stop: 3 },
  // Stop 4, the lake shore: clay on the plain, carbonate on and round the shore hill, nodules on the lake floor, magnetite on the dune crests.
  { id: 'lower-bench-clay', material: 'clay', label: 'Lake shore clay, north', x: -870, z: -1470, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-clay', material: 'clay', label: 'Lake shore clay, north-east', x: -800, z: -1440, radius: 4, tool: scoop, stop: 4 },
  { id: 'upper-bench-carbonate', material: 'carbonate', label: 'Carbonate fallen from the shore hill', x: -1052, z: -1322, radius: 4, tool: drill, stop: 4 },
  { id: 'upper-bench-carbonate-west', material: 'carbonate', label: 'Carbonate west of the shore hill', x: -1298, z: -1462, radius: 4, tool: drill, stop: 4 },
  { id: 'slipface-magnetite', material: 'magnetite', label: 'Dune crests', x: -520, z: -1150, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-nodules', material: 'hematite', label: 'Hematite spherules on the lake floor', x: -850, z: -1080, radius: 4, tool: scoop, stop: 4 },
  { id: 'slipface-nodules', material: 'hematite', label: 'Hematite spherules on the lake floor, by the dunes', x: -780, z: -1100, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-drift', material: 'basalt-sand', label: 'Lake shore drift', x: -1010, z: -1260, radius: 4, tool: scoop, stop: 4 },
  // More of the shore: clay, carbonate fallen from the hill, nodules, the dunes' west ripples.
  { id: 'shore-clay-north', material: 'clay', label: 'Lake shore clay, south-west', x: -1004, z: -1046, radius: 4, tool: scoop, stop: 4 },
  { id: 'lower-bench-clay-west', material: 'clay', label: 'Lake shore clay, west', x: -1270, z: -1238, radius: 4, tool: scoop, stop: 4 },
  { id: 'upper-bench-carbonate-east', material: 'carbonate', label: 'Carbonate east of the shore hill', x: -1008, z: -1540, radius: 4, tool: drill, stop: 4 },
  { id: 'shore-nodules-west', material: 'hematite', label: 'Hematite spherules on the lake floor, west shore', x: -1142, z: -1158, radius: 4, tool: scoop, stop: 4 },
  { id: 'stillwater-foot-nodules', material: 'hematite', label: 'Hematite spherules on the lake floor, by the shore', x: -960, z: -1236, radius: 4, tool: scoop, stop: 4 },
  { id: 'slipface-west-magnetite', material: 'magnetite', label: 'Dune crests, west', x: -612, z: -1194, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-clay-stop', material: 'clay', label: 'Lake shore clay, by the track', x: -900, z: -1200, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-clay-south', material: 'clay', label: 'Lake shore clay, south', x: -960, z: -1130, radius: 4, tool: scoop, stop: 4 },
  { id: 'upper-bench-carbonate-north', material: 'carbonate', label: 'Carbonate north of the shore hill', x: -1160, z: -1546, radius: 4, tool: drill, stop: 4 },
  { id: 'upper-bench-carbonate-far', material: 'carbonate', label: 'Carbonate, far west', x: -1340, z: -1500, radius: 4, tool: drill, stop: 4 },
  { id: 'upper-bench-carbonate-south', material: 'carbonate', label: 'Carbonate below the shore hill', x: -1030, z: -1400, radius: 4, tool: drill, stop: 4 },
  { id: 'dunes-magnetite-north', material: 'magnetite', label: 'Dune crests, north', x: -542, z: -1252, radius: 4, tool: scoop, stop: 4 },
  { id: 'dunes-magnetite-middle', material: 'magnetite', label: 'Dune crests, middle', x: -450, z: -1130, radius: 4, tool: scoop, stop: 4 },
  { id: 'dunes-pebbles', material: 'river-pebbles', label: 'Gravel at the edge of the dunes', x: -706, z: -1224, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-olivine', material: 'olivine-sand', label: 'Lake shore olivine sand', x: -830, z: -1200, radius: 4, tool: scoop, stop: 4 },
  { id: 'shore-nodules-stop', material: 'hematite', label: 'Hematite spherules on the lake floor, by the track', x: -1016, z: -1180, radius: 4, tool: scoop, stop: 4 },
  // Stop 5, the delta.
  { id: 'slipface-east-magnetite', material: 'magnetite', label: 'Dune crests, east', x: -385, z: -1160, radius: 4, tool: scoop, stop: 5 },
  { id: 'butte-clay', material: 'clay', label: 'Delta clay', x: -595, z: -1520, radius: 4, tool: scoop, stop: 5 },
  { id: 'butte-nodules', material: 'hematite', label: 'Hematite spherules on the lake floor, west', x: -720, z: -1420, radius: 4, tool: scoop, stop: 5 },
  // Gravel off the delta, more ripples and nodules, a drift.
  { id: 'channel-pebbles', material: 'river-pebbles', label: 'Delta gravel', x: -710, z: -1330, radius: 4, tool: scoop, stop: 5 },
  { id: 'slipface-south-magnetite', material: 'magnetite', label: 'Dune crests, far east', x: -300, z: -1192, radius: 4, tool: scoop, stop: 5 },
  { id: 'kite-nodules-east', material: 'hematite', label: 'Hematite spherules on the lake floor, east of the delta', x: -408, z: -1426, radius: 4, tool: scoop, stop: 5 },
  { id: 'butte-drift', material: 'basalt-sand', label: 'Drift by the delta', x: -446, z: -1508, radius: 4, tool: scoop, stop: 5 },
  { id: 'mesa-clay-south', material: 'clay', label: 'Delta clay, south', x: -560, z: -1370, radius: 4, tool: scoop, stop: 5 },
  { id: 'mesa-nodules-south', material: 'hematite', label: 'Hematite spherules on the lake floor, south of the delta', x: -464, z: -1378, radius: 4, tool: scoop, stop: 5 },
  { id: 'mesa-magnetite', material: 'magnetite', label: 'Dark ripples south of the delta', x: -374, z: -1254, radius: 4, tool: scoop, stop: 5 },
  { id: 'mesa-pebbles', material: 'river-pebbles', label: 'Delta gravel, west', x: -800, z: -1520, radius: 4, tool: scoop, stop: 5 },
  { id: 'mesa-drift-south', material: 'basalt-sand', label: 'Drift south of the delta', x: -626, z: -1426, radius: 4, tool: scoop, stop: 5 },
  { id: 'mesa-carbonate', material: 'carbonate', label: 'Carbonate block by the delta', x: -686, z: -1506, radius: 4, tool: drill, stop: 5 },
  // Stop 6, canyon mouth: silica and gypsum veins at the mouth, a drift, dark ripples in the wide canyon.
  { id: 'gate-opal', material: 'opal', label: 'Canyon mouth opal', x: 60, z: -1640, radius: 4, tool: drill, stop: 6 },
  { id: 'gate-gypsum', material: 'gypsum', label: 'Canyon mouth veins', x: 133, z: -1683, radius: 4, tool: drill, stop: 6 },
  { id: 'fin-yard-drift', material: 'basalt-sand', label: 'Canyon mouth drift', x: -300, z: -1380, radius: 4, tool: scoop, stop: 6 },
  // Close by Percy, so the winch's magnets can always be had here (content.test.ts).
  { id: 'mouth-magnetite', material: 'magnetite', label: 'Dark ripples by the canyon mouth', x: -380, z: -1580, radius: 4, tool: scoop, stop: 6 },
  { id: 'amphitheater-magnetite', material: 'magnetite', label: 'Wide canyon ripples', x: 760, z: -1780, radius: 4, tool: scoop, stop: 6 },
  { id: 'amphitheater-gypsum', material: 'gypsum', label: 'Wide canyon veins', x: 599, z: -1832, radius: 4, tool: drill, stop: 6 },
  // Lake silt, river gravel on the outlet fan and the floor by the rock tower.
  { id: 'fin-yard-clay', material: 'clay', label: 'Canyon mouth clay', x: -346, z: -1494, radius: 4, tool: scoop, stop: 6 },
  { id: 'mouth-fan-pebbles', material: 'river-pebbles', label: 'Canyon mouth gravel', x: -212, z: -1602, radius: 4, tool: scoop, stop: 6 },
  { id: 'temple-pebbles', material: 'river-pebbles', label: 'Gravel by the rock tower', x: 644, z: -1812, radius: 4, tool: scoop, stop: 6 },
  { id: 'mouth-pebbles-south', material: 'river-pebbles', label: 'Canyon mouth gravel, south', x: -140, z: -1544, radius: 4, tool: scoop, stop: 6 },
  { id: 'canyon-floor-opal', material: 'opal', label: 'Canyon floor opal', x: 282, z: -1756, radius: 4, tool: drill, stop: 6 },
  { id: 'canyon-floor-gypsum', material: 'gypsum', label: 'Canyon floor veins', x: 214, z: -1714, radius: 4, tool: drill, stop: 6 },
  { id: 'canyon-floor-gypsum-east', material: 'gypsum', label: 'Canyon floor veins, east', x: 906, z: -1742, radius: 4, tool: drill, stop: 6 },
  { id: 'canyon-floor-clay', material: 'clay', label: 'Canyon floor silt clay', x: 434, z: -1824, radius: 4, tool: scoop, stop: 6 },
  { id: 'canyon-floor-pebbles', material: 'river-pebbles', label: 'Canyon floor gravel', x: 974, z: -1780, radius: 4, tool: scoop, stop: 6 },
  { id: 'canyon-floor-sand', material: 'basalt-sand', label: 'Canyon floor drift', x: 14, z: -1632, radius: 4, tool: scoop, stop: 6 },
  // Stop 7, canyon head.
  { id: 'narrows-gypsum', material: 'gypsum', label: 'Narrows foot veins', x: 1435, z: -1900, radius: 4, tool: drill, stop: 7 },
  { id: 'head-opal', material: 'opal', label: 'Canyon head opal', x: 1568, z: -1969, radius: 4, tool: drill, stop: 7 },
  { id: 'head-pebbles', material: 'river-pebbles', label: 'Canyon head gravel', x: 1567, z: -1959, radius: 4, tool: scoop, stop: 7 },
  { id: 'rim-opal', material: 'opal', label: 'Canyon rim opal', x: 1460, z: -1720, radius: 4, tool: drill, stop: 7 },
  { id: 'rim-drift', material: 'basalt-sand', label: 'Canyon rim drift', x: 1600, z: -1720, radius: 4, tool: scoop, stop: 7 },
  // On the drive up: a drift by the ramp, impact glass and a drift on the canyon rim.
  { id: 'stair-drift', material: 'basalt-sand', label: 'Drift by the ramp', x: 68, z: -1303, radius: 4, tool: scoop, stop: 7 },
  { id: 'plateau-glass', material: 'spherule-glass', label: 'Impact glass on the canyon rim', x: 1276, z: -1468, radius: 4, tool: scoop, stop: 7 },
  { id: 'plateau-drift', material: 'basalt-sand', label: 'Canyon rim drift, east', x: 1788, z: -1618, radius: 4, tool: scoop, stop: 7 },
  { id: 'rim-gypsum', material: 'gypsum', label: 'Rim veins near the canyon head', x: 1420, z: -1660, radius: 4, tool: drill, stop: 7 },
  { id: 'rim-opal-west', material: 'opal', label: 'Canyon rim opal, west', x: 1266, z: -1575, radius: 4, tool: drill, stop: 7 },
  { id: 'ramp-drift-top', material: 'basalt-sand', label: 'Drift above the ramp, on the rim', x: 1292, z: -1414, radius: 4, tool: scoop, stop: 7 },
  { id: 'rim-olivine', material: 'olivine-sand', label: 'Canyon rim olivine sand', x: 1694, z: -1680, radius: 4, tool: scoop, stop: 7 },
  // Stop 8, the hot springs and the lava plateau.
  { id: 'springs-sulfur', material: 'sulfur', label: 'Sulfur by the hot springs', x: 2266, z: -1843, radius: 4, tool: drill, stop: 8 },
  { id: 'springs-west-sulfur', material: 'sulfur', label: 'Sulfur west of the hot springs', x: 2185, z: -1786, radius: 4, tool: drill, stop: 8 },
  { id: 'springs-south-sulfur', material: 'sulfur', label: 'Sulfur south of the hot springs', x: 2280, z: -1720, radius: 4, tool: drill, stop: 8 },
  { id: 'plateau-sulfur', material: 'sulfur', label: 'Sulfur on the lava plateau', x: 2480, z: -1740, radius: 4, tool: drill, stop: 8 },
  { id: 'sinter-opal', material: 'opal', label: 'Hot springs opal', x: 2262, z: -1770, radius: 4, tool: drill, stop: 8 },
  { id: 'sinter-olivine', material: 'olivine-sand', label: 'Hot springs olivine sand', x: 2375, z: -1800, radius: 4, tool: scoop, stop: 8 },
  { id: 'table-olivine', material: 'olivine-sand', label: 'Plateau olivine sand', x: 2520, z: -1795, radius: 4, tool: scoop, stop: 8 },
  { id: 'table-drift', material: 'basalt-sand', label: 'Plateau drift', x: 2216, z: -1724, radius: 4, tool: scoop, stop: 8 },
  // River gravel on the floor of the east valley, dark magnetite sand among the lava, a drift on the north table.
  { id: 'wash-pebbles', material: 'river-pebbles', label: 'Old river gravel', x: 1974, z: -1902, radius: 4, tool: scoop, stop: 8 },
  { id: 'table-magnetite', material: 'magnetite', label: 'Plateau magnetite sand', x: 2462, z: -1655, radius: 4, tool: scoop, stop: 8 },
  { id: 'table-drift-north', material: 'basalt-sand', label: 'Plateau drift, north', x: 2624, z: -2002, radius: 4, tool: scoop, stop: 8 },
  { id: 'springs-opal-north', material: 'opal', label: 'Hot springs opal, north', x: 2200, z: -1860, radius: 4, tool: drill, stop: 8 },
  { id: 'springs-opal-east', material: 'opal', label: 'Hot springs opal, east', x: 2296, z: -1846, radius: 4, tool: drill, stop: 8 },
  { id: 'springs-olivine-south', material: 'olivine-sand', label: 'Olivine sand south of the hot springs', x: 2242, z: -1600, radius: 4, tool: scoop, stop: 8 },
  { id: 'table-magnetite-south', material: 'magnetite', label: 'Lava plateau magnetite sand, south', x: 2364, z: -1467, radius: 4, tool: scoop, stop: 8 },
  { id: 'wash-gravel-east', material: 'river-pebbles', label: 'Old river gravel, east', x: 2054, z: -1944, radius: 4, tool: scoop, stop: 8 },
  // Stop 9, the lava tube: silica crust by the first skylight, ice in the tube's shade.
  { id: 'plateau-east-sulfur', material: 'sulfur', label: 'Sulfur on the east plateau', x: 2740, z: -1780, radius: 4, tool: drill, stop: 9 },
  { id: 'skylight-opal', material: 'opal', label: 'First skylight silica', x: 2700, z: -1045, radius: 4, tool: drill, stop: 9 },
  { id: 'tube-ice', material: 'ice', label: 'Lava tube ice', x: 2785, z: -1074, radius: 4, tool: drill, stop: 9 },
  { id: 'tube-ice-east', material: 'ice', label: 'Lava tube ice, east', x: 3040, z: -1161, radius: 4, tool: drill, stop: 9 },
  { id: 'table-olivine-south', material: 'olivine-sand', label: 'Plateau olivine sand, east', x: 2660, z: -1810, radius: 4, tool: scoop, stop: 9 },
  // Olivine sand on the north table and by the second skylight.
  { id: 'table-olivine-north', material: 'olivine-sand', label: 'Plateau olivine sand, north', x: 2852, z: -1927, radius: 4, tool: scoop, stop: 9 },
  { id: 'skylight-olivine', material: 'olivine-sand', label: 'Second skylight olivine sand', x: 2906, z: -1332, radius: 4, tool: scoop, stop: 9 },
  { id: 'tube-ice-mid', material: 'ice', label: 'Lava tube ice, middle', x: 2835, z: -1080, radius: 4, tool: drill, stop: 9 },
  { id: 'tube-ice-deep', material: 'ice', label: 'Lava tube ice, deep', x: 2960, z: -1142, radius: 4, tool: drill, stop: 9 },
  { id: 'skylight-opal-south', material: 'opal', label: 'Silica south of the first skylight', x: 2620, z: -1132, radius: 4, tool: drill, stop: 9 },
  { id: 'tube-magnetite', material: 'magnetite', label: 'Magnetite sand above the lava tube', x: 2720, z: -1400, radius: 4, tool: scoop, stop: 9 },
  { id: 'tube-olivine', material: 'olivine-sand', label: 'Olivine sand above the lava tube', x: 2850, z: -1480, radius: 4, tool: scoop, stop: 9 },
  // Stop 10, foothills.
  { id: 'foothills-sulfur', material: 'sulfur', label: 'Sulfur in the foothills', x: 3433, z: -1650, radius: 4, tool: drill, stop: 10 },
  { id: 'foothills-iron', material: 'meteoric-iron', label: 'Meteoric iron near the side cone', x: 3280, z: -1440, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-olivine', material: 'olivine-sand', label: 'Foothills olivine sand', x: 3626, z: -1675, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-drift', material: 'basalt-sand', label: 'Foothills drift', x: 3590, z: -1760, radius: 4, tool: scoop, stop: 10 },
  // Between the a'a flows: olivine, magnetite, and a drift by the side cone.
  { id: 'foothills-olivine-north', material: 'olivine-sand', label: 'Foothills olivine sand, north', x: 3472, z: -1940, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-magnetite', material: 'magnetite', label: 'Foothills magnetite sand', x: 3358, z: -1736, radius: 4, tool: scoop, stop: 10 },
  { id: 'cone-drift', material: 'basalt-sand', label: 'Side cone drift', x: 3310, z: -1328, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-olivine-west', material: 'olivine-sand', label: 'Foothills olivine sand, west', x: 3124, z: -1585, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-magnetite-camp', material: 'magnetite', label: 'Foothills magnetite sand, east', x: 3575, z: -1704, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-glass', material: 'spherule-glass', label: 'Impact glass in the foothills', x: 3420, z: -1542, radius: 4, tool: scoop, stop: 10 },
  { id: 'foothills-drift-north', material: 'basalt-sand', label: 'Foothills drift, north', x: 3544, z: -1794, radius: 4, tool: scoop, stop: 10 },
]

const byId = new Map(deposits.map((deposit) => [deposit.id, deposit]))

/** The deposit with this id. */
export function depositById(id: string): Deposit | undefined {
  return byId.get(id)
}

/** Every deposit of a material, in list order (roughly along the route). */
export function depositsOf(material: string): Deposit[] {
  return deposits.filter((deposit) => deposit.material === material)
}

/** Every deposit in a stop's area. */
export function depositsAtStop(stop: number): Deposit[] {
  return deposits.filter((deposit) => deposit.stop === stop)
}

/** Horizontal metres from a point to a deposit's centre. */
export function depositDistance(deposit: Deposit, x: number, z: number): number {
  return Math.hypot(deposit.x - x, deposit.z - z)
}

/** Deposits within `range` metres of a point, nearest first. */
export function depositsNear(x: number, z: number, range: number): Deposit[] {
  return deposits
    .filter((deposit) => depositDistance(deposit, x, z) <= range)
    .sort((a, b) => depositDistance(a, x, z) - depositDistance(b, x, z))
}

/** The nearest deposit whose sampling circle holds the point, or undefined. */
export function depositAt(x: number, z: number): Deposit | undefined {
  return depositsNear(x, z, Math.max(...deposits.map((deposit) => deposit.radius))).find(
    (deposit) => depositDistance(deposit, x, z) <= deposit.radius,
  )
}

/** Metres across of a deposit as a picture's subject (its sampling circle). */
export function depositSize(deposit: Deposit): number {
  return deposit.radius * 2
}
