/**
 * Finding the target: coarse distances for the compass and briefings, and the
 * search area drawn on the map. Internal shot radii stay exact.
 */
import { bearingTo } from './compass.ts'
import { findingTuning } from '../config/finding.ts'
import { mapLayout, plan } from '../config/map.ts'
import { siteById, siteSize } from '../config/sites.ts'
import { formatBriefingDist, roundMissionMetres } from './briefing.ts'
import {
  openShots,
  roverSite,
  type MissionDef,
  type MissionState,
  type ShotDef,
} from './mission.ts'
import { surveyById } from './survey.ts'
import { trackForSite } from './siteGround.ts'

export { formatBriefingDist, roundMissionMetres }

export type SearchArea = { x: number; z: number; radius: number }

/** Compass legend: `<50`, `50 m`, `1.2 km`. */
export function formatCompassDist(metres: number): string {
  const rounded = roundMissionMetres(metres)
  if (rounded == null) return '<50'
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

/** Search area for the board's next open shot, shared by map and compass. */
export function focusedSearchArea(def: MissionDef, state: MissionState): SearchArea | null {
  const index = openShots(def, state)[0]
  return index == null ? null : searchAreaFor(def.shots[index], def.searchRadius)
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
