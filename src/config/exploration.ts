/**
 * The pop-up map (M), the explored mask, waypoints and tagging deposits
 * (docs/map.md, "The map"; docs/upgrades.md, "Materials"). Rules are in
 * src/game/explored.ts and src/game/waypoints.ts.
 */
import { playArea } from './playArea.ts'

/** What Ginny has seen: a coarse bit grid over the meshed world, saved in the campaign. */
export const exploreTuning = {
  /** World bounds of the grid and the map image: the map square plus its sand margin. */
  bounds: playArea.bounds,
  /** Metres per cell. 25 m gives 442 × 237 cells, about 13 kB as bits. */
  cellMetres: 25,
  /** Reveal radius around Ginny on the ground, m. */
  groundRadius: 90,
  /** Extra reveal radius per metre of height above the ground. */
  perMetreAgl: 2.5,
  /** Largest reveal radius, m. */
  maxRadius: 650,
  /** Explored from the start: this far round the pad, m. */
  startRadius: 450,
  /** Ginny must move this far (m, height counted too) before the mask is checked again. */
  checkEveryMetres: 6,
} as const

/** Waypoints set with T in the onboard camera, on the ground or on a deposit. */
export const waypointTuning = {
  /** At most this many at once; another is refused until one is removed (T on it, or the map). */
  max: 3,
  /** One colour per slot: on the compass, the map and the filter outline. Clear of Percy's blue, the mission orange and urgent pink. */
  colors: ['#c58cff', '#5ee0c2', '#ece35a'],
  /** T marks ground up to this far along the line of sight, m. */
  maxMetres: 2000,
  /** Looking for the ground along that line: the first step, m, and later steps as a share of the distance. */
  stepMetres: 2,
  stepShare: 0.01,
  /** Snap a ground aim this many metres beyond a patch's edge to the deposit. */
  snapMetres: 3,
  /** A distant scan label can also be aimed at directly, within about 3° on screen. */
  scanAngle: 0.055,
  /** T within this angle of a waypoint, as it looks on screen (radians, about 4°), takes it off. */
  removeAngle: 0.07,
  /** Close by, within this many metres of it does too, up to twice the angle. */
  removeMetres: 2,
  /** Waypoint diamonds in both views, sized as a share of the distance at 1× zoom. */
  markerAngle: 0.014,
  markerOpacity: 0.9,
} as const

/**
 * Tagging a deposit from the onboard camera (T): it must be near the middle
 * of the picture, in sight and, unless highlighted by a scan, within base + perSize × its size metres, times the
 * zoom (a longer lens resolves farther). The Long-range scanner outlines known deposits
 * within the same range.
 */
export const identifyTuning = {
  baseMetres: 60,
  perSize: 5,
  /** Range grows as zoom to this power: linear, since identifying is about resolution. */
  zoomExponent: 1,
  /**
   * Near the middle: within this angle of it as it looks on screen (radians, about 6°), or
   * anywhere on the deposit when it looks bigger. Ground near the edge also snaps to it.
   */
  aimAngle: 0.105,
  /** Keep the Long-range scanner outline small, even over a nearby patch at full zoom. */
  filterRadiusPixels: 7,
  filterWidth: 0.2,
  filterOpacity: 0.65,
  /** The filter re-checks line of sight this often, real seconds. */
  filterCheckSeconds: 0.25,
} as const

/** The map images: built once from the terrain, in a worker (src/scene/mapImage.ts). */
export const mapImageTuning = {
  /** Metres per pixel of the explored (sharp) image. */
  metresPerPixel: 8,
  /** The unexplored image is this many times coarser, then blurred up. */
  lowFactor: 10,
  /** Unexplored: share of colour kept (the rest goes grey) and brightness. */
  lowSaturation: 0.5,
  lowBrightness: 0.8,
  /** Extra hillshade over the ground colours, 0 none. Lit from the north-west. */
  shade: 0.45,
  /** Real ms after start before the image is built, so it does not compete with the first terrain. */
  buildDelayMs: 6000,
  /** Map window zoom limits, pixels per metre on screen. */
  minScale: 0.04,
  maxScale: 2,
} as const

/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse, and each recognised deposit or lead with
 * samples left in sight within the fitted tier's range is marked for a while. Range per tier
 * is the upgrade's `scanRange`. Rules in src/game/scanner.ts.
 */
export const scannerTuning = {
  /** Short magnetic survey range, measured from the sensor in three dimensions. */
  magneticMetres: 25,
  /** The scanner's height over Ginny's feet, m: it looks from the top of her mast. */
  eyeHeight: 0.6,
  /** Real seconds before the next pulse. */
  cooldownSeconds: 8,
  /** Real seconds each find stays highlighted, on the ground and the compass, after the sweep passes it. A waypoint on it keeps it up. */
  showSeconds: 30,
  /** Real seconds the ring takes to sweep out to full range. */
  sweepSeconds: 1.6,
  /** Colour of the sweep. Each find is marked in its own material's scan colour (materials.json). */
  color: '#7fe3ff',
  unknownColor: '#c9c6bd',
  unknownOutlineOpacity: 0.45,
  /** The sweep fades as it travels. Width is a share of its radius. */
  sweepWidth: 0.012,
  sweepOpacity: 0.35,
  /** Fade at the end of each label's lifetime, in real seconds. */
  fadeSeconds: 3,
  /** Size and lift of the name and its small triangular tick in CSS pixels. */
  labelPixels: 24,
  labelLiftPixels: 16,
  pointerPixels: 9,
  /** The original mission marker, fitted to the sampling radius. Dimensions in metres. */
  outline: {
    opacity: 0.85,
    width: 0.14,
    lift: 0.12,
    dashPeriod: 1.1,
    dashFill: 0.45,
    minDashes: 18,
    dashSegments: 3,
  },
} as const
