/**
 * Where the player is expected to fly, and the plain sand around it.
 *
 * Full terrain (relief, map features, rocks) lies within `radius` of these
 * corridors and circles, and fades to the map's broad level over `feather`
 * past them. Everything else is plain sand: the broad level only, no rocks,
 * coarse meshes and coarse colliders. Points are plan [east, north] metres, as
 * in map.ts. The start and the end reach past the designed map square.
 */
import { mapLayout, offRouteFlights, roverRoutePlan, type PlanPoint } from './map.ts'

export type PlayCorridor = { points: readonly PlanPoint[]; radius: number }
export type PlayCircle = { at: PlanPoint; radius: number }

export type PlayAreaLayout = {
  corridors: readonly PlayCorridor[]
  circles: readonly PlayCircle[]
  /** Metres past the edge over which full terrain fades to plain sand. */
  feather: number
  /** Extra metres added to every region border on the plain sand, so scarps there are gentle slopes. */
  sandSoften: number
  /** Metres between samples of the cached distance grid. */
  gridSpacing: number
  /** World-space bounds of everything meshed: the map square plus the sand margin. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}

/** Plain sand added past the map square on every side, metres. */
export const sandMargin = 1000

/** The river's two courses: the canyon with its east valley, and the north arm. */
const rivers = mapLayout.canyons.filter((canyon) => canyon.soft !== undefined).map((canyon) => canyon.stations.map((station) => station.at))

export const playArea: PlayAreaLayout = {
  corridors: [
    // Percy's whole drive. Flights leave it by a couple of hundred metres, so its small bends do not matter.
    { points: roverRoutePlan.filter((_, i, all) => i % 5 === 0 || i === all.length - 1), radius: 220 },
    // Into the crater, and up the volcano by its ledges.
    ...offRouteFlights.map((points) => ({ points, radius: 220 })),
    // The canyon, both rims: the north rim is the far wall in every canyon picture.
    ...rivers.map((points) => ({ points, radius: 360 })),
    // Keep the outlet and both banks on the detailed collision grid.
    { points: mapLayout.tube.points, radius: 150 },
    // The plateau's south edge: its scarp is steeper than the softened one on the plain sand, so all of it is whole.
    { points: [[330, 1180], [900, 940], [1500, 690], [2540, 660]], radius: 330 },
    // From the hot springs to the canyon head.
    { points: [[2150, 1800], [1900, 1880]], radius: 200 },
  ],
  circles: [
    // The start: the flats and the first missions, out past the old south edge.
    { at: [0, 0], radius: 900 },
    // The crater's bowl and rim.
    { at: mapLayout.quarry.at, radius: mapLayout.quarry.radius + 200 },
    // Side trips off the drive.
    { at: [-402, 1170], radius: 260 }, // the dunes
    { at: [-655, 625], radius: 220 }, // Fracture pavement
    { at: [-1158, 1402], radius: 320 }, // the lake shore
    // Sinter, the hot springs and the tube.
    { at: [2700, 1550], radius: 550 },
    // The foothills and the whole of the volcano.
    { at: [3500, 1700], radius: 760 },
    { at: mapLayout.volcano.at, radius: mapLayout.volcano.baseRadius + mapLayout.volcano.spread + 360 },
    // The big hills off the drive, each with its foot.
    ...mapLayout.hills.map((hill) => ({ at: hill.at, radius: Math.max(hill.rx, hill.ry) + 40 })),
  ],
  feather: 140,
  sandSoften: 60,
  gridSpacing: 32,
  bounds: {
    minX: mapLayout.bounds.minX - sandMargin,
    maxX: mapLayout.bounds.maxX + sandMargin,
    minZ: mapLayout.bounds.minZ - sandMargin,
    maxZ: mapLayout.bounds.maxZ + sandMargin,
  },
}

/** What happens near and past the edge of the sand. */
export const boundaryTuning = {
  /** Metres inside the edge at which the HUD warns. */
  warnWithin: 250,
  /** Seconds the termination notice shows before Ginny is put back where the flight began. */
  terminatedHoldSeconds: 7,
} as const
