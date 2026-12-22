/**
 * Resource deposits: spots Ginny samples with F for a material, with no mission
 * attached (docs/upgrades.md, "Materials"). World metres like src/config/sites.ts:
 * x east, z south. Each sits where the geology fits (docs/map.md). The sample goes
 * through the hand-over and a short analysis like a mission's, and the unit lands
 * in Percy's store; the first analysis of each deposit pays a little Insight, so a
 * player is never stuck short of a required upgrade (content.test.ts).
 *
 * Pure data and lookups: the rules for taking a sample are in src/game/deposits.ts,
 * the ground height (for a subject point) in depositSubject there.
 */
import type { SampleTool } from '../game/mission.ts'

export type Deposit = {
  id: string
  /** src/content/materials.json id. */
  material: string
  /** Short place name for hints and the map: "Quarry floor nodules". */
  label: string
  x: number
  z: number
  /** Ginny's arm reaches it within this many metres of the centre, landed or hovering low. */
  radius: number
  /** Scoop for loose grains and pebbles, drill for rock and ice. */
  tool: SampleTool
  /** Times it can be sampled. */
  uses: number
  /**
   * The route stop whose area it belongs to. Its first-analysis Insight and its units
   * count toward that stop's required upgrades in the softlock test.
   */
  stop: number
}

/** Shape shared by the store pictures and the ground scatter. */
type Form = 'drift' | 'ripple' | 'bead' | 'pebble' | 'vein' | 'chunk'
export function depositForm(material: string): Form {
  switch (material) {
    case 'basalt-sand':
    case 'olivine-sand':
    case 'clay':
      return 'drift'
    case 'magnetite':
      return 'ripple'
    case 'hematite':
    case 'spherule-glass':
      return 'bead'
    case 'river-pebbles':
      return 'pebble'
    case 'gypsum':
      return 'vein'
    default:
      return 'chunk'
  }
}

export const depositScatter = {
  drift: { count: 88, minSize: 0.1, maxSize: 0.38, height: 0.19, length: 1.6 },
  ripple: { count: 92, minSize: 0.08, maxSize: 0.24, height: 0.25, length: 1.65 },
  bead: { count: 120, minSize: 0.035, maxSize: 0.12, height: 1, length: 1 },
  pebble: { count: 82, minSize: 0.06, maxSize: 0.18, height: 0.57, length: 1.3 },
  vein: { count: 42, minSize: 0.09, maxSize: 0.23, height: 0.55, length: 1.35 },
  chunk: { count: 22, minSize: 0.14, maxSize: 0.39, height: 0.67, length: 1.12 },
} as const

/** Store and deposit tuning. */
export const storeTuning = {
  /** Units Percy's store holds with no Sample rack. The rack's `storeSlots` raises it. */
  baseSlots: 8,
  /** Units an analysed sample adds to the store, mission or deposit. */
  unitsPerSample: 1,
  /** Insight the first analysis of each deposit pays. */
  depositInsight: 10,
  /** Mars minutes a deposit sample's analysis takes. */
  depositMinutes: 10,
  /**
   * Metres from a stop that count as in reach on stock hardware: about half a stock
   * pack's cruise range, out and back (docs/plan.md).
   */
  reachMetres: 550,
  /** Height of a deposit's subject point above its ground, m, for framing and line-of-sight checks. */
  subjectHeight: 0.2,
} as const

const scoop = 'scoop' as const
const drill = 'drill' as const

export const deposits: readonly Deposit[] = [
  // Stop 1, Silt Flats: three of the dark spherule stains, and a sand drift.
  { id: 'flats-glass-west', material: 'spherule-glass', label: 'Spherule stain, west', x: -350, z: -390, radius: 4, tool: scoop, uses: 2, stop: 1 },
  { id: 'flats-glass-east', material: 'spherule-glass', label: 'Spherule stain, east', x: -195, z: -460, radius: 4, tool: scoop, uses: 2, stop: 1 },
  { id: 'flats-glass-south', material: 'spherule-glass', label: 'Spherule stain, south', x: -400, z: -440, radius: 4, tool: scoop, uses: 2, stop: 1 },
  { id: 'flats-drift', material: 'basalt-sand', label: 'Silt Flats drift', x: -275, z: -505, radius: 4, tool: scoop, uses: 3, stop: 1 },
  // Stop 2, Knolls: river gravel on the knoll tops.
  { id: 'east-knoll-pebbles', material: 'river-pebbles', label: 'East knoll gravel', x: -103, z: -640, radius: 4, tool: scoop, uses: 2, stop: 2 },
  { id: 'north-knoll-pebbles', material: 'river-pebbles', label: 'North knoll gravel', x: -482.3, z: -916, radius: 4, tool: scoop, uses: 2, stop: 2 },
  { id: 'knolls-drift', material: 'basalt-sand', label: 'Knolls drift', x: -380, z: -640, radius: 4, tool: scoop, uses: 3, stop: 2 },
  // Stop 3, Quarry rim: gravel on the south-west knoll, nodules and sand on the crater floor.
  { id: 'west-knoll-pebbles', material: 'river-pebbles', label: 'South-west knoll gravel', x: -555, z: -582, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-nodules', material: 'hematite', label: 'Quarry floor nodules', x: -1130, z: -600, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-clay', material: 'clay', label: 'Quarry floor clay', x: -1280, z: -700, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-sand', material: 'basalt-sand', label: 'Quarry floor sand', x: -1200, z: -480, radius: 4, tool: scoop, uses: 3, stop: 3 },
  // Quarry beyond the rim track: more nodules and clay on the floor, impact glass on the rim and ejecta, a rim drift.
  { id: 'quarry-nodules-south', material: 'hematite', label: 'Quarry floor nodules, south', x: -1384, z: -694, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-clay-west', material: 'clay', label: 'Quarry floor clay, west', x: -1448, z: -550, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-ejecta-glass', material: 'spherule-glass', label: 'Quarry ejecta glass', x: -1020, z: -226, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-west-glass', material: 'spherule-glass', label: 'Quarry west ejecta glass', x: -1874, z: -594, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-north-glass', material: 'spherule-glass', label: 'Quarry north ejecta glass', x: -1522, z: -988, radius: 4, tool: scoop, uses: 2, stop: 3 },
  { id: 'quarry-rim-drift', material: 'basalt-sand', label: 'Quarry north rim drift', x: -1052, z: -942, radius: 4, tool: scoop, uses: 3, stop: 3 },
  // Stop 4, Stillwater: clay below, carbonate above, nodules on the lake floor, magnetite on Slipface's ripples.
  { id: 'lower-bench-clay', material: 'clay', label: 'Lower bench clay', x: -870, z: -1470, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'shore-clay', material: 'clay', label: 'Lower bench clay, east', x: -800, z: -1440, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'upper-bench-carbonate', material: 'carbonate', label: 'Upper bench carbonate', x: -1160, z: -1440, radius: 4, tool: drill, uses: 2, stop: 4 },
  { id: 'upper-bench-carbonate-west', material: 'carbonate', label: 'Upper bench carbonate, west', x: -1260, z: -1440, radius: 4, tool: drill, uses: 2, stop: 4 },
  { id: 'slipface-magnetite', material: 'magnetite', label: 'Slipface ripple crests', x: -520, z: -1150, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'shore-nodules', material: 'hematite', label: 'Lake floor nodules', x: -850, z: -1080, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'slipface-nodules', material: 'hematite', label: 'Lake floor nodules, Slipface', x: -780, z: -1100, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'shore-drift', material: 'basalt-sand', label: 'Stillwater drift', x: -1010, z: -1260, radius: 4, tool: scoop, uses: 3, stop: 4 },
  // More of the shore: clay on the lower bench, carbonate on the upper, nodules at the bench foot, Slipface's west ripples.
  { id: 'shore-clay-north', material: 'clay', label: 'Stillwater shore clay, north', x: -1004, z: -1046, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'lower-bench-clay-west', material: 'clay', label: 'Lower bench clay, west', x: -1270, z: -1238, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'upper-bench-carbonate-east', material: 'carbonate', label: 'Upper bench carbonate, east', x: -1008, z: -1540, radius: 4, tool: drill, uses: 2, stop: 4 },
  { id: 'shore-nodules-west', material: 'hematite', label: 'Lake floor nodules, Stillwater west', x: -1142, z: -1158, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'stillwater-foot-nodules', material: 'hematite', label: 'Lake floor nodules, bench foot', x: -960, z: -1236, radius: 4, tool: scoop, uses: 2, stop: 4 },
  { id: 'slipface-west-magnetite', material: 'magnetite', label: 'Slipface ripple crests, west', x: -612, z: -1194, radius: 4, tool: scoop, uses: 2, stop: 4 },
  // Stop 5, Kite Butte.
  { id: 'slipface-east-magnetite', material: 'magnetite', label: 'Slipface ripple crests, east', x: -385, z: -1160, radius: 4, tool: scoop, uses: 2, stop: 5 },
  { id: 'butte-clay', material: 'clay', label: 'Kite Butte foot clay', x: -595, z: -1520, radius: 4, tool: scoop, uses: 2, stop: 5 },
  { id: 'butte-nodules', material: 'hematite', label: 'Lake floor nodules, west', x: -720, z: -1420, radius: 4, tool: scoop, uses: 2, stop: 5 },
  // Gravel off the inverted channel, more ripples and nodules, a drift east of the butte.
  { id: 'channel-pebbles', material: 'river-pebbles', label: 'Inverted channel gravel', x: -718, z: -1328, radius: 4, tool: scoop, uses: 2, stop: 5 },
  { id: 'slipface-south-magnetite', material: 'magnetite', label: 'Slipface ripple crests, south', x: -300, z: -1192, radius: 4, tool: scoop, uses: 2, stop: 5 },
  { id: 'kite-nodules-east', material: 'hematite', label: 'Lake floor nodules, east of the butte', x: -408, z: -1426, radius: 4, tool: scoop, uses: 2, stop: 5 },
  { id: 'butte-drift', material: 'basalt-sand', label: 'Kite Butte drift', x: -446, z: -1508, radius: 4, tool: scoop, uses: 3, stop: 5 },
  // Stop 6, canyon mouth: silica and gypsum veins at the Gate, sand in the Fin Yard, dark ripples by the Sunbar.
  { id: 'gate-opal', material: 'opal', label: 'Gate floor opal', x: 60, z: -1640, radius: 4, tool: drill, uses: 2, stop: 6 },
  { id: 'gate-gypsum', material: 'gypsum', label: 'Gate wall veins', x: 133, z: -1683, radius: 4, tool: drill, uses: 2, stop: 6 },
  { id: 'fin-yard-drift', material: 'basalt-sand', label: 'Fin Yard drift', x: -300, z: -1380, radius: 4, tool: scoop, uses: 3, stop: 6 },
  { id: 'amphitheater-magnetite', material: 'magnetite', label: 'Amphitheater ripples', x: 760, z: -1780, radius: 4, tool: scoop, uses: 2, stop: 6 },
  { id: 'amphitheater-gypsum', material: 'gypsum', label: 'Amphitheater wall veins', x: 599, z: -1832, radius: 4, tool: drill, uses: 2, stop: 6 },
  // Lake silt in the Fin Yard, river gravel on the outlet fan and the floor by the Temple.
  { id: 'fin-yard-clay', material: 'clay', label: 'Fin Yard silt clay', x: -346, z: -1494, radius: 4, tool: scoop, uses: 2, stop: 6 },
  { id: 'mouth-fan-pebbles', material: 'river-pebbles', label: 'Outlet fan gravel', x: -212, z: -1602, radius: 4, tool: scoop, uses: 2, stop: 6 },
  { id: 'temple-pebbles', material: 'river-pebbles', label: 'Temple reach gravel', x: 644, z: -1812, radius: 4, tool: scoop, uses: 2, stop: 6 },
  // Stop 7, canyon head.
  { id: 'narrows-gypsum', material: 'gypsum', label: 'Narrows foot veins', x: 1435, z: -1900, radius: 4, tool: drill, uses: 2, stop: 7 },
  { id: 'head-opal', material: 'opal', label: 'Canyon head opal', x: 1568, z: -1969, radius: 4, tool: drill, uses: 2, stop: 7 },
  { id: 'head-pebbles', material: 'river-pebbles', label: 'Canyon head gravel', x: 1556, z: -1963, radius: 4, tool: scoop, uses: 2, stop: 7 },
  { id: 'rim-opal', material: 'opal', label: 'South Rim opal', x: 1460, z: -1720, radius: 4, tool: drill, uses: 2, stop: 7 },
  { id: 'rim-drift', material: 'basalt-sand', label: 'South Rim drift', x: 1600, z: -1720, radius: 4, tool: scoop, uses: 3, stop: 7 },
  // On the drive up: a drift by the Stair, impact glass and a drift on the plateau.
  { id: 'stair-drift', material: 'basalt-sand', label: 'Stair drift', x: 308, z: -1280, radius: 4, tool: scoop, uses: 3, stop: 7 },
  { id: 'plateau-glass', material: 'spherule-glass', label: 'Plateau impact glass', x: 1166, z: -1446, radius: 4, tool: scoop, uses: 2, stop: 7 },
  { id: 'plateau-drift', material: 'basalt-sand', label: 'Plateau drift', x: 1788, z: -1618, radius: 4, tool: scoop, uses: 3, stop: 7 },
  // Stop 8, Sinter Terrace and Ember Table.
  { id: 'sinter-opal', material: 'opal', label: 'Sinter opal', x: 2260, z: -1800, radius: 4, tool: drill, uses: 2, stop: 8 },
  { id: 'sinter-olivine', material: 'olivine-sand', label: 'Sinter olivine sand', x: 2375, z: -1800, radius: 4, tool: scoop, uses: 2, stop: 8 },
  { id: 'table-olivine', material: 'olivine-sand', label: 'Ember Table olivine sand', x: 2520, z: -1795, radius: 4, tool: scoop, uses: 2, stop: 8 },
  { id: 'table-drift', material: 'basalt-sand', label: 'Ember Table drift', x: 2216, z: -1724, radius: 4, tool: scoop, uses: 3, stop: 8 },
  // Gravel in Inlet Wash, dark magnetite sand between the flows, a drift on the north table.
  { id: 'wash-pebbles', material: 'river-pebbles', label: 'Inlet Wash gravel', x: 1956, z: -1894, radius: 4, tool: scoop, uses: 2, stop: 8 },
  { id: 'table-magnetite', material: 'magnetite', label: 'Ember Table magnetite sand', x: 2450, z: -1656, radius: 4, tool: scoop, uses: 2, stop: 8 },
  { id: 'table-drift-north', material: 'basalt-sand', label: 'Ember Table drift, north', x: 2606, z: -2050, radius: 4, tool: scoop, uses: 3, stop: 8 },
  // Stop 9, Umbra: silica crust by First Light, ice in the tube's shade.
  { id: 'skylight-opal', material: 'opal', label: 'First Light silica', x: 2700, z: -1045, radius: 4, tool: drill, uses: 2, stop: 9 },
  { id: 'tube-ice', material: 'ice', label: 'Umbra Tube ice', x: 2785, z: -1074, radius: 4, tool: drill, uses: 2, stop: 9 },
  { id: 'tube-ice-east', material: 'ice', label: 'Umbra Tube ice, east', x: 3040, z: -1161, radius: 4, tool: drill, uses: 2, stop: 9 },
  { id: 'table-olivine-south', material: 'olivine-sand', label: 'Ember Table olivine sand, south', x: 2660, z: -1810, radius: 4, tool: scoop, uses: 2, stop: 9 },
  // Olivine sand on the north table and by Middle Eye.
  { id: 'table-olivine-north', material: 'olivine-sand', label: 'Ember Table olivine sand, north', x: 2856, z: -1938, radius: 4, tool: scoop, uses: 2, stop: 9 },
  { id: 'skylight-olivine', material: 'olivine-sand', label: 'Middle Eye olivine sand', x: 2906, z: -1332, radius: 4, tool: scoop, uses: 2, stop: 9 },
  // Stop 10, foothills.
  { id: 'foothills-olivine', material: 'olivine-sand', label: 'Foothills olivine sand', x: 3650, z: -1680, radius: 4, tool: scoop, uses: 2, stop: 10 },
  { id: 'foothills-drift', material: 'basalt-sand', label: 'Foothills drift', x: 3590, z: -1760, radius: 4, tool: scoop, uses: 3, stop: 10 },
  // Between the a'a flows: olivine, magnetite, and a drift by the side cone.
  { id: 'foothills-olivine-north', material: 'olivine-sand', label: 'Foothills olivine sand, north', x: 3472, z: -1940, radius: 4, tool: scoop, uses: 2, stop: 10 },
  { id: 'foothills-magnetite', material: 'magnetite', label: 'Foothills magnetite sand', x: 3358, z: -1736, radius: 4, tool: scoop, uses: 2, stop: 10 },
  { id: 'cone-drift', material: 'basalt-sand', label: 'Side cone drift', x: 3310, z: -1328, radius: 4, tool: scoop, uses: 3, stop: 10 },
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
