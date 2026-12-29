/**
 * Finding the target: coarse distances for the compass and briefings, and the
 * search area drawn on the map. Internal shot radii stay exact.
 */
import { bearingTo } from './compass.ts'
import { findingTuning } from '../config/finding.ts'
import { mapLayout, plan } from '../config/map.ts'
import { siteById, siteSize } from '../config/sites.ts'
import { formatBriefingDist, roundLiveMetres, roundMissionMetres } from './briefing.ts'
import {
  nearestCraterPart,
  openShots,
  roverSite,
  shotTarget,
  type MissionDef,
  type MissionState,
  type ShotDef,
} from './mission.ts'
import { surveyById } from './survey.ts'
import { trackForSite } from './siteGround.ts'

export { formatBriefingDist, roundMissionMetres }

export type SearchArea = { x: number; z: number; radius: number }

/** Live distances on the compass and the board: `<25 m`, `35 m`, `50 m`, `1.2 km`. */
export function formatCompassDist(metres: number): string {
  const rounded = roundLiveMetres(metres)
  if (rounded == null) return '<25 m'
  return rounded >= 1000 ? `${(rounded / 1000).toFixed(1)} km` : `${rounded} m`
}

/** True when Ginny is inside the shaded search area. */
export function insideSearchArea(x: number, z: number, area: SearchArea): boolean {
  return Math.hypot(x - area.x, z - area.z) <= area.radius
}

/**
 * Even when the picture frames Percy (e.g. Meet Percy), search the named
 * ground, not the moving rover. Percy already has his own compass mark.
 */
export function searchAreaFor(shot: ShotDef, overrideRadius?: number): SearchArea | null {
  if (shot.part) {
    // Anywhere round the crater will do, so shade all of it, out past the rim.
    const { at, radius } = mapLayout.quarry
    return { ...plan(at), radius: radius + findingTuning.craterPadMetres }
  }
  if (shot.work?.kind === 'trace') {
    // The whole survey: what is buried shows only from over it, so all of it is searched.
    const survey = surveyById(shot.work.survey)
    if (survey) return { ...survey.centre, radius: Math.max(findingTuning.minSearchMetres, survey.reach + findingTuning.padMetres) }
  }
  if (!shot.site || shot.site === roverSite) return null
  const site = siteById(shot.site)
  if (!site) return null
  if (site.kind === 'tracks') {
    const points = trackForSite(site.id)
    if (points) {
      const extent = Math.max(...points.map((p) => Math.hypot(p.x - site.x, p.z - site.z)))
      return { x: site.x, z: site.z, radius: extent + findingTuning.padMetres }
    }
  }
  const inner = Math.max(shot.radius ?? 0, siteSize(site) / 2)
  const { minSearchMetres, innerScale, padMetres } = findingTuning
  const radius = overrideRadius != null && overrideRadius > inner
    ? overrideRadius
    : Math.max(minSearchMetres, inner * innerScale, inner + padMetres)
  return { x: site.x, z: site.z, radius }
}

/**
 * Search areas for the shots open now, shared by map and compass: one for an ordered
 * mission, every place left when the steps can be done in any order. Steps at the same
 * place share one.
 */
export function focusedSearchAreas(def: MissionDef, state: MissionState): SearchArea[] {
  const areas: SearchArea[] = []
  for (const index of openShots(def, state)) {
    const area = searchAreaFor(def.shots[index], def.searchRadius)
    if (area && !areas.some((other) => other.x === area.x && other.z === area.z)) areas.push(area)
  }
  return areas
}

/**
 * The compass's mission tick: the true bearing to the middle of the search area, so it
 * turns as smoothly as Percy's. (It used to snap to eight headings, which swung it 45° at
 * once when flying past.) The distance stays coarse in the legend, and the tick hides
 * inside the area: finding the target there is the player's job.
 */
export function searchMark(x: number, z: number, area: SearchArea | null) {
  if (!area || insideSearchArea(x, z, area)) return null
  return { bearing: bearingTo(x, z, area.x, area.z), metres: Math.hypot(area.x - x, area.z - z) }
}

/**
 * The compass's mission ticks from (x, z). An ordered mission has one, for its search area.
 * When the steps can be done in any order, each one left has its own, on the spot the
 * board measures its distance to, until that is within 25 m. Percy and the dust devil have
 * marks of their own.
 */
export function missionMarks(def: MissionDef, state: MissionState, x: number, z: number): { bearing: number; metres: number }[] {
  if (def.ordered) return focusedSearchAreas(def, state).flatMap((area) => searchMark(x, z, area) ?? [])
  return openShots(def, state).flatMap((index) => {
    const shot = def.shots[index]
    const fixed = shot.site && shot.site !== roverSite && shot.frame !== roverSite
    const at = shot.part ? nearestCraterPart(shot.part, x, z) : fixed ? shotTarget(shot, { x, z }, undefined, { x, z }) : null
    const metres = at ? Math.hypot(at.x - x, at.z - z) : 0
    return at && roundLiveMetres(metres) != null ? [{ bearing: bearingTo(x, z, at.x, at.z), metres }] : []
  })
}
