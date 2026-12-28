/**
 * Whole-map layout from docs/map.md, blocked out at low detail.
 *
 * Every coordinate here is world metres from the pad as [east, north].
 * `plan()` turns a point into world x/z (north is -z). `node scripts/map-preview.ts`
 * renders this layout to docs/map.svg.
 * Heights are metres above the flats datum. Radii and widths are metres.
 */
import route from './route.json' with { type: 'json' }

export type PlanPoint = readonly [number, number]

export type MapRegion = {
  name: string
  outline: readonly PlanPoint[]
  /** Ground level inside, metres above the datum. */
  level: number
  /** Level that rises across the region: `level` at or before `from`, `toLevel` at or past `to`. */
  rise?: { from: PlanPoint; to: PlanPoint; toLevel: number }
  /**
   * Steps in the ground: layered cliffs `rise` metres high along `edge`, which runs from south to
   * north with the high ground on its east, and level benches between. They lie back to a slope near `gentle`.
   */
  benches?: { steps: readonly { edge: readonly PlanPoint[]; rise: number }[]; gentle: { north: number; within: number; beyond: number; half: number } }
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
  /** Metres the edge of the tint wanders in and out of the outline, so its straight sides do not show. */
  tintWander?: number
  /** Jagged relief added inside, metres of ridged noise: lava flow fields. */
  rough?: { amplitude: number; wavelength: number }
}

/**
 * Round or oval mound added on top of the ground. `flat` is the fraction of the
 * radius that is a level top (0 is a dome), so a knoll has somewhere to land.
 */
export type MapMound = { at: PlanPoint; rx: number; ry: number; yaw?: number; height: number; tint?: string; flat?: number; rocky?: boolean }
/** Hill at an absolute height. For an elongated massif, radius runs north to south and eastRadius sets the half-width. */
export type MapMesa = { at: PlanPoint; radius: number; top: number; terraced?: boolean; eastRadius?: number }
/**
 * What is left of beds that once covered the whole plain: a rubble skirt under stepped,
 * jointed cliffs, banded all the way up (game/hills.ts). `rx` and `ry` reach the skirt's edge.
 */
export type MapHill = {
  name?: string
  at: PlanPoint
  rx: number
  ry: number
  /** Radians, anticlockwise from east on the map. */
  yaw?: number
  /** Metres its top stands above the ground round it. */
  height: number
  /** 0 is a worn, rounded hill in steps, 1 a sheer block. */
  crag: number
  /** Shapes the outline and the joints. */
  seed: number
  /**
   * A delta's front: between these heights above the datum the beds slope down along
   * `toward` (radians, as yaw) at `slope`. They lie flat above and below.
   */
  dip?: { from: number; to: number; toward: number; slope: number }
}
/**
 * Bowl crater with a raised rim. Applied after the canyons, so a pool can sit on a canyon floor.
 * `floorRadius` gives it a flat floor that wide, with the walls steepened to keep the depth.
 */
export type MapCrater = { at: PlanPoint; radius: number; depth: number; rim: number; pedestal?: number; floorRadius?: number }
/** Crescent dune. Horns point downwind (south). */
export type MapDune = { at: PlanPoint; radius: number; height: number }
/**
 * Gentler ground to land on. Its edge is ragged and it keeps `follow` of the slope and lumps
 * that were there, 0 to 1, so it reads as part of the hillside, not a levelled disc.
 * Give `top` the height the ground has there anyway. `stretch` draws it out along a rim or the
 * foot of a wall: `by` times as long, along `yaw` (radians, anticlockwise from east).
 */
export type MapPad = {
  name: string
  at: PlanPoint
  radius: number
  top: number
  follow: number
  stretch?: { by: number; yaw: number }
}

/**
 * From the lake outlet up to the collapse. The first segment runs south
 * from the lip when followed downhill. The floor levels off at the first skylight.
 */
export type MapTube = {
  points: readonly PlanPoint[]
  halfWidth: number
  wall: number
  floor: number
  ceiling: number
  outletDrop: number
  chokeLength: number
  /** Side passages. One whose last point also lies on the main tube comes back to it; the others are dead ends. */
  branches: readonly MapTubeBranch[]
  /** Where the roof fell in and left a hall: `wider` and `higher` by these metres, easing out over `radius`. */
  halls: readonly { at: PlanPoint; radius: number; wider: number; higher: number }[]
  /** Columns the lava left standing between floor and roof. */
  pillars: readonly { at: PlanPoint; radius: number }[]
}

export type MapTubeBranch = {
  name: string
  /** Starts on the main tube. */
  points: readonly PlanPoint[]
  halfWidth: number
  /** Metres from floor to roof. */
  height: number
}

/**
 * A cross-section of a canyon. Scree fills the margins inside `halfWidth`. The walls
 * meet the local ground near `rimHalfWidth`. The nominal rim sets the radio
 * shadow. Stations advance east or north along the indicated axis.
 */
export type MapCanyonStation = { at: PlanPoint; floor: number; halfWidth: number; rimHalfWidth: number; rim: number }
export type MapCanyon = {
  name: string
  axis: 'east' | 'north'
  /** For the river's own courses: metres along the axis past which the walls wear down to soft slopes as they get lower. */
  soft?: number
  /** Dry falls: the floor drops in horseshoes where it is steep. */
  falls?: boolean
  stations: readonly MapCanyonStation[]
}

/**
 * The volcano. A concave cone (`profile` > 1 steepens it toward the top) rising
 * from the local ground to `top` at the south rim, cut by branching gullies (game/volcano.ts),
 * with contour shelves to land on, a summit crater and a vent in its floor.
 * The shelves follow the slope; they are not circular pads.
 */
export type MapVolcano = {
  at: PlanPoint
  /** Foot of the west side, toward the foothills and the ledges. */
  baseRadius: number
  /** Extra reach of the foot round the north and east. */
  spread: number
  top: number
  profile: number
  /** Half the height, metres, between the widest gullies and the ridges beside them. */
  roughness: number
  /** Main gullies round the cone. Finer ones branch off them. */
  gullies: number
  /** Distance from the vent to the south rim. The bowl widens to the north. */
  craterRadius: number
  craterDepth: number
  /** Metres the rim drops on the west side, where the crater opens toward the approach. */
  breach: number
  /** The way in for the ending: a shaft in the crater floor. */
  ventRadius: number
  ventDepth: number
  /**
   * Landing shelves on the climb, in climbing order. `top` is the height at `at`, close to what the
   * slope has there anyway. `radius` is how far a shelf runs either way along the slope.
   */
  ledges: readonly { name: string; at: PlanPoint; radius: number; top: number }[]
  /** Frozen lava flows (game/lava.ts), each from its source down. Metres to the edge at each point. */
  lava: readonly { name: string; points: readonly PlanPoint[]; halfWidths: readonly number[]; thickness: number }[]
}

/**
 * A debris fan: rock and dust shed off a scarp, spread below it in a broad cone.
 * It buries whatever is lower than itself and leaves the rest alone, so the
 * plateau stands above its head and its toe runs out into the plain.
 */
export type MapFan = {
  name: string
  /** Where it spills over the crest, and its height there. */
  head: PlanPoint
  top: number
  /** Middle of the toe, and the height it has come down to there. */
  toe: PlanPoint
  floor: number
  /** Radians either side of the middle before the fan's flanks fall away. */
  spread: number
}

/** A plain of lava that ran round older hills (game/lava.ts). Its edge is `thickness` metres high. */
export type MapLavaSheet = {
  outline: readonly PlanPoint[]
  thickness: number
  windows: readonly { at: PlanPoint; radius: number }[]
  ramp: { at: PlanPoint; radius: number }
  mouth: { at: PlanPoint; radius: number }
  under: { from: number; to: number }
}

/**
 * The river's old bed on the plain. Its gravel set hard and the softer mud round it blew
 * away, so it stands up now as a low, broken ridge. `points` run downstream.
 */
export type MapOldRiver = { points: readonly PlanPoint[]; halfWidth: number; height: number }

/** Where spring water ran and left silica: a pale, stepped skin on the ground. `halfWidths` go with the points. */
export type MapSinterApron = { points: readonly PlanPoint[]; halfWidths: readonly number[] }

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
  hills: readonly MapHill[]
  craters: readonly MapCrater[]
  dunes: readonly MapDune[]
  fans: readonly MapFan[]
  quarry: { at: PlanPoint; radius: number; floorRadius: number; rim: number; floor: number }
  fracture: { outline: readonly PlanPoint[]; spacing: number; depth: number; along: PlanPoint }
  canyons: readonly MapCanyon[]
  volcano: MapVolcano
  /** Level landing spots, applied after the volcano: notches, rim spots. */
  pads: readonly MapPad[]
  /** Skylights into the lava tube, cut down to the tube floor. */
  skylights: readonly { name: string; at: PlanPoint; radius: number }[]
  tubeFloor: number
  tube: MapTube
  lavaSheet: MapLavaSheet
  /** Flows away from the volcano, in the same form as its own. */
  plainFlows: MapVolcano['lava']
  oldRiver: readonly MapOldRiver[]
  sinter: readonly MapSinterApron[]
  /** Benches the lake's waves cut where it stood: height, and how far above and below the slope is reshaped. */
  shorelines: readonly { level: number; band: number; strength: number }[]
  /** Broad undulation off the pad, metres. */
  swell: { wavelength: number; amplitude: number }
}

/** The fracture pavement's outline, south of the butte (region and joints share it). */
const fracturePavement: readonly PlanPoint[] = [
  [-763, 398], [-720, 449], [-655, 430], [-624, 461], [-552, 436], [-509, 421],
  [-490, 366], [-542, 332], [-598, 322], [-679, 287], [-740, 334],
]

export const mapLayout: MapLayout = {
  bounds: { minX: -2050, maxX: 7000, minZ: -3300, maxZ: 620 },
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
    { at: [3900, -1000], level: 70 },
    { at: [5200, -1100], level: 170 },
    { at: [6500, -1200], level: 300 },
    { at: [7800, -1400], level: 340 },
  ],
  regions: [
    {
      name: 'Flats',
      // Reaches north-west to stop 1, a short drive from the hills.
      outline: [[-560, 520], [-150, 530], [337.6, 418], [458.2, 19.3], [225.1, -237.9], [-643.1, -181.7], [-680, 300]],
      level: 0,
      feather: 90,
    },
    {
      name: 'Hills',
      outline: [
        [-458.2, 1112.5], [276.5, 1056.3], [337.6, 498.4], [96.5, 520],
        [-150, 530], [-560, 520], [-680, 300], [-839.2, 279.7], [-819.9, 774.9],
      ],
      level: 4,
      feather: 80,
    },
    {
      name: 'Lake shore',
      outline: [
        [-1519.3, 1276.5], [-1339.2, 1517.7], [-839.2, 1696.1], [-257.2, 1678.5], [-40.2, 1482.3],
        [-180.1, 1217], [-562.7, 1075.6], [-1000, 1019.3], [-1438.9, 1117.4],
      ],
      level: 14,
      feather: 80,
    },
    {
      name: 'Dunes',
      outline: [[-659.2, 1233.1], [-176.8, 1249.2], [-225.1, 1144.7], [-450.2, 1056.3], [-659.2, 1064.3]],
      level: 7,
      feather: 50,
      tint: '#5d4535',
      tintStrength: 0.6,
    },
    {
      name: 'Fracture pavement',
      // South of the butte, on the left-hand way round to the crater's rim: jointed
      // slabs that Percy cannot cross, so the route bends north round the butte.
      outline: fracturePavement,
      level: 5,
      feather: 28,
      tint: '#5c4036',
      tintStrength: 0.78,
    },
    {
      // +95 m at the scarp above the canyon mouth, then up two cliffs to +290 m at the canyon head.
      // Bays and spurs break its edge, as they do wherever a layered plateau wears back.
      // The outline runs past the sand margin on the north, and turns south behind the volcano,
      // so the high ground carries on out of sight.
      name: 'Plateau',
      outline: [
        [-420, 6000], [9500, 6000], [9500, -3000], [7000, -3000], [6700, -900], [6350, 260], [5700, 700],
        [3700, 740], [3300, 690], [2900, 770], [2560, 730], [2200, 800], [1960, 690], [1700, 790], [1500, 740],
        [1290, 850], [1080, 880], [900, 1060], [640, 1130], [450, 1300],
        [150, 1390], [-60, 1540], [-200, 1700], [-250, 1830], [-150, 1980], [-260, 2110], [-440, 2200],
        [-330, 2370], [-60, 2480], [30, 2610], [-170, 2740], [-430, 2830], [-520, 2990], [-300, 3120],
        [-70, 3230], [-140, 3400], [-390, 3560], [-420, 3800],
      ],
      level: 95,
      benches: {
        steps: [
          {
            rise: 88,
            edge: [
              [410, -3000], [410, 900], [405, 1250], [420, 1560], [390, 1800], [310, 2010], [240, 2130], [330, 2230], [520, 2290],
              [600, 2390], [470, 2480], [290, 2520], [170, 2620], [230, 2760], [430, 2830], [660, 2870], [720, 2970],
              [560, 3060], [330, 3110], [210, 3230], [300, 3380], [520, 3470], [430, 3650], [260, 3900], [420, 4300], [300, 6000],
            ],
          },
          {
            rise: 107,
            edge: [
              [1010, -3000], [1010, 900], [1000, 1250], [1010, 1500], [985, 1760], [940, 2010], [1010, 2150], [1180, 2230], [1330, 2350],
              [1250, 2470], [1040, 2520], [950, 2640], [1060, 2770], [1290, 2820], [1500, 2900], [1430, 3030],
              [1190, 3080], [1080, 3200], [1190, 3340], [1420, 3430], [1300, 3640], [1100, 3900], [1250, 4300], [1150, 6000],
            ],
          },
        ],
        // Percy's way up the South Rim: rubble buries the cliffs there.
        gentle: { north: 1380, within: 250, beyond: 560, half: 330 },
      },
      feather: 760,
      scarp: true,
      tint: '#9a7556',
      tintStrength: 0.35,
    },
    {
      // Behind the volcano the plateau climbs on toward the highlands.
      name: 'Highlands',
      outline: [[5300, 6000], [9500, 6000], [9500, -3000], [7300, -3000], [7000, -600], [6500, 900], [6300, 2400], [5600, 3600]],
      level: 330,
      rise: { from: [6000, 0], to: [8000, 0], toLevel: 395 },
      feather: 480,
    },
    {
      // Older ground the last lava flooded (lavaSheet).
      name: 'Lava plain',
      outline: [[2320, 2480], [3300, 2560], [3500, 1700], [3450, 900], [2320, 940], [2260, 1500]],
      level: 299,
      feather: 170,
    },
    {
      name: 'Olivine sand',
      outline: [[2500, 1760], [2720, 1780], [2710, 1850], [2510, 1830]],
      level: 299,
      feather: 30,
      tint: '#3e3129',
      tintStrength: 0.6,
      tintWander: 55,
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
      tintWander: 170,
      rough: { amplitude: 4.5, wavelength: 58 },
    },
    {
      name: 'Volcano apron',
      outline: [[4100, 800], [5200, 350], [6300, 600], [6600, 1700], [6300, 2900], [5200, 3200], [4100, 2700], [3900, 1700]],
      level: 400,
      feather: 300,
      tint: '#4a3428',
      tintStrength: 0.5,
      tintWander: 170,
    },
  ],
  mounds: [
    // Hummocks on the flats.
    { at: [57.9, 159.2], rx: 35.4, ry: 19.3, height: 5 },
    { at: [-262.1, 80.4], rx: 49.8, ry: 25.7, yaw: -0.15, height: 7 },
    // Just east of stop 1. Its south foot is the spherule patch (sites.ts).
    { at: [-150, 310], rx: 40.2, ry: 19.3, height: 4 },
    // Hills: tops 18–35 m, each with a small level top to land on.
    { at: [-457, 978], rx: 70.7, ry: 35.4, height: 17, flat: 0.25 },
    { at: [-342.4, 758.8], rx: 109.3, ry: 54.7, yaw: 0.05, height: 30, flat: 0.2 },
    // South-west hill, west of the butte.
    { at: [-724, 603], rx: 65, ry: 48.2, height: 20, flat: 0.2 },
    { at: [-102.9, 638.3], rx: 80.4, ry: 40.2, height: 14, flat: 0.25 },
    // Low remnants around the lake margin. Gaps leave long views over the silt.
    { at: [173, 89], rx: 64, ry: 28, yaw: 0.58, height: 8, rocky: true },
    { at: [209, 56], rx: 43, ry: 21, yaw: 0.3, height: 4 },
    { at: [78, 211], rx: 56, ry: 29, yaw: -0.68, height: 7, rocky: true },
    { at: [-188, 106], rx: 40, ry: 20, yaw: 0.45, height: 5, rocky: true },
    { at: [-293, 94], rx: 42, ry: 29, yaw: 1.1, height: 9, rocky: true },
    { at: [-193, -76], rx: 79, ry: 34, yaw: -0.35, height: 8, rocky: true },
    { at: [-132, -98], rx: 36, ry: 18, yaw: 0.2, height: 4 },
    { at: [55, -184], rx: 89, ry: 28, yaw: -0.38, height: 7 },
    // Broken chains of caprock flanking the approach and north pass.
    { at: [-405, 263], rx: 89, ry: 46, yaw: -0.54, height: 17, rocky: true },
    { at: [-487, 294], rx: 60, ry: 30, yaw: -1.1, height: 11, rocky: true },
    { at: [-622, 241], rx: 94, ry: 45, yaw: 0.4, height: 24, rocky: true },
    { at: [-708, 227], rx: 75, ry: 36, yaw: -0.2, height: 12 },
    { at: [-791, 433], rx: 58, ry: 25, yaw: -0.8, height: 16, rocky: true },
    { at: [-227, 565], rx: 71, ry: 32, yaw: 0.53, height: 16, rocky: true },
    { at: [-188, 535], rx: 43, ry: 23, yaw: 0.36, height: 8, rocky: true },
    { at: [-301, 603], rx: 38, ry: 24, yaw: -0.8, height: 6 },
    { at: [-236, 777], rx: 76, ry: 47, yaw: -0.54, height: 25, rocky: true },
    { at: [-273, 837], rx: 83, ry: 38, yaw: 0.25, height: 16, rocky: true },
    { at: [-387, 857], rx: 59, ry: 29, yaw: -0.74, height: 12 },
    { at: [-559, 1039], rx: 88, ry: 49, yaw: 0.22, height: 31, rocky: true },
    { at: [-638, 1050], rx: 67, ry: 33, yaw: -0.21, height: 19, rocky: true },
    { at: [-748, 999], rx: 64, ry: 47, yaw: 1.04, height: 22, rocky: true },
    { at: [-816, 768], rx: 43, ry: 24, yaw: 0.83, height: 13, rocky: true },
    // The crater's lobate ejecta to the southeast.
    { at: [-960, 140], rx: 240, ry: 105, yaw: -0.2, height: 4 },
    { at: [-1200, 40], rx: 160, ry: 90, height: 3 },
    // The hot springs: mounds of silica in a line, along a crack that points at the volcano.
    { at: [2230, 1800], rx: 52, ry: 40, height: 4.4, flat: 0.2, tint: '#cdb898' },
    { at: [2292, 1794], rx: 30, ry: 25, height: 2.7, tint: '#cdb898' },
    { at: [2171, 1809], rx: 25, ry: 21, height: 2.1, tint: '#c4ab8d' },
    { at: [2344, 1786], rx: 21, ry: 17, height: 1.7, tint: '#c4ab8d' },
    { at: [2120, 1820], rx: 15, ry: 12, height: 1.1, tint: '#c4ab8d' },
    // Rootless cones: the last lava ran over the wet valley floor, and steam blew these up through it.
    { at: [2846, 1931], rx: 21, ry: 19, height: 5.6 },
    { at: [2884, 1957], rx: 26, ry: 24, height: 7 },
    { at: [2871, 1899], rx: 15, ry: 14, height: 4 },
    { at: [2921, 1921], rx: 18, ry: 17, height: 4.8 },
    { at: [2935, 1972], rx: 14, ry: 13, height: 3.6 },
    { at: [2829, 1974], rx: 13, ry: 12, height: 3.2 },
    { at: [2966, 1941], rx: 22, ry: 20, height: 5.8 },
    { at: [2899, 2003], rx: 17, ry: 16, height: 4.4 },
    { at: [3004, 1968], rx: 13, ry: 12, height: 3.2 },
    { at: [2951, 2014], rx: 11, ry: 10, height: 2.8 },
    { at: [3012, 1917], rx: 15, ry: 14, height: 3.9 },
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
    // The butte, between the hills and the crater's rim: Percy cannot see past it to choose a way round.
    { at: [-605, 644], radius: 276, eastRadius: 109, top: 112 },
    // The rock tower, on the north bank of the canyon, its cap below the rim.
    { at: [480, 1910], radius: 65, top: 158, terraced: true },
  ],
  // What is left of the plateau's lower beds, thickest near the edge it wore back from. The tops
  // stand at three levels, +58, +82 and +113 m, where hard beds held up the rest.
  hills: [
    // Round the flats and the pad: worn remnants, near enough to make a skyline.
    { at: [345, 610], rx: 175, ry: 105, yaw: 0.5, height: 70, crag: 0.6, seed: 11 },
    { at: [610, 215], rx: 215, ry: 130, yaw: -0.35, height: 99, crag: 0.75, seed: 12 },
    { at: [905, 640], rx: 165, ry: 95, yaw: 0.25, height: 42, crag: 0.4, seed: 13 },
    { at: [-395, -350], rx: 190, ry: 110, yaw: -0.3, height: 54, crag: 0.65, seed: 14 },
    { at: [-760, 2400], rx: 150, ry: 90, yaw: 0.6, height: 52, crag: 0.45, seed: 15 },
    { at: [1430, 400], rx: 120, ry: 70, yaw: -0.15, height: 34, crag: 0.3, seed: 16 },
    { at: [300, 300], rx: 78, ry: 46, yaw: 0.9, height: 22, crag: 0.5, seed: 17 },
    { at: [745, 545], rx: 120, ry: 78, yaw: 0.1, height: 42, crag: 0.55, seed: 18 },
    // The hills, and the drive on to the dunes.
    { at: [95, 830], rx: 150, ry: 88, yaw: -0.45, height: 54, crag: 0.7, seed: 21 },
    { at: [-55, 960], rx: 84, ry: 52, yaw: 0.4, height: 27, crag: 0.45, seed: 22 },
    { at: [-395, 1330], rx: 74, ry: 44, yaw: 0.2, height: 20, crag: 0.5, seed: 23 },
    // North and west of the crater.
    { at: [-1450, 1245], rx: 112, ry: 68, yaw: -0.2, height: 40, crag: 0.6, seed: 31 },
    { at: [-1720, 1220], rx: 190, ry: 115, yaw: 0.55, height: 94, crag: 0.7, seed: 32 },
    { at: [-1950, 1075], rx: 150, ry: 100, yaw: 1.2, height: 64, crag: 0.5, seed: 33 },
    // The shore. Its clay foot and pale cap are the lake's story (mission "The lake's edge").
    { name: 'Shore hill', at: [-1150, 1455], rx: 142, ry: 92, yaw: 0.2, height: 46, crag: 0.55, seed: 41 },
    { at: [-1390, 1640], rx: 210, ry: 125, yaw: -0.4, height: 89, crag: 0.8, seed: 42 },
    { at: [-1000, 1790], rx: 165, ry: 100, yaw: 0.3, height: 60, crag: 0.6, seed: 43, dip: { from: 26, to: 56, toward: 2.95, slope: 0.36 } },
    { at: [-1200, 2060], rx: 240, ry: 150, yaw: 0.15, height: 83, crag: 0.75, seed: 44 },
    { at: [-660, 2080], rx: 200, ry: 120, yaw: -0.5, height: 52, crag: 0.65, seed: 45, dip: { from: 28, to: 57, toward: 2.35, slope: 0.4 } },
    // The delta's front, cut off from the rest by the wind. River mud slid down its face into deep water.
    {
      name: 'Delta hill', at: [-745, 1745], rx: 128, ry: 78, yaw: -0.3, height: 58, crag: 0.8, seed: 46,
      dip: { from: 26, to: 56, toward: 3.4, slope: 0.42 },
    },
    // More of the same front, fanning out from the canyon's mouth, all planed off at one level.
    { at: [-458, 1812], rx: 78, ry: 46, yaw: 0.7, height: 54, crag: 0.75, seed: 47, dip: { from: 27, to: 56, toward: 2.4, slope: 0.4 } },
    { at: [-905, 1985], rx: 96, ry: 58, yaw: -0.5, height: 54, crag: 0.6, seed: 48, dip: { from: 27, to: 56, toward: 2.7, slope: 0.34 } },
    { at: [-400, 1985], rx: 66, ry: 42, yaw: 0.2, height: 44, crag: 0.7, seed: 49, dip: { from: 28, to: 57, toward: 2.1, slope: 0.42 } },
    // Out on the plain below the scarp.
    { at: [610, 800], rx: 140, ry: 82, yaw: -0.2, height: 43, crag: 0.5, seed: 51 },
    { at: [1130, 330], rx: 230, ry: 140, yaw: 0.3, height: 96, crag: 0.7, seed: 52 },
    { at: [1560, 60], rx: 170, ry: 100, yaw: -0.5, height: 59, crag: 0.55, seed: 53 },
    // On the plateau: the last of the beds that once lay over it.
    { at: [780, 2290], rx: 190, ry: 115, yaw: 0.25, height: 57, crag: 0.7, seed: 61 },
    { at: [1210, 2260], rx: 150, ry: 92, yaw: -0.4, height: 53, crag: 0.6, seed: 62 },
    { at: [1130, 1230], rx: 135, ry: 82, yaw: 0.5, height: 38, crag: 0.6, seed: 63 },
    { at: [1880, 2160], rx: 165, ry: 98, yaw: 0.1, height: 55, crag: 0.7, seed: 64 },
    { at: [1905, 1420], rx: 170, ry: 104, yaw: -0.25, height: 57, crag: 0.7, seed: 65 },
    { at: [2330, 1330], rx: 105, ry: 64, yaw: 0.7, height: 40, crag: 0.5, seed: 66 },
    { at: [2480, 2130], rx: 180, ry: 110, yaw: -0.3, height: 47, crag: 0.75, seed: 67 },
    { at: [2905, 1790], rx: 150, ry: 92, yaw: 0.35, height: 35, crag: 0.6, seed: 68 },
    { at: [2330, 1050], rx: 140, ry: 86, yaw: 0.2, height: 40, crag: 0.55, seed: 69 },
  ],
  craters: [
    // A chain on the flats, thrown out by the big impact.
    { at: [-800, 240], radius: 25.7, depth: 6, rim: 1.5 },
    { at: [-660.1, 161.2], radius: 16.1, depth: 4, rim: 1 },
    { at: [-500.9, 80.9], radius: 22.5, depth: 5, rim: 1.2 },
    { at: [-361, -18.8], radius: 14.5, depth: 3, rim: 1.1 },
    { at: [-221.2, -99.2], radius: 19.3, depth: 4, rim: 1 },
    // Pedestal crater, well east of the drive from stop 1 to the hills, standing about 3 m above the plain.
    { at: [-95, 510], radius: 22.5, depth: 4, rim: 1, pedestal: 3 },
    // A small impact on the crater’s eastern floor, clear of the central uplift.
    { at: [-1185, 550], radius: 20, depth: 5, rim: 1.2, floorRadius: 3 },
    // The plunge pool under the dry fall at the canyon head.
    { at: [1515, 1932], radius: 35, depth: 8, rim: 0 },
    // Side-cone summit craters in the foothills.
    { at: [3450, 1420], radius: 25, depth: 12, rim: 2 },
    { at: [3620, 2000], radius: 32, depth: 15, rim: 2 },
    { at: [3950, 1980], radius: 22, depth: 10, rim: 2 },
    // The throats of the bigger rootless cones, and of the springs.
    { at: [2846, 1931], radius: 7, depth: 2.6, rim: 0.3 },
    { at: [2884, 1957], radius: 9, depth: 3.4, rim: 0.4 },
    { at: [2921, 1921], radius: 6, depth: 2.2, rim: 0.3 },
    { at: [2966, 1941], radius: 7.5, depth: 2.8, rim: 0.3 },
    { at: [2899, 2003], radius: 5.5, depth: 1.9, rim: 0.2 },
    { at: [3012, 1917], radius: 5, depth: 1.7, rim: 0.2 },
    { at: [2292, 1794], radius: 5.5, depth: 1.4, rim: 0.2 },
    { at: [2171, 1809], radius: 4.5, depth: 1.1, rim: 0.15 },
    // The volcano's summit crater and vent are in `volcano`.
  ],
  dunes: [
    // Barchan dunes.
    { at: [-562.7, 1184.9], radius: 32.2, height: 7 },
    { at: [-422.8, 1209], radius: 35.4, height: 8 },
    { at: [-262.1, 1192.9], radius: 28.9, height: 6 },
    { at: [-602.9, 1080.4], radius: 32.2, height: 6 },
    { at: [-342.4, 1125.4], radius: 38.6, height: 8 },
    { at: [-463, 1048.2], radius: 25.7, height: 5 },
  ],
  fans: [
    // The scarp failed here and slid out over the shore. Its worn-down slope is the only
    // ground between the lake and the plateau gentle enough for Percy.
    { name: 'Ramp', head: [140, 1478], top: 103, toe: [70, 985], floor: 10, spread: 0.6 },
  ],
  quarry: { at: [-1320, 560], radius: 480, floorRadius: 210, rim: 34, floor: -34 },
  fracture: {
    // Joint spacing and exposed relief on the bedrock south of the butte.
    outline: fracturePavement,
    spacing: 12,
    depth: 3.2,
    along: [-85, -255],
  },
  canyons: [
    {
      // Mouth to head, about 2 km of floor: the canyon entrance, the rock tower, the wide bend, the Narrows,
      // the dry fall, the head. Rims follow the plateau's rise.
      name: 'Canyon',
      axis: 'east',
      soft: 1760,
      falls: true,
      stations: [
        { at: [-360, 1560], floor: 14, halfWidth: 110, rimHalfWidth: 235, rim: 27 },
        { at: [-160, 1600], floor: 16, halfWidth: 65, rimHalfWidth: 160, rim: 95 },
        { at: [100, 1660], floor: 20, halfWidth: 60, rimHalfWidth: 160, rim: 97 },
        { at: [300, 1770], floor: 26, halfWidth: 70, rimHalfWidth: 190, rim: 120 },
        // The channel passes south of the rock tower.
        { at: [480, 1840], floor: 32, halfWidth: 110, rimHalfWidth: 250, rim: 172 },
        // The wide bend.
        { at: [700, 1800], floor: 38, halfWidth: 150, rimHalfWidth: 320, rim: 184 },
        { at: [880, 1730], floor: 42, halfWidth: 154, rimHalfWidth: 296, rim: 200 },
        // The Narrows.
        { at: [1030, 1830], floor: 48, halfWidth: 14, rimHalfWidth: 103, rim: 252 },
        { at: [1200, 1930], floor: 53, halfWidth: 12, rimHalfWidth: 94, rim: 288 },
        { at: [1380, 1890], floor: 57, halfWidth: 12, rimHalfWidth: 102, rim: 290 },
        { at: [1460, 1900], floor: 60, halfWidth: 12, rimHalfWidth: 108, rim: 290 },
        // The 25 m dry fall and the plunge basin.
        { at: [1475, 1903], floor: 85, halfWidth: 18, rimHalfWidth: 112, rim: 290 },
        { at: [1560, 1960], floor: 85, halfWidth: 75, rimHalfWidth: 150, rim: 290 },
        // The falls at the fork. The river wore them back this far, so the valley above hangs over the pool.
        { at: [1640, 1990], floor: 89, halfWidth: 48, rimHalfWidth: 144, rim: 290 },
        { at: [1680, 1978], floor: 118, halfWidth: 28, rimHalfWidth: 124, rim: 290 },
        { at: [1705, 1960], floor: 152, halfWidth: 22, rimHalfWidth: 114, rim: 290 },
        // The east valley: still a canyon here, with rock walls. Its floor climbs steadily and its sides
        // wear down, past the springs, to a shallow river bed. The last lava buried the rest of it.
        { at: [1750, 1932], floor: 164, halfWidth: 22, rimHalfWidth: 110, rim: 290 },
        { at: [1810, 1915], floor: 175, halfWidth: 24, rimHalfWidth: 112, rim: 291 },
        { at: [1880, 1908], floor: 186, halfWidth: 26, rimHalfWidth: 112, rim: 292 },
        { at: [1970, 1920], floor: 201, halfWidth: 29, rimHalfWidth: 114, rim: 294 },
        { at: [2060, 1956], floor: 206, halfWidth: 32, rimHalfWidth: 114, rim: 296 },
        { at: [2170, 1978], floor: 226, halfWidth: 28, rimHalfWidth: 104, rim: 297 },
        { at: [2280, 1950], floor: 248, halfWidth: 27, rimHalfWidth: 96, rim: 299 },
        { at: [2390, 1928], floor: 264, halfWidth: 24, rimHalfWidth: 82, rim: 299 },
        { at: [2500, 1966], floor: 278, halfWidth: 21, rimHalfWidth: 70, rim: 300 },
        { at: [2610, 1990], floor: 288, halfWidth: 17, rimHalfWidth: 56, rim: 300 },
        { at: [2710, 1962], floor: 294, halfWidth: 11, rimHalfWidth: 40, rim: 300 },
      ],
    },
    {
      // Side canyon from the South Rim into the wide bend. The rover drives round its head.
      name: 'Side canyon',
      axis: 'north',
      stations: [
        { at: [822, 1412], floor: 177, halfWidth: 4, rimHalfWidth: 18, rim: 184 },
        { at: [815, 1450], floor: 128, halfWidth: 10, rimHalfWidth: 40, rim: 184 },
        { at: [800, 1600], floor: 62, halfWidth: 18, rimHalfWidth: 60, rim: 184 },
        { at: [776, 1740], floor: 40, halfWidth: 9, rimHalfWidth: 49, rim: 184 },
      ],
    },
    {
      // Tributaries bite through the north benches, leaving promontories between them.
      name: 'North fork',
      axis: 'north',
      stations: [
        { at: [652, 1815], floor: 37, halfWidth: 8, rimHalfWidth: 52, rim: 184 },
        { at: [625, 1950], floor: 55, halfWidth: 17, rimHalfWidth: 98, rim: 184 },
        { at: [606, 2045], floor: 72, halfWidth: 13, rimHalfWidth: 105, rim: 184 },
        { at: [550, 2150], floor: 117, halfWidth: 6, rimHalfWidth: 71, rim: 184 },
        { at: [596, 2232], floor: 163, halfWidth: 3, rimHalfWidth: 29, rim: 176 },
      ],
    },
    {
      name: 'Hanging valley',
      axis: 'north',
      stations: [
        { at: [902, 1820], floor: 58, halfWidth: 7, rimHalfWidth: 48, rim: 188 },
        { at: [925, 1915], floor: 90, halfWidth: 11, rimHalfWidth: 88, rim: 185 },
        { at: [948, 2010], floor: 134, halfWidth: 9, rimHalfWidth: 72, rim: 186 },
        { at: [932, 2110], floor: 177, halfWidth: 3, rimHalfWidth: 34, rim: 186 },
      ],
    },
    {
      name: 'South cleft',
      axis: 'north',
      stations: [
        { at: [1065, 1490], floor: 250, halfWidth: 3, rimHalfWidth: 24, rim: 259 },
        { at: [1030, 1550], floor: 196, halfWidth: 8, rimHalfWidth: 59, rim: 250 },
        { at: [1020, 1620], floor: 137, halfWidth: 12, rimHalfWidth: 76, rim: 247 },
        { at: [956, 1690], floor: 57, halfWidth: 10, rimHalfWidth: 65, rim: 223 },
        { at: [927, 1750], floor: 44, halfWidth: 6, rimHalfWidth: 38, rim: 208 },
      ],
    },
    {
      // The river's other branch. About half as deep as the canyon where they meet, it winds north for
      // a kilometre and slowly climbs until it is only a river bed on the plain.
      name: 'North arm',
      axis: 'north',
      soft: 2300,
      falls: true,
      stations: [
        { at: [1610, 2030], floor: 88, halfWidth: 20, rimHalfWidth: 84, rim: 290 },
        { at: [1613, 2085], floor: 120, halfWidth: 20, rimHalfWidth: 102, rim: 290 },
        { at: [1626, 2125], floor: 166, halfWidth: 18, rimHalfWidth: 100, rim: 290 },
        { at: [1660, 2190], floor: 178, halfWidth: 20, rimHalfWidth: 102, rim: 290 },
        { at: [1708, 2280], floor: 187, halfWidth: 25, rimHalfWidth: 110, rim: 290 },
        { at: [1722, 2380], floor: 197, halfWidth: 28, rimHalfWidth: 114, rim: 290 },
        { at: [1690, 2480], floor: 208, halfWidth: 26, rimHalfWidth: 108, rim: 290 },
        { at: [1712, 2590], floor: 221, halfWidth: 28, rimHalfWidth: 106, rim: 290 },
        { at: [1790, 2690], floor: 235, halfWidth: 27, rimHalfWidth: 98, rim: 291 },
        { at: [1850, 2790], floor: 249, halfWidth: 25, rimHalfWidth: 88, rim: 291 },
        { at: [1838, 2890], floor: 262, halfWidth: 23, rimHalfWidth: 76, rim: 291 },
        { at: [1872, 2990], floor: 274, halfWidth: 20, rimHalfWidth: 64, rim: 291 },
        { at: [1945, 3090], floor: 282, halfWidth: 17, rimHalfWidth: 52, rim: 291 },
        { at: [1990, 3190], floor: 287, halfWidth: 12, rimHalfWidth: 38, rim: 291 },
      ],
    },
  ],
  // About 3 km across and 600 m above its apron; summit rim +1000 m. Ledges sit where the
  // cone reaches their height, on the west and south flanks, about every 150 m of climb.
  volcano: {
    at: [5000, 1700],
    baseRadius: 1330,
    spread: 430,
    top: 1000,
    profile: 1.36,
    roughness: 15,
    gullies: 17,
    craterRadius: 160,
    craterDepth: 105,
    breach: 98,
    ventRadius: 15,
    ventDepth: 35,
    ledges: [
      { name: 'First ledge', at: [3906, 1507], radius: 22, top: 434 },
      { name: 'Second ledge', at: [4300, 1209], radius: 21, top: 564 },
      { name: 'Third ledge', at: [4692, 1166], radius: 20, top: 704 },
      { name: 'Fourth ledge', at: [4931, 1308], radius: 18, top: 837 },
      // A level spot on the crater's south rim, where the climb ends.
      { name: 'Summit rim', at: [5000, 1545], radius: 12, top: 1000 },
    ],
    lava: [
      {
        // Down the north-west gully, round two bends and out across the plain.
        name: 'Main flow',
        points: [[4560, 2200], [4450, 2320], [4410, 2430], [4300, 2470], [4220, 2550], [4100, 2560], [3960, 2610], [3800, 2650]],
        halfWidths: [22, 32, 38, 48, 66, 84, 92, 66],
        thickness: 11,
      },
      {
        // Where the ground levels out it broke through its own margins and spread in lobes.
        name: 'Main flow, north lobe',
        points: [[4215, 2550], [4110, 2650], [4000, 2760], [3905, 2850]],
        halfWidths: [34, 56, 72, 58],
        thickness: 9,
      },
      {
        name: 'Main flow, south lobe',
        points: [[4260, 2500], [4140, 2475], [4030, 2440], [3900, 2455], [3790, 2430]],
        halfWidths: [30, 48, 58, 62, 40],
        thickness: 9,
      },
      {
        name: 'North flow',
        points: [[4700, 2330], [4640, 2480], [4555, 2580], [4530, 2710], [4420, 2790], [4350, 2930], [4210, 3010], [4090, 3090]],
        halfWidths: [18, 27, 34, 40, 54, 74, 84, 62],
        thickness: 11,
      },
      {
        name: 'North flow, west lobe',
        points: [[4410, 2800], [4300, 2830], [4190, 2890], [4080, 2920]],
        halfWidths: [30, 46, 56, 42],
        thickness: 8,
      },
      {
        // Two short tongues on the west face, clear of the camp and the first ledge.
        name: 'West tongue',
        points: [[4440, 1790], [4330, 1760], [4230, 1795], [4110, 1765], [3990, 1805], [3890, 1795], [3840, 1800]],
        halfWidths: [12, 16, 20, 25, 34, 44, 38],
        thickness: 8,
      },
      {
        name: 'South tongue',
        points: [[4480, 1560], [4380, 1600], [4280, 1585], [4180, 1620], [4110, 1615]],
        halfWidths: [11, 15, 19, 27, 30],
        thickness: 7,
      },
    ],
  },
  pads: [
    // Somewhere to set down on top of the butte.
    { name: 'Butte summit', at: [-598, 688], radius: 11, top: 116.5, follow: 0.05 },
    // The alcove: a notch in the Narrows' north wall at the entrance, 3 m above the floor.
    { name: 'Alcove', at: [1044.9, 1863.1], radius: 8, top: 51.9, follow: 0.03, stretch: { by: 2.3, yaw: 0.6 } },
    // The broadest stretch of the side cone's rim, on its north-east side.
    { name: 'Side cone rim', at: [3461, 1439], radius: 10, top: 386.6, follow: 0.15, stretch: { by: 1.5, yaw: 2.57 } },
    // A natural bench in the rubble below Percy's lip: in stock radio range, over the crater floor.
    { name: 'Crater bench', at: [-988, 750], radius: 10, top: -4.2, follow: 0.45, stretch: { by: 1.3, yaw: 2.1 } },
  ],
  skylights: [
    { name: 'First skylight', at: [2705, 1020], radius: 8 },
    { name: 'Second skylight', at: [3000, 1155], radius: 7 },
  ],
  tubeFloor: 285,
  tube: {
    points: [
      [2540, 625], [2540, 746], [2541, 772], [2548, 808], [2568, 844], [2606, 879],
      [2640, 900], [2668, 928], [2684, 967], [2705, 1020], [2742, 1055],
      [2785, 1074], [2835, 1080], [2875, 1090], [2920, 1118], [2960, 1142],
      [3000, 1155], [3040, 1161], [3075, 1175], [3110, 1200], [3155, 1232],
    ],
    halfWidth: 9,
    wall: 2,
    floor: 285,
    ceiling: 297,
    outletDrop: 52,
    chokeLength: 40,
    branches: [
      // Tall and narrow: an older channel round the west of the bend.
      { name: 'The slot', points: [[2606, 879], [2590, 899], [2592, 930], [2616, 960], [2650, 982], [2684, 967]], halfWidth: 3.6, height: 9 },
      // Low and wide, south of the ice.
      { name: 'The low road', points: [[2785, 1074], [2803, 1046], [2840, 1031], [2885, 1040], [2922, 1078], [2935, 1127]], halfWidth: 5.6, height: 5.2 },
      { name: 'The cold hall', points: [[2742, 1055], [2733, 1085], [2744, 1114], [2776, 1136]], halfWidth: 3.8, height: 5.6 },
      { name: 'The squeeze', points: [[3040, 1161], [3049, 1130], [3078, 1111], [3118, 1106]], halfWidth: 2.8, height: 5.2 },
      { name: 'The blind arm', points: [[2568, 844], [2545, 859], [2516, 862], [2492, 850]], halfWidth: 4, height: 6 },
    ],
    halls: [
      { at: [2640, 900], radius: 27, wider: 5, higher: 5 },
      { at: [2873, 1090], radius: 25, wider: 5, higher: 3.5 },
      { at: [2776, 1136], radius: 22, wider: 9, higher: 6.5 },
      { at: [3118, 1106], radius: 16, wider: 5, higher: 3 },
      { at: [2492, 850], radius: 15, wider: 3.5, higher: 2.5 },
    ],
    pillars: [
      { at: [2647, 912], radius: 1.7 },
      { at: [2876, 1099], radius: 1.5 },
      { at: [2783, 1131], radius: 1.3 },
      { at: [2862, 1035], radius: 1.1 },
    ],
  },
  lavaSheet: {
    outline: [
      [2560, 700], [2430, 790], [2330, 870], [2235, 960], [2300, 1090], [2240, 1240], [2310, 1390], [2275, 1520],
      [2320, 1650], [2450, 1730], [2620, 1800], [2760, 1880], [2775, 1975], [2690, 2060], [2590, 2150],
      [2560, 2290], [2690, 2420], [2900, 2530], [3300, 2640], [3650, 2500], [3650, 800], [3300, 720],
      [3060, 800], [2880, 740], [2700, 770],
    ],
    thickness: 7,
    windows: [{ at: [2800, 1300], radius: 92 }],
    ramp: { at: [2345, 1640], radius: 150 },
    mouth: { at: [2540, 712], radius: 58 },
    under: { from: 3120, to: 3480 },
  },
  plainFlows: [
    {
      // What came out of the tube ran on down the slope and stopped on the plain.
      name: 'Tube flow',
      points: [[2541, 722], [2538, 640], [2536, 560], [2558, 470], [2528, 385], [2560, 300], [2530, 215], [2495, 130], [2440, 60]],
      halfWidths: [12, 14, 17, 22, 29, 41, 58, 66, 44],
      thickness: 8,
    },
    {
      name: 'Tube flow, east lobe',
      points: [[2556, 330], [2620, 250], [2690, 175], [2745, 95]],
      halfWidths: [22, 38, 50, 36],
      thickness: 7,
    },
  ],
  oldRiver: [
    {
      // Out of the canyon and under the dunes.
      points: [[-352, 1548], [-398, 1470], [-352, 1392], [-296, 1318], [-318, 1232], [-296, 1090], [-352, 1010], [-452, 930]],
      halfWidth: 13,
      height: 2.6,
    },
    // Between the hills and the butte only a stony strip is left, past the pebble patch.
    { points: [[-420, 962], [-468, 912], [-502, 868], [-478, 792], [-428, 728], [-446, 652], [-398, 566], [-350, 530]], halfWidth: 14, height: 0.4 },
    // Out on the flats.
    { points: [[-366, 540], [-322, 508], [-292, 436], [-206, 424], [-62, 424], [42, 474]], halfWidth: 13, height: 2.6 },
    { points: [[-330, 512], [-388, 446], [-370, 384], [-424, 322], [-520, 306]], halfWidth: 7, height: 1.5 },
    // Older courses to the west, over the delta's foot.
    { points: [[-352, 1548], [-470, 1590], [-566, 1560], [-660, 1592], [-790, 1568], [-880, 1604], [-1010, 1588]], halfWidth: 8, height: 1.8 },
    { points: [[-566, 1560], [-640, 1500], [-742, 1486], [-830, 1430], [-905, 1390]], halfWidth: 6, height: 1.3 },
  ],
  sinter: [
    { points: [[2232, 1806], [2222, 1838], [2240, 1866], [2226, 1892]], halfWidths: [44, 40, 34, 20] },
    { points: [[2292, 1798], [2308, 1828], [2292, 1858]], halfWidths: [30, 28, 16] },
    { points: [[2171, 1812], [2158, 1838], [2176, 1868], [2160, 1896]], halfWidths: [26, 27, 22, 12] },
    { points: [[2344, 1788], [2356, 1812]], halfWidths: [21, 13] },
    { points: [[2120, 1821], [2112, 1840]], halfWidths: [16, 11] },
  ],
  shorelines: [
    { level: 58, band: 8, strength: 0.75 },
    // A shorter stand, on the way down.
    { level: 44, band: 5, strength: 0.4 },
  ],
  swell: { wavelength: 560, amplitude: 5.5 },
}

/**
 * What Percy's drive has to pass, in order: the stops, and a few points between
 * them that say which way round to go. scripts/plan-route.ts finds the ground
 * between them.
 */
export const routeWaypoints: readonly PlanPoint[] = [
  [0, 0],
  // West of the first hill (mission "Land on the hill"), clear of its side slope.
  [-30, 42],
  [-50, 82],
  // Stop 1, already on the way to the hills.
  [-215, 290],
  [-397, 614],
  // East of the butte, then north round it.
  [-490, 850],
  [-605, 950],
  // On to the crater's lip, along it, and out through a gap in the raised rim to the shore.
  [-888, 803],
  [-904, 852],
  [-893, 890],
  [-943.7, 1217],
  [-810, 1265],
  [-522.5, 1458.2],
  [-250, 1505],
  // Out along the canyon's lip.
  [-203, 1432],
  // Up the debris fan, along the South Rim and round the side canyon to the overlook above the canyon head.
  [1540, 1770],
  [1750, 1720],
  // The hot springs, then across the plateau north of the tube.
  [2200, 1750],
  // Lava tube camp, overlooking the approaches to the two skylights.
  [2664, 1448],
  // Through the foothills to the relay ridge.
  [3657, 1733],
]

/**
 * What the north wind builds and carves (buildField in src/game/map.ts), placed at random on open
 * ground clear of landings, deposits and Percy's drive. Ranges are [least, most], in metres.
 */
export const windTuning = {
  /** Metres kept between any of these and the route. */
  offRoute: 14,
  /** East of here the ground is lava. */
  lavaFrom: 2900,
  /** Trains of megaripples: chance of each of two tries in a 250 m cell, half-lengths along and across the crests. */
  ripples: { chance: 0.62, long: [24, 58], deep: [22, 66], turn: 0.3, wave: [8, 13], height: [0.7, 1.4] },
  /** Yardangs: long bedded ridges left standing side by side, pointing into the wind. */
  yardangs: { chance: 0.3, count: [4, 8], half: [8, 15], stretch: [3, 5.2], apart: 34 },
} as const

/** Percy's drive from the pad to Foothills camp, found over the natural ground by scripts/plan-route.ts. */
export const roverRoutePlan = route as unknown as readonly PlanPoint[]

/** Where the rover pauses, in drive order from docs/map.md. */
export const routeStops: readonly { name: string; at: PlanPoint }[] = [
  { name: '1 · Flats', at: [-215, 290] },
  { name: '2 · Hills', at: [-397, 614] },
  { name: '3 · Crater rim', at: [-888, 803] },
  { name: '4 · Lake shore', at: [-943.7, 1217] },
  { name: '5 · Delta', at: [-522.5, 1458.2] },
  { name: '6 · Canyon mouth', at: [-250, 1505] },
  { name: '7 · Canyon head', at: [1540, 1770] },
  { name: '8 · Hot springs', at: [2200, 1750] },
  { name: '9 · Lava tube', at: [2664, 1448] },
  { name: '10 · Foothills camp', at: [3657, 1733] },
]

/** Flight from the crater's rim down to the floor. Full terrain follows it; it is not painted in the world. */
export const quarryFlight: readonly PlanPoint[] = [
  [-888, 803],
  [-1180, 640],
]

/** Dashed climb up the volcano by its ledges. */
export const cinderMonsFlight: readonly PlanPoint[] = [
  [3657, 1733],
  [3906, 1507],
  [4300, 1209],
  [4692, 1166],
  [4931, 1308],
  [5000, 1520],
]

/** Off-route flights that keep full terrain: into the crater, and up the volcano. */
export const offRouteFlights: readonly (readonly PlanPoint[])[] = [quarryFlight, cinderMonsFlight]

export const mapLabels: readonly { name: string; at: PlanPoint; minor?: boolean }[] = [
  { name: 'Flats', at: [150, 250] },
  { name: 'Hills', at: [-338, 887] },
  { name: 'Fracture pavement', at: [-623, 365], minor: true },
  { name: 'Butte', at: [-605, 644], minor: true },
  { name: 'Crater', at: [-1320, 560] },
  { name: 'Dunes', at: [-402, 1170] },
  { name: 'Lake shore', at: [-1158, 1402] },
  { name: 'Shore hill', at: [-1150, 1455], minor: true },
  { name: 'Delta hill', at: [-745, 1745], minor: true },
  { name: 'Ramp', at: [230, 1340], minor: true },
  { name: 'Canyon', at: [300, 1770] },
  { name: 'Rock tower', at: [480, 1910], minor: true },
  { name: 'Wide bend', at: [790, 1850], minor: true },
  { name: 'Sand bar', at: [835, 1743], minor: true },
  { name: 'Narrows', at: [1200, 1930], minor: true },
  { name: 'Plunge pool', at: [1551, 1953], minor: true },
  { name: 'North arm', at: [1715, 2430], minor: true },
  { name: 'East valley', at: [2080, 1958], minor: true },
  { name: 'Hot springs', at: [2230, 1800], minor: true },
  { name: 'Plateau', at: [2700, 2100] },
  { name: 'First skylight', at: [2705, 1020], minor: true },
  { name: 'Second skylight', at: [3000, 1155], minor: true },
  { name: 'Ice patch', at: [3075, 1175], minor: true },
  { name: 'Tube mouth', at: [2540, 746], minor: true },
  { name: 'Cave-in', at: [3155, 1232], minor: true },
  { name: 'Foothills', at: [3500, 2250] },
  { name: 'Volcano', at: [5000, 1700] },
  { name: 'Pedestal crater', at: [-95, 510], minor: true },
]

/** Plan point [east, north] to world metres (north is -z). */
export function plan(point: PlanPoint): { x: number; z: number } {
  return { x: point[0], z: point[1] === 0 ? 0 : -point[1] }
}
