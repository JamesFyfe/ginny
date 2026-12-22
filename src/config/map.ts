/**
 * Whole-map layout from docs/map.md, blocked out at low detail.
 *
 * Every coordinate here is world metres from the pad as [east, north].
 * `plan()` turns a point into world x/z (north is -z). `node scripts/map-preview.ts`
 * renders this layout to docs/map.svg.
 * Heights are metres above the Silt Flats datum. Radii and widths are metres.
 */

export type PlanPoint = readonly [number, number]

export type MapRegion = {
  name: string
  outline: readonly PlanPoint[]
  /** Ground level inside, metres above the datum. */
  level: number
  /** Level that rises across the region: `level` at or before `from`, `toLevel` at or past `to`. */
  rise?: { from: PlanPoint; to: PlanPoint; toLevel: number }
  /** Metres either side of the border over which the level blends in. */
  feather: number
  /**
   * A rolling slope with an uneven toe and crest.
   * Used for the plateau edge above the lake.
   */
  scarp?: boolean
  /** Ground tint, mixed into the sand colour. */
  tint?: string
  tintStrength?: number
  /** Jagged relief added inside, metres of ridged noise: lava flow fields. */
  rough?: { amplitude: number; wavelength: number }
}

/**
 * Round or oval mound added on top of the ground. `flat` is the fraction of the
 * radius that is a level top (0 is a dome), so a knoll has somewhere to land.
 */
export type MapMound = { at: PlanPoint; rx: number; ry: number; yaw?: number; height: number; tint?: string; flat?: number; rocky?: boolean }
/** Flat-topped hill at an absolute height. Applied after the canyons, so a butte can stand inside one. */
export type MapMesa = { at: PlanPoint; radius: number; top: number; terraced?: boolean }
/**
 * Bowl crater with a raised rim. Applied after the canyons, so a pool can sit on a canyon floor.
 * `floorRadius` gives it a flat floor that wide, with the walls steepened to keep the depth.
 */
export type MapCrater = { at: PlanPoint; radius: number; depth: number; rim: number; pedestal?: number; floorRadius?: number }
/** Crescent dune. Horns point downwind (south). */
export type MapDune = { at: PlanPoint; radius: number; height: number }
/** Line feature. Half-width in metres. `flat` is a level crest (or floor) that many metres either side. */
export type MapLine = { points: readonly PlanPoint[]; halfWidth: number; height: number; flat?: number }
/** A small level spot at an absolute height, cut or filled: a landing notch, a flat bit of rim. */
export type MapPad = { name: string; at: PlanPoint; radius: number; top: number }

/**
 * From the lake outlet up to the collapse. The first segment runs south
 * from the lip when followed downhill. The floor levels off at First Light.
 */
export type MapTube = {
  points: readonly PlanPoint[]
  halfWidth: number
  wall: number
  floor: number
  ceiling: number
  outletDrop: number
  chokeLength: number
}

/**
 * A cross-section of a canyon. Scree fills the margins inside `halfWidth`. The walls
 * meet the local ground near `rimHalfWidth`. The nominal rim sets the radio
 * shadow. Stations advance east or north along the indicated axis.
 */
export type MapCanyonStation = { at: PlanPoint; floor: number; halfWidth: number; rimHalfWidth: number; rim: number }
export type MapCanyon = { name: string; axis: 'east' | 'north'; stations: readonly MapCanyonStation[] }

/**
 * Cinder Mons. A concave cone (`profile` > 1 steepens it toward the top) rising
 * from the local ground to `top` at the crater rim, roughened and cut by gullies,
 * with contour shelves to land on, a summit crater and a vent in its floor.
 * The shelves follow the slope; they are not circular pads.
 */
export type MapVolcano = {
  at: PlanPoint
  baseRadius: number
  top: number
  profile: number
  /** Metres of relief noise on the flanks; gullies cut about this deep. */
  roughness: number
  /** Gullies round the cone. */
  gullies: number
  craterRadius: number
  craterDepth: number
  /** The way in for the ending: a shaft in the crater floor. */
  ventRadius: number
  ventDepth: number
  /** Landing shelves on the climb, in climbing order. `top` is the height at `at`. */
  ledges: readonly { name: string; at: PlanPoint; radius: number; top: number }[]
}

/** A graded track: the ground is set to a straight grade between the levels at each point. */
export type MapRamp = { points: readonly PlanPoint[]; levels: readonly number[]; halfWidth: number; feather: number }

export type MapLayout = {
  /** World-space bounds of the meshed map, metres. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** Distance from the pad inside which the map adds nothing (the detailed patch). */
  quietRadius: number
  /** Broad level of the ground between regions, by inverse-distance weighting. */
  skirt: readonly { at: PlanPoint; level: number }[]
  /** Applied in order: later regions win where they overlap. */
  regions: readonly MapRegion[]
  mounds: readonly MapMound[]
  mesas: readonly MapMesa[]
  craters: readonly MapCrater[]
  dunes: readonly MapDune[]
  /** Raised lines: the inverted channel, yardang fins. */
  ridges: readonly MapLine[]
  /** Shallow troughs: Inlet Wash, the lava channel. Height is depth. */
  troughs: readonly MapLine[]
  ramps: readonly MapRamp[]
  quarry: { at: PlanPoint; radius: number; floorRadius: number; rim: number; floor: number }
  fracture: { outline: readonly PlanPoint[]; spacing: number; depth: number; along: PlanPoint }
  canyons: readonly MapCanyon[]
  volcano: MapVolcano
  /** Level landing spots, applied after the volcano: notches, rim spots. */
  pads: readonly MapPad[]
  /** Skylights into Umbra Tube, cut down to the tube floor. */
  skylights: readonly { name: string; at: PlanPoint; radius: number }[]
  tubeFloor: number
  tube: MapTube
  /** Broad undulation off the pad, metres. */
  swell: { wavelength: number; amplitude: number }
}

/** The fracture pavement's outline, south of Fork Butte (region and grooves share it). */
const fracturePavement: readonly PlanPoint[] = [
  [-780, 668], [-650, 664], [-560, 672], [-525, 655], [-530, 600], [-600, 585], [-700, 580], [-785, 600],
]

export const mapLayout: MapLayout = {
  bounds: { minX: -2050, maxX: 6500, minZ: -3300, maxZ: 620 },
  quietRadius: 110,
  skirt: [
    { at: [0, 35], level: 0 },
    { at: [-161, -318], level: 0 },
    { at: [965, -206], level: 2 },
    { at: [-1286, -125], level: 5 },
    { at: [-241, 759], level: 5 },
    { at: [-1640, 518], level: 12 },
    { at: [-965, 1370], level: 16 },
    { at: [-1640, 1916], level: 24 },
    { at: [-700, 2100], level: 34 },
    // The open plain south of the plateau.
    { at: [300, 1150], level: 10 },
    { at: [1000, 750], level: 14 },
    { at: [1700, 400], level: 22 },
    { at: [2600, 300], level: 30 },
    { at: [1700, -400], level: 8 },
    { at: [3000, -300], level: 18 },
    // South of the volcanic ground, rising toward the volcano's apron.
    { at: [3800, 200], level: 80 },
    { at: [5200, 200], level: 200 },
    { at: [6300, 700], level: 320 },
  ],
  regions: [
    {
      name: 'Silt Flats',
      // Reaches north-west to stop 1, a short drive from the Knolls.
      outline: [[-560, 520], [-150, 530], [337.6, 418], [458.2, 19.3], [225.1, -237.9], [-643.1, -181.7], [-680, 300]],
      level: 0,
      feather: 90,
    },
    {
      name: 'Knoll Grounds',
      outline: [
        [-458.2, 1112.5], [276.5, 1056.3], [337.6, 498.4], [96.5, 520],
        [-150, 530], [-560, 520], [-680, 300], [-839.2, 279.7], [-819.9, 774.9],
      ],
      level: 4,
      feather: 80,
    },
    {
      name: 'Stillwater shore',
      outline: [
        [-1519.3, 1276.5], [-1339.2, 1517.7], [-839.2, 1696.1], [-257.2, 1678.5], [-40.2, 1482.3],
        [-180.1, 1217], [-562.7, 1075.6], [-1000, 1019.3], [-1438.9, 1117.4],
      ],
      level: 14,
      feather: 80,
      tint: '#a58f78',
      tintStrength: 0.5,
    },
    {
      name: 'Stillwater upper bench',
      outline: [
        [-1519.3, 1276.5], [-1339.2, 1517.7], [-839.2, 1696.1], [-321.5, 1681.7], [-450.2, 1578.8],
        [-868.2, 1543.4], [-1221.9, 1385.9], [-1334.4, 1209], [-1438.9, 1117.4],
      ],
      level: 18,
      feather: 18,
      tint: '#b39d84',
      tintStrength: 0.5,
    },
    {
      name: 'Slipface Hollow',
      outline: [[-659.2, 1233.1], [-176.8, 1249.2], [-225.1, 1144.7], [-450.2, 1056.3], [-659.2, 1064.3]],
      level: 7,
      feather: 50,
      tint: '#5d4535',
      tintStrength: 0.6,
    },
    {
      name: 'Fracture pavement',
      // South of Fork Butte, on the left-hand way round to Quarry's rim: grooved, broken
      // slabs that Percy cannot cross, so the route bends north round the butte.
      outline: fracturePavement,
      level: 9,
      feather: 30,
      tint: '#7d5f4b',
      tintStrength: 0.6,
      rough: { amplitude: 2.4, wavelength: 13 },
    },
    {
      // +95 m at the scarp above the canyon mouth, rising east to +290 m at the canyon head.
      // The outline runs past the sand margin on the north and east so the plateau does not sag there.
      name: 'Plateau',
      outline: [
        [-330, 3700], [6600, 3700], [6600, 720], [1500, 760], [900, 1060], [450, 1300],
        [150, 1390], [-60, 1540], [-200, 1700], [-280, 1830], [-320, 2050],
      ],
      level: 95,
      rise: { from: [100, 0], to: [1250, 0], toLevel: 290 },
      feather: 760,
      scarp: true,
      tint: '#9a7556',
      tintStrength: 0.35,
    },
    {
      name: 'Ember Table',
      outline: [[2150, 2300], [3250, 2400], [3250, 950], [2150, 1050], [2100, 1500]],
      level: 305,
      feather: 60,
      tint: '#5b4031',
      tintStrength: 0.7,
    },
    {
      name: 'Olivine sand',
      outline: [[2500, 1760], [2720, 1780], [2710, 1850], [2510, 1830]],
      level: 305,
      feather: 30,
      tint: '#3e3129',
      tintStrength: 0.6,
    },
    {
      // Jagged a'a flows climbing to the volcano: few flat spots, rocks that clip blades.
      name: 'Foothills',
      outline: [[3150, 1050], [3600, 900], [4200, 1000], [4450, 1500], [4300, 2200], [3800, 2450], [3250, 2300], [3150, 1700]],
      level: 320,
      rise: { from: [3300, 0], to: [4300, 0], toLevel: 400 },
      feather: 120,
      tint: '#4a3428',
      tintStrength: 0.6,
      rough: { amplitude: 4.5, wavelength: 58 },
    },
    {
      name: 'Volcano apron',
      outline: [[4100, 800], [5200, 350], [6300, 600], [6600, 1700], [6300, 2900], [5200, 3200], [4100, 2700], [3900, 1700]],
      level: 400,
      feather: 300,
      tint: '#4a3428',
      tintStrength: 0.5,
    },
  ],
  mounds: [
    // Silt Flats hummocks.
    { at: [57.9, 159.2], rx: 35.4, ry: 19.3, height: 5 },
    { at: [-262.1, 80.4], rx: 49.8, ry: 25.7, yaw: -0.15, height: 7 },
    // Just east of stop 1. Its south foot is the spherule patch (sites.ts).
    { at: [-150, 310], rx: 40.2, ry: 19.3, height: 4 },
    // Knolls: tops 18–35 m, each with a small level top to land on.
    { at: [-482.3, 918], rx: 70.7, ry: 35.4, height: 17, flat: 0.25 },
    { at: [-342.4, 758.8], rx: 109.3, ry: 54.7, yaw: 0.05, height: 30, flat: 0.2 },
    // South-west knoll, south of the fracture pavement.
    { at: [-561.1, 518.8], rx: 90, ry: 48.2, height: 20, flat: 0.2 },
    { at: [-102.9, 638.3], rx: 80.4, ry: 40.2, height: 14, flat: 0.25 },
    // Quarry's lobate ejecta to the southeast.
    { at: [-960, 140], rx: 240, ry: 105, yaw: -0.2, height: 4 },
    { at: [-1200, 40], rx: 160, ry: 90, height: 3 },
    // Sinter Terrace, a pale mound on Ember Table's west edge.
    { at: [2230, 1800], rx: 75, ry: 40, height: 4, tint: '#d9c8ae' },
    // Rootless cones where the last flows crossed the wet inlet.
    { at: [2300, 1860], rx: 11, ry: 11, height: 5 },
    { at: [2325, 1830], rx: 14, ry: 14, height: 6 },
    { at: [2280, 1890], rx: 10, ry: 10, height: 4 },
    { at: [2345, 1880], rx: 10, ry: 10, height: 4 },
    { at: [2310, 1915], rx: 9, ry: 9, height: 3 },
    // Side cones in the foothills; their summit craters are in `craters`.
    { at: [3450, 1420], rx: 110, ry: 110, height: 55 },
    { at: [3620, 2000], rx: 140, ry: 140, height: 75 },
    { at: [3950, 1980], rx: 100, ry: 100, height: 45 },
    { at: [3330, 1960], rx: 90, ry: 90, height: 35 },
    // Broken outcrops on either side of the drive. Overlapping spurs share a foot.
    { at: [3190, 1280], rx: 122, ry: 78, yaw: 0.54, height: 43, rocky: true },
    { at: [3310, 1190], rx: 170, ry: 116, yaw: 0.35, height: 79, rocky: true },
    { at: [3470, 1105], rx: 158, ry: 86, yaw: 0.65, height: 56, rocky: true },
    { at: [3610, 1220], rx: 172, ry: 144, yaw: -0.52, height: 93, rocky: true },
    { at: [3690, 1375], rx: 128, ry: 86, yaw: -0.85, height: 60, rocky: true },
    { at: [3800, 1160], rx: 132, ry: 104, yaw: 0.36, height: 68, rocky: true },
    { at: [3950, 1250], rx: 168, ry: 108, yaw: -0.58, height: 79, rocky: true },
    { at: [3585, 1500], rx: 85, ry: 61, yaw: 0.23, height: 34, rocky: true },
    { at: [3230, 1800], rx: 114, ry: 74, yaw: -0.18, height: 48, rocky: true },
    { at: [3400, 1825], rx: 118, ry: 92, yaw: 0.72, height: 66, rocky: true },
    { at: [3170, 2035], rx: 125, ry: 87, yaw: 0.87, height: 52, rocky: true },
    { at: [3350, 2160], rx: 171, ry: 131, yaw: -0.44, height: 87, rocky: true },
    { at: [3510, 2220], rx: 125, ry: 98, yaw: 0.28, height: 57, rocky: true },
    { at: [3740, 2180], rx: 190, ry: 138, yaw: 0.42, height: 96, rocky: true },
    { at: [3840, 2040], rx: 112, ry: 76, yaw: 0.96, height: 53, rocky: true },
    { at: [3980, 2220], rx: 166, ry: 95, yaw: -0.35, height: 72, rocky: true },
  ],
  mesas: [
    // Kite Butte, the delta front.
    { at: [-643.1, 1562.7], radius: 45, top: 30 },
    // Fork Butte, between the Knolls and Quarry's rim: Percy cannot see past it to choose a way round.
    { at: [-605, 705], radius: 38, top: 38 },
    // The Temple, on the north bank of Inlet Vallis, its cap below the rim.
    { at: [480, 1910], radius: 65, top: 144, terraced: true },
  ],
  craters: [
    // Secondary chain on the flats. The mission photographs the third (chain-1) and the
    // fifth (chain-2), which is past the bigger mast's range from stop 1.
    { at: [-800, 240], radius: 25.7, depth: 6, rim: 1.5 },
    { at: [-660.1, 161.2], radius: 16.1, depth: 4, rim: 1 },
    { at: [-500.9, 80.9], radius: 22.5, depth: 5, rim: 1.2 },
    { at: [-361, -18.8], radius: 14.5, depth: 3, rim: 1.1 },
    { at: [-221.2, -99.2], radius: 19.3, depth: 4, rim: 1 },
    // Pedestal crater west of the drive from stop 1 to the Knolls, standing about 3 m above the plain.
    { at: [-405, 455], radius: 22.5, depth: 4, rim: 1, pedestal: 3 },
    // The 30 m pit on Quarry's floor, with a small flat floor.
    { at: [-1415, 515], radius: 26, depth: 30, rim: 0, floorRadius: 9 },
    // The plunge pool under the dry fall at the canyon head.
    { at: [1515, 1932], radius: 35, depth: 8, rim: 0 },
    // Side-cone summit craters in the foothills.
    { at: [3450, 1420], radius: 25, depth: 12, rim: 2 },
    { at: [3620, 2000], radius: 32, depth: 15, rim: 2 },
    { at: [3950, 1980], radius: 22, depth: 10, rim: 2 },
    // Cinder Mons' summit crater and vent are in `volcano`.
  ],
  dunes: [
    // Slipface barchans.
    { at: [-562.7, 1184.9], radius: 32.2, height: 7 },
    { at: [-422.8, 1209], radius: 35.4, height: 8 },
    { at: [-262.1, 1192.9], radius: 28.9, height: 6 },
    { at: [-602.9, 1080.4], radius: 32.2, height: 6 },
    { at: [-342.4, 1125.4], radius: 38.6, height: 8 },
    { at: [-463, 1048.2], radius: 25.7, height: 5 },
    // Quarry floor dune.
    { at: [-1235, 445], radius: 26, height: 7 },
  ],
  ridges: [
    // Inverted channel: the river's skeleton across Stillwater, from the canyon mouth.
    { points: [[-150, 1640], [-450.2, 1527.3], [-643.1, 1398.7], [-803.9, 1292.6]], halfWidth: 9, height: 3 },
    // Fin Yard yardangs at the scarp foot, running north–south.
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(
      (index): MapLine => ({
        points: [
          [-380 + index * 22, 1470 - (index % 3) * 6],
          [-383 + index * 22, 1400 + (index % 2) * 8],
        ],
        halfWidth: 4,
        height: 5,
      }),
    ),
  ],
  troughs: [
    // Inlet Wash: the river on the plateau, from Sinter down to the canyon head. Kept first: playArea uses it.
    { points: [[2150, 1800], [1900, 1880]], halfWidth: 15, height: 4 },
    // Lava channel from the foothills toward the wash, beside it.
    { points: [[3300, 1900], [2950, 1960], [2600, 1960], [2300, 1940]], halfWidth: 12, height: 4 },
  ],
  ramps: [
    // The Stair climbs west from the broad shoulder to the South Rim,
    // then the graded road follows the rim east.
    { points: [[420, 1200], [40, 1475], [300, 1465], [560, 1420], [740, 1220], [920, 1230], [1150, 1420], [1350, 1640], [1540, 1770]], levels: [54, 80, 128, 170, 187, 228, 274, 290, 287], halfWidth: 7, feather: 48 },
    // Percy's scouted track through the foothills a'a, graded smooth.
    {
      points: [[2800, 1430], [3050, 1480], [3300, 1560], [3500, 1650], [3700, 1760]],
      levels: [305, 307, 320, 336, 352],
      halfWidth: 6,
      feather: 20,
    },
  ],
  quarry: { at: [-1320, 560], radius: 480, floorRadius: 210, rim: 34, floor: -34 },
  fracture: {
    // South of Fork Butte: the reason Percy's route bends north round it. Close, deep
    // grooves across the way west, on rough broken ground (the region's `rough`).
    outline: fracturePavement,
    spacing: 14,
    depth: 4.5,
    along: [-85, -255],
  },
  canyons: [
    {
      // Mouth to head, about 2 km of floor: the Gate, the Temple, the Amphitheater, the Narrows,
      // the dry fall, the head. Rims follow the plateau's rise.
      name: 'Inlet Vallis',
      axis: 'east',
      stations: [
        { at: [-360, 1560], floor: 14, halfWidth: 110, rimHalfWidth: 235, rim: 27 },
        { at: [-160, 1600], floor: 16, halfWidth: 65, rimHalfWidth: 160, rim: 95 },
        { at: [100, 1660], floor: 20, halfWidth: 60, rimHalfWidth: 160, rim: 95 },
        { at: [300, 1770], floor: 26, halfWidth: 70, rimHalfWidth: 190, rim: 129 },
        // The channel passes south of the Temple.
        { at: [480, 1840], floor: 32, halfWidth: 110, rimHalfWidth: 250, rim: 159 },
        // The Amphitheater.
        { at: [700, 1800], floor: 38, halfWidth: 150, rimHalfWidth: 320, rim: 197 },
        { at: [880, 1730], floor: 42, halfWidth: 154, rimHalfWidth: 296, rim: 227 },
        // The Narrows.
        { at: [1030, 1830], floor: 48, halfWidth: 14, rimHalfWidth: 106, rim: 253 },
        { at: [1200, 1930], floor: 53, halfWidth: 12, rimHalfWidth: 94, rim: 282 },
        { at: [1380, 1890], floor: 57, halfWidth: 12, rimHalfWidth: 102, rim: 290 },
        { at: [1460, 1900], floor: 60, halfWidth: 12, rimHalfWidth: 108, rim: 290 },
        // The 25 m dry fall and the plunge basin.
        { at: [1475, 1903], floor: 85, halfWidth: 18, rimHalfWidth: 112, rim: 290 },
        { at: [1560, 1960], floor: 85, halfWidth: 75, rimHalfWidth: 150, rim: 290 },
        // A retreating series of dry falls up to Inlet Wash.
        { at: [1640, 1990], floor: 90, halfWidth: 48, rimHalfWidth: 144, rim: 290 },
        { at: [1685, 1982], floor: 120, halfWidth: 26, rimHalfWidth: 120, rim: 290 },
        { at: [1710, 1960], floor: 176, halfWidth: 19, rimHalfWidth: 111, rim: 290 },
        { at: [1760, 1920], floor: 190, halfWidth: 23, rimHalfWidth: 88, rim: 290 },
        { at: [1790, 1924], floor: 241, halfWidth: 11, rimHalfWidth: 68, rim: 290 },
        { at: [1850, 1900], floor: 270, halfWidth: 9, rimHalfWidth: 47, rim: 290 },
        { at: [1900, 1880], floor: 285, halfWidth: 6, rimHalfWidth: 23, rim: 290 },
      ],
    },
    {
      // Side canyon from the South Rim into the Amphitheater. The rover drives round its head.
      name: 'Side canyon',
      axis: 'north',
      stations: [
        { at: [830, 1300], floor: 210, halfWidth: 4, rimHalfWidth: 18, rim: 219 },
        { at: [815, 1450], floor: 140, halfWidth: 10, rimHalfWidth: 40, rim: 216 },
        { at: [800, 1600], floor: 62, halfWidth: 18, rimHalfWidth: 60, rim: 214 },
        { at: [776, 1740], floor: 40, halfWidth: 9, rimHalfWidth: 49, rim: 210 },
      ],
    },
    {
      // Tributaries bite through the north benches, leaving promontories between them.
      name: 'North fork',
      axis: 'north',
      stations: [
        { at: [652, 1815], floor: 37, halfWidth: 8, rimHalfWidth: 52, rim: 189 },
        { at: [625, 1950], floor: 55, halfWidth: 17, rimHalfWidth: 98, rim: 184 },
        { at: [606, 2045], floor: 72, halfWidth: 13, rimHalfWidth: 105, rim: 181 },
        { at: [550, 2150], floor: 121, halfWidth: 6, rimHalfWidth: 71, rim: 171 },
        { at: [574, 2250], floor: 171, halfWidth: 3, rimHalfWidth: 29, rim: 175 },
      ],
    },
    {
      name: 'Hanging valley',
      axis: 'north',
      stations: [
        { at: [902, 1820], floor: 60, halfWidth: 7, rimHalfWidth: 48, rim: 230 },
        { at: [925, 1915], floor: 103, halfWidth: 11, rimHalfWidth: 88, rim: 235 },
        { at: [948, 2010], floor: 167, halfWidth: 9, rimHalfWidth: 72, rim: 239 },
        { at: [932, 2110], floor: 228, halfWidth: 3, rimHalfWidth: 34, rim: 236 },
      ],
    },
    {
      name: 'South cleft',
      axis: 'north',
      stations: [
        { at: [1065, 1490], floor: 250, halfWidth: 3, rimHalfWidth: 24, rim: 259 },
        { at: [1030, 1550], floor: 196, halfWidth: 8, rimHalfWidth: 59, rim: 253 },
        { at: [1020, 1620], floor: 137, halfWidth: 12, rimHalfWidth: 76, rim: 251 },
        { at: [956, 1690], floor: 57, halfWidth: 10, rimHalfWidth: 65, rim: 240 },
        { at: [927, 1750], floor: 44, halfWidth: 6, rimHalfWidth: 38, rim: 235 },
      ],
    },
    {
      name: 'Head fork',
      axis: 'north',
      stations: [
        { at: [1610, 2040], floor: 88, halfWidth: 12, rimHalfWidth: 70, rim: 290 },
        { at: [1615, 2090], floor: 153, halfWidth: 9, rimHalfWidth: 79, rim: 290 },
        { at: [1665, 2165], floor: 232, halfWidth: 7, rimHalfWidth: 56, rim: 290 },
        { at: [1672, 2220], floor: 282, halfWidth: 3, rimHalfWidth: 24, rim: 290 },
      ],
    },
  ],
  // About 2.6 km across and 600 m above its apron; summit rim +1000 m. Ledges sit where the
  // cone reaches their height, on the west and south flanks, about every 150 m of climb.
  volcano: {
    at: [5000, 1700],
    baseRadius: 1300,
    top: 1000,
    profile: 1.6,
    roughness: 25,
    gullies: 14,
    craterRadius: 160,
    craterDepth: 60,
    ventRadius: 15,
    ventDepth: 80,
    ledges: [
      { name: 'Lava Bench', at: [3953, 1515], radius: 45, top: 450 },
      { name: 'Spatter Cone rim', at: [4398, 1278], radius: 40, top: 600 },
      { name: 'Collapse Shelf', at: [4752, 1270], radius: 35, top: 750 },
      { name: 'Shoulder', at: [4944, 1383], radius: 30, top: 880 },
      // A level spot on the crater's south rim, where the climb ends.
      { name: 'Summit rim', at: [5000, 1545], radius: 24, top: 1000 },
    ],
  },
  pads: [
    // The alcove: a notch in the Narrows' north wall at the entrance, 3 m above the floor.
    { name: 'Alcove', at: [1045.4, 1862.2], radius: 9, top: 51.9 },
    // A level spot on the inverted channel's crest, off Percy's track beside it.
    { name: 'Inverted channel', at: [-546.6, 1463], radius: 9, top: 19.1 },
    // A level stretch of the side cone's north rim.
    { name: 'Side cone rim', at: [3450, 1447], radius: 14, top: 372 },
  ],
  skylights: [
    { name: 'First Light', at: [2705, 1020], radius: 8 },
    { name: 'Middle Eye', at: [3000, 1155], radius: 7 },
  ],
  tubeFloor: 285,
  tube: {
    points: [
      [2540, 625], [2540, 770], [2548, 808], [2568, 844], [2606, 879],
      [2640, 900], [2668, 928], [2684, 967], [2705, 1020], [2742, 1055],
      [2785, 1074], [2835, 1080], [2875, 1090], [2920, 1118], [2960, 1142],
      [3000, 1155], [3040, 1161], [3075, 1175], [3110, 1200], [3155, 1232],
    ],
    halfWidth: 9,
    wall: 2,
    floor: 285,
    ceiling: 297,
    outletDrop: 48,
    chokeLength: 40,
  },
  swell: { wavelength: 560, amplitude: 5.5 },
}

/** Rover route, docs/map.png's dark line, from the pad to Foothills camp. */
export const roverRoutePlan: readonly PlanPoint[] = [
  [0, 0],
  // Stop 1, already on the way to the Knolls.
  [-215, 290],
  [-410, 610],
  // East of Fork Butte, where Percy waits for the scout (route-bend), then north round it.
  [-510, 690],
  [-555, 760],
  [-650, 770],
  [-775, 715],
  [-924.4, 1080.4],
  [-943.7, 1217],
  [-744.4, 1318.3],
  [-522.5, 1458.2],
  [-302.3, 1506.4],
  [-250, 1505],
  // Along the scarp foot to the bottom of the Stair, then up it to the South Rim.
  [-150, 1410],
  [150, 1290],
  [420, 1200],
  [40, 1475],
  [300, 1465],
  // Round the head of the side canyon, then the South Rim, clear of the edge.
  [560, 1420],
  [740, 1220],
  [920, 1230],
  [1150, 1420],
  [1350, 1640],
  // The overlook above the canyon head.
  [1540, 1770],
  [1750, 1720],
  [1980, 1740],
  // Sinter Terrace, then across Ember Table north of the tube.
  [2200, 1750],
  [2340, 1410],
  [2500, 1390],
  // Umbra camp, overlooking the approaches to the two skylights.
  [2650, 1460],
  // Through the foothills to the relay ridge.
  [2800, 1430],
  [3050, 1480],
  [3300, 1560],
  [3500, 1650],
  [3700, 1760],
]

/** Where the rover pauses, in drive order from docs/map.md. */
export const routeStops: readonly { name: string; at: PlanPoint }[] = [
  { name: '1 · Silt Flats', at: [-215, 290] },
  { name: '2 · Knolls', at: [-410, 610] },
  { name: '3 · Quarry rim', at: [-775, 715] },
  { name: '4 · Stillwater shore', at: [-943.7, 1217] },
  { name: '5 · Kite Butte', at: [-522.5, 1458.2] },
  { name: '6 · Inlet Vallis mouth', at: [-250, 1505] },
  { name: '7 · Canyon head', at: [1540, 1770] },
  { name: '8 · Sinter Terrace', at: [2200, 1750] },
  { name: '9 · Umbra', at: [2650, 1460] },
  { name: '10 · Foothills camp', at: [3700, 1760] },
]

/** Flight from Quarry's rim down to the floor. Full terrain follows it; it is not painted in the world. */
export const quarryFlight: readonly PlanPoint[] = [
  [-775, 715],
  [-1180, 640],
]

/** Dashed climb up Cinder Mons by its ledges. */
export const cinderMonsFlight: readonly PlanPoint[] = [
  [3700, 1760],
  [3953, 1515],
  [4398, 1278],
  [4752, 1270],
  [4944, 1383],
  [5000, 1520],
]

/** Off-route flights that keep full terrain: into Quarry, and up Cinder Mons. */
export const offRouteFlights: readonly (readonly PlanPoint[])[] = [quarryFlight, cinderMonsFlight]

export const mapLabels: readonly { name: string; at: PlanPoint; minor?: boolean }[] = [
  { name: 'Silt Flats', at: [150, 250] },
  { name: 'Knoll Grounds', at: [-338, 887] },
  { name: 'Fracture pavement', at: [-655, 625], minor: true },
  { name: 'Fork Butte', at: [-605, 735], minor: true },
  { name: 'Quarry Crater', at: [-1320, 560] },
  { name: 'Slipface Hollow', at: [-402, 1170] },
  { name: 'Stillwater', at: [-1158, 1402] },
  { name: 'Kite Butte', at: [-643, 1563], minor: true },
  { name: 'Inverted channel', at: [-450, 1527], minor: true },
  { name: 'Fin Yard', at: [-300, 1430], minor: true },
  { name: 'The Stair', at: [230, 1340], minor: true },
  { name: 'Inlet Vallis', at: [300, 1770] },
  { name: 'Temple', at: [480, 1910], minor: true },
  { name: 'Amphitheater', at: [790, 1850], minor: true },
  { name: 'Sunbar', at: [835, 1743], minor: true },
  { name: 'Narrows', at: [1200, 1930], minor: true },
  { name: 'Plunge pool', at: [1515, 1932], minor: true },
  { name: 'Inlet Wash', at: [1900, 1880], minor: true },
  { name: 'Sinter Terrace', at: [2230, 1800], minor: true },
  { name: 'Ember Table', at: [2700, 2100] },
  { name: 'First Light', at: [2705, 1020], minor: true },
  { name: 'Middle Eye', at: [3000, 1155], minor: true },
  { name: 'Dim Eye', at: [3075, 1175], minor: true },
  { name: 'Lake outlet', at: [2540, 770], minor: true },
  { name: 'The choke', at: [3155, 1232], minor: true },
  { name: 'Foothills', at: [3500, 2250] },
  { name: 'Cinder Mons', at: [5000, 1700] },
  { name: 'Pedestal crater', at: [-570, 330], minor: true },
]

/** Plan point [east, north] to world metres (north is -z). */
export function plan(point: PlanPoint): { x: number; z: number } {
  return { x: point[0], z: point[1] === 0 ? 0 : -point[1] }
}
