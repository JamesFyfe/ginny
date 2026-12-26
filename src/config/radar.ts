/**
 * The live ground radar (src/game/radar.ts): how low and slow it wants Ginny, what its
 * picture covers, and the surveys the missions ask for ("trace" steps in missions.json).
 */
import type { SiteId } from './sites.ts'

export const radarTuning = {
  /**
   * The picture breaks up from `cleanSpeed` and is all static at `maxSpeed`, m/s over the
   * ground, so easing off the stick brings it back before anything is lost.
   */
  cleanSpeed: 8,
  maxSpeed: 9,
  /** Share of the height band's top over which the picture breaks up. */
  highFade: 0.12,
  /** Metres the picture reaches to each side of Ginny. Wide enough to see an edge coming back. */
  swath: 14,
  /** The radar runs within this many metres of the survey, and below this height over the ground. */
  near: 45,
  below: 70,
  /** Out of the picture, the scope still points back at what she was following from this far, m. */
  cueMetres: 60,
  /** A hollow counts as found once this share of it is read. */
  foundShare: 0.6,
} as const

type SurveyCommon = {
  id: string
  /** Metres between stations, and how near one Ginny must pass to read it. */
  spacing: number
  read: number
  /** Metres of ground the picture shows, top to bottom. */
  depth: number
}

/**
 * The edge of a buried sheet of ice, all the way round: from wherever she finds it, it can
 * be followed either way and never runs out. `radius` from the site, pushed in and out by
 * the lobes so that it does not match what shows on the surface.
 */
export type EdgeSurvey = SurveyCommon & {
  kind: 'edge'
  site: SiteId
  radius: number
  lobes: readonly { count: number; size: number; turn: number }[]
  /** Metres down to the ice, and how thick it is away from its edge. */
  ice: { depth: number; thickness: number; taper: number }
}

/** Ice under the lava tube's floor, followed along the tube past a site. */
export type ThicknessSurvey = SurveyCommon & {
  kind: 'thickness'
  site: SiteId
  /** Metres along the tube before the site (toward the skylights) and past it. */
  before: number
  past: number
  /** The line weaves this far either side of the middle, over this many metres. */
  weave: { metres: number; wavelength: number }
  ice: { depth: number; thickness: number }
  /** Extra thickness under the site, under the tube's other ice, and how far each spreads, m. */
  peak: number
  otherPeak: number
  spread: number
}

/** Hollow lava tubes just under the crust, beside Percy's planned track between two sites. */
export type HollowSurvey = SurveyCommon & {
  kind: 'hollows'
  from: SiteId
  to: SiteId
  hollows: readonly {
    /** Metres along Percy's track from the first site where it starts and ends. */
    start: number
    end: number
    /** Metres right (+) or left (-) of the track, evenly spread from start to end. */
    side: readonly number[]
    /** Metres of rock over the crown, the hollow's height, and half its width. */
    depth: number
    height: number
    halfWidth: number
  }[]
}

export type SurveyDef = EdgeSurvey | ThicknessSurvey | HollowSurvey

export const surveyDefs: readonly SurveyDef[] = [
  {
    // The cracked ground by the hot springs. The first lesson: a wide height band and a plain edge.
    id: 'polygon-ice',
    kind: 'edge',
    site: 'polygons',
    radius: 45,
    lobes: [
      { count: 2, size: 8, turn: 0.9 },
      { count: 3, size: 5, turn: 2.4 },
    ],
    // Too deep for a warm season to reach.
    ice: { depth: 7.5, thickness: 3, taper: 5 },
    spacing: 9,
    read: 6,
    depth: 14,
  },
  {
    // The tube's floor from short of the ice patch to just past it, down the middle.
    id: 'tube-ice',
    kind: 'thickness',
    site: 'dim-eye',
    before: 38,
    past: 20,
    weave: { metres: 2, wavelength: 44 },
    ice: { depth: 0.35, thickness: 0.7 },
    peak: 4,
    otherPeak: 1.4,
    spread: 11,
    spacing: 8,
    read: 4.5,
    depth: 8,
  },
  {
    // The broken lava on Percy's way to the foothills.
    id: 'foothills-hollows',
    kind: 'hollows',
    from: 'aa-1',
    to: 'aa-3',
    hollows: [
      { start: 35, end: 89, side: [-7, -2, 5, 8], depth: 1.4, height: 2.6, halfWidth: 3.6 },
      { start: 145, end: 199, side: [8, 6, -1, -7], depth: 1.9, height: 3, halfWidth: 4 },
      { start: 262, end: 312, side: [-8, -7, -1, 6], depth: 1.2, height: 2.2, halfWidth: 3.4 },
      { start: 375, end: 427, side: [7, 1, -4, -5], depth: 2.1, height: 3.2, halfWidth: 4 },
    ],
    spacing: 8,
    read: 5,
    depth: 8,
  },
]
