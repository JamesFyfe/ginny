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
   * A scarp instead of a smooth blend: talus, a wandering cliff and spurs.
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
export type MapMound = { at: PlanPoint; rx: number; ry: number; yaw?: number; height: number; tint?: string; flat?: number }
/** Flat-topped hill at an absolute height. Applied after the canyons, so a butte can stand inside one. */
export type MapMesa = { at: PlanPoint; radius: number; top: number }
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
 * Umbra Tube, as a roofed trench: the ground is cut to `floor` within `halfWidth`
 * of the centreline (walls `wall` metres wide), and a roof (game/tube.ts) spans it
 * at `ceiling` except over the skylights. The last `chokeLength` metres rise to
 * above the ceiling: the collapse that blocks the east end.
 */
export type MapTube = {
  points: readonly PlanPoint[]
  halfWidth: number
  wall: number
  floor: number
  ceiling: number
  /** Roof half-width: wider than the trench, so it rests on the walls. */
  roofHalfWidth: number
  /** Roof pieces are at most this long, each topped at the ground beside it. */
  roofPiece: number
  chokeLength: number
  /** Colour of the roof slabs: the table's dark basalt. */
  roofColor: string
}

/**
 * A cross-section of a canyon. The floor is flat out to `halfWidth`; the walls
 * climb from there to `rim` at `rimHalfWidth` in cliffs and terraces, then keep
 * climbing until they meet the ground around. The wall line wanders.
 */
export type MapCanyonStation = { at: PlanPoint; floor: number; halfWidth: number; rimHalfWidth: number; rim: number }
export type MapCanyon = { name: string; stations: readonly MapCanyonStation[] }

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
  /**
   * Design sketch of the wall, floor edge (0) to rim (1). The height field builds
   * its own wandering cliffs from this idea; it does not trace this polyline.
   */
  canyonWall: readonly PlanPoint[]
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
      // On the straight line from the Knolls to Quarry, north of the rim track: the reason
      // Percy's route bends south onto the rim.
      outline: [[-715, 672], [-500, 655], [-500, 615], [-715, 615]],
      level: 20,
      feather: 30,
      tint: '#b8977a',
      tintStrength: 0.55,
    },
    {
      // +95 m at the scarp above the canyon mouth, rising east to +290 m at the canyon head.
      // The outline runs past the sand margin on the north and east so the plateau does not sag there.
      name: 'Plateau',
      outline: [
        [-330, 3700], [6600, 3700], [6600, 720], [1500, 760], [900, 1060], [450, 1300],
        [150, 1390], [-60, 1490], [-200, 1560], [-280, 1760], [-320, 2050],
      ],
      level: 95,
      rise: { from: [100, 0], to: [1250, 0], toLevel: 290 },
      feather: 240,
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
    // Near stop 1. Its south foot is the spherule patch (sites.ts).
    { at: [-249.9, 449.6], rx: 40.2, ry: 19.3, height: 4 },
    // Knolls: tops 18–35 m, each with a small level top to land on.
    { at: [-482.3, 918], rx: 70.7, ry: 35.4, height: 17, flat: 0.25 },
    { at: [-342.4, 758.8], rx: 109.3, ry: 54.7, yaw: 0.05, height: 30, flat: 0.2 },
    { at: [-561.1, 578.8], rx: 90, ry: 48.2, height: 20, flat: 0.2 },
    { at: [-102.9, 638.3], rx: 80.4, ry: 40.2, height: 14, flat: 0.25 },
    // Quarry's lobate ejecta to the southeast.
    { at: [-960, 140], rx: 240, ry: 105, yaw: -0.2, height: 4 },
    { at: [-1200, 40], rx: 160, ry: 90, height: 3 },
    // The Sunbar: a sand terrace against the Amphitheater's north wall.
    { at: [835, 1880], rx: 75, ry: 25, height: 2, tint: '#c9a27a' },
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
  ],
  mesas: [
    // Kite Butte, the delta front.
    { at: [-643.1, 1562.7], radius: 45, top: 30 },
    // The Temple, standing free in Inlet Vallis, its cap below the rim.
    { at: [480, 1840], radius: 65, top: 144 },
  ],
  craters: [
    // Secondary chain on the flats. The mission photographs the third (chain-1) and the
    // fifth (chain-2), which is past the bigger mast's range from stop 1.
    { at: [-800, 240], radius: 25.7, depth: 6, rim: 1.5 },
    { at: [-660.1, 161.2], radius: 16.1, depth: 4, rim: 1 },
    { at: [-500.9, 80.9], radius: 22.5, depth: 5, rim: 1.2 },
    { at: [-361, -18.8], radius: 14.5, depth: 3, rim: 1.1 },
    { at: [-221.2, -99.2], radius: 19.3, depth: 4, rim: 1 },
    // Pedestal crater near stop 1, standing about 3 m above the plain.
    { at: [-446, 379], radius: 22.5, depth: 4, rim: 1, pedestal: 3 },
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
    // Pressure ridges in the foothills flows, clear of the track.
    { points: [[3350, 1780], [3550, 1860]], halfWidth: 10, height: 6 },
    { points: [[3550, 1500], [3750, 1560]], halfWidth: 9, height: 5 },
    { points: [[3150, 1720], [3300, 1800]], halfWidth: 8, height: 4 },
  ],
  troughs: [
    // Inlet Wash: the river on the plateau, from Sinter down to the canyon head. Kept first: playArea uses it.
    { points: [[2150, 1800], [1900, 1880], [1700, 1990]], halfWidth: 15, height: 4 },
    // Lava channel from the foothills toward the wash, beside it.
    { points: [[3300, 1900], [2950, 1960], [2600, 1960], [2300, 1940]], halfWidth: 12, height: 4 },
  ],
  ramps: [
    // The Stair: a talus ramp that climbs west along the scarp face to the South Rim, about 10°,
    // then the graded start of the rim road east.
    { points: [[420, 1200], [40, 1475], [300, 1465], [560, 1420], [740, 1220], [920, 1230], [1150, 1420], [1350, 1640], [1540, 1770]], levels: [10, 90, 129, 173, 201, 232, 274, 290, 287], halfWidth: 7, feather: 25 },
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
    // On the straight line from the Knolls to Quarry, north of the rim track: the reason
    // Percy's route bends south onto the rim.
    outline: [[-715, 672], [-500, 655], [-500, 615], [-715, 615]],
    spacing: 38.6,
    depth: 3,
    along: [-85, -255],
  },
  canyons: [
    {
      // Mouth to head, about 2 km of floor: the Gate, the Temple, the Amphitheater, the Narrows,
      // the dry fall, the head. Rims follow the plateau's rise.
      name: 'Inlet Vallis',
      stations: [
        { at: [-160, 1600], floor: 16, halfWidth: 65, rimHalfWidth: 160, rim: 95 },
        { at: [100, 1660], floor: 20, halfWidth: 60, rimHalfWidth: 160, rim: 95 },
        { at: [300, 1770], floor: 26, halfWidth: 70, rimHalfWidth: 190, rim: 129 },
        // The Temple stands here and splits the floor.
        { at: [480, 1840], floor: 32, halfWidth: 110, rimHalfWidth: 250, rim: 159 },
        // The Amphitheater.
        { at: [700, 1800], floor: 38, halfWidth: 150, rimHalfWidth: 320, rim: 197 },
        { at: [880, 1730], floor: 42, halfWidth: 140, rimHalfWidth: 300, rim: 227 },
        // The Narrows.
        { at: [1030, 1830], floor: 48, halfWidth: 14, rimHalfWidth: 75, rim: 253 },
        { at: [1200, 1930], floor: 53, halfWidth: 10, rimHalfWidth: 65, rim: 282 },
        { at: [1380, 1890], floor: 57, halfWidth: 11, rimHalfWidth: 70, rim: 290 },
        { at: [1460, 1900], floor: 60, halfWidth: 11, rimHalfWidth: 72, rim: 290 },
        // The 25 m dry fall, then the box head.
        { at: [1475, 1903], floor: 85, halfWidth: 12, rimHalfWidth: 75, rim: 290 },
        { at: [1560, 1960], floor: 85, halfWidth: 75, rimHalfWidth: 150, rim: 290 },
        { at: [1640, 1990], floor: 86, halfWidth: 60, rimHalfWidth: 130, rim: 290 },
      ],
    },
    {
      // Side canyon from the South Rim into the Amphitheater. The rover drives round its head.
      name: 'Side canyon',
      stations: [
        { at: [830, 1300], floor: 210, halfWidth: 4, rimHalfWidth: 18, rim: 219 },
        { at: [815, 1450], floor: 140, halfWidth: 10, rimHalfWidth: 40, rim: 216 },
        { at: [800, 1600], floor: 42, halfWidth: 18, rimHalfWidth: 60, rim: 214 },
      ],
    },
  ],
  // Cliffs and benches, like a small Grand Canyon: talus, then alternating
  // walls and terraces up to a broken rim. The height field wanders this line.
  canyonWall: [
    [0, 0],
    [0.05, 0.03],
    [0.13, 0.24],
    [0.21, 0.3],
    [0.3, 0.48],
    [0.4, 0.54],
    [0.52, 0.72],
    [0.62, 0.77],
    [0.76, 0.93],
    [0.88, 0.97],
    [1, 1],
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
    { name: 'First Light', at: [2400, 1450], radius: 20 },
    { name: 'Middle Eye', at: [2650, 1500], radius: 28 },
    { name: 'Dim Eye', at: [2900, 1560], radius: 18 },
  ],
  tubeFloor: 285,
  // West to east: First Light is the west end, the choke the east end. Percy drives round the west end.
  tube: {
    points: [[2400, 1450], [2650, 1500], [2900, 1560], [3300, 1650]],
    halfWidth: 9,
    wall: 2,
    floor: 285,
    ceiling: 297,
    roofHalfWidth: 12,
    roofPiece: 25,
    chokeLength: 40,
    roofColor: '#4a3428',
  },
  swell: { wavelength: 560, amplitude: 5.5 },
}

/** Rover route, docs/map.png's dark line, from the pad to Middle Eye. */
export const roverRoutePlan: readonly PlanPoint[] = [
  [0, 0],
  // Stop 1, already on the way to the Knolls.
  [-305, 430],
  [-361.7, 501.6],
  [-440.5, 678.5],
  [-622.2, 739.5],
  [-763.7, 678.5],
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
  // Sinter Terrace, then round the west end of Umbra Tube, clear of First Light.
  [2200, 1750],
  [2340, 1410],
  [2500, 1390],
  // On the south rim of Middle Eye, the door into the tube.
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
  { name: '1 · Silt Flats', at: [-305, 430] },
  { name: '2 · Knolls', at: [-440.5, 678.5] },
  { name: '3 · Quarry rim', at: [-763.7, 678.5] },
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
  [-763.7, 678.5],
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
  { name: 'Fracture pavement', at: [16, 756], minor: true },
  { name: 'Quarry Crater', at: [-1320, 560] },
  { name: 'Slipface Hollow', at: [-402, 1170] },
  { name: 'Stillwater', at: [-1158, 1402] },
  { name: 'Kite Butte', at: [-643, 1563], minor: true },
  { name: 'Inverted channel', at: [-450, 1527], minor: true },
  { name: 'Fin Yard', at: [-300, 1430], minor: true },
  { name: 'The Stair', at: [230, 1340], minor: true },
  { name: 'Inlet Vallis', at: [300, 1770] },
  { name: 'Temple', at: [480, 1840], minor: true },
  { name: 'Amphitheater', at: [790, 1765], minor: true },
  { name: 'Sunbar', at: [835, 1880], minor: true },
  { name: 'Narrows', at: [1200, 1930], minor: true },
  { name: 'Plunge pool', at: [1515, 1932], minor: true },
  { name: 'Inlet Wash', at: [1900, 1880], minor: true },
  { name: 'Sinter Terrace', at: [2230, 1800], minor: true },
  { name: 'Ember Table', at: [2700, 2100] },
  { name: 'First Light', at: [2400, 1450], minor: true },
  { name: 'Middle Eye', at: [2650, 1500], minor: true },
  { name: 'Dim Eye', at: [2900, 1560], minor: true },
  { name: 'The choke', at: [3300, 1650], minor: true },
  { name: 'Foothills', at: [3500, 2250] },
  { name: 'Cinder Mons', at: [5000, 1700] },
  { name: 'Pedestal crater', at: [-570, 330], minor: true },
]

/** Plan point [east, north] to world metres (north is -z). */
export function plan(point: PlanPoint): { x: number; z: number } {
  return { x: point[0], z: point[1] === 0 ? 0 : -point[1] }
}
