/**
 * What the ground radar would find: the ice and the hollows under any point, and the surveys
 * the missions fly (src/config/radar.ts), laid over the map as it is. The lava tube is the
 * map's own (tube.ts); the rest is only underground, so nothing on the surface gives it away.
 */
import { depositsOf } from '../config/deposits.ts'
import { mapLayout, plan, roverRoutePlan } from '../config/map.ts'
import { surveyDefs, type EdgeSurvey, type HollowSurvey, type SurveyDef, type ThicknessSurvey } from '../config/radar.ts'
import { siteById } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { compileMap, openingEdge, polylineDistance, polylineLength } from './map.ts'
import { fbm } from './noise.ts'
import { terrainHeight } from './terrain.ts'
import { tubeSpace } from './tube.ts'
import { clamp } from './vec.ts'

export type P = { x: number; z: number }

/** A point of a survey to read, on line `part`. */
export type Station = P & { part: number }

export type Survey = {
  def: SurveyDef
  /** The buried lines to follow: the ice's edge, the way down the tube, or each hollow. */
  parts: P[][]
  stations: Station[]
  /** Percy's planned track past the hollows, which starts the search; empty for the others. */
  track: P[]
  /** The circle that holds every station. */
  centre: P
  reach: number
  /** Flown inside the lava tube. */
  inside: boolean
}

/** Metres are down from the ground Ginny is over: the surface, or the tube's floor in the tube. */
export type Underground = {
  ice: { depth: number; thickness: number } | null
  hollow: { depth: number; height: number } | null
}

const step = 2
const { tube } = compileMap(mapLayout)

function at(site: string): P {
  const { x, z } = siteById(site)!
  return { x, z }
}

/** Metres from the site to the edge of the ice, in the direction `angle`. */
function edgeRadius(def: EdgeSurvey, angle: number): number {
  return def.lobes.reduce((sum, lobe) => sum + lobe.size * Math.sin(lobe.count * angle + lobe.turn), def.radius)
}

function edgeLine(def: EdgeSurvey): P[] {
  const site = at(def.site)
  const count = 120
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = ((i % count) / count) * Math.PI * 2
    const r = edgeRadius(def, angle)
    return { x: site.x + r * Math.cos(angle), z: site.z + r * Math.sin(angle) }
  })
}

/** The nearest point of a line: how far along it, metres. */
export function alongLine(line: readonly P[], point: P): number {
  const hit = polylineDistance(point.x, point.z, line)
  return polylineLength(line.slice(0, hit.segment + 1)) + hit.t * Math.hypot(line[hit.segment + 1].x - line[hit.segment].x, line[hit.segment + 1].z - line[hit.segment].z)
}

/** The point `metres` along a line, moved `side` metres to the right of its direction. */
function offLine(line: readonly P[], metres: number, side: number): P {
  let left = Math.max(0, metres)
  for (let i = 1; i < line.length; i += 1) {
    const a = line[i - 1]
    const b = line[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (left > length && i < line.length - 1) {
      left -= length
      continue
    }
    const ux = (b.x - a.x) / length
    const uz = (b.z - a.z) / length
    return { x: a.x + ux * left - uz * side, z: a.z + uz * left + ux * side }
  }
  return line[0]
}

function tubeLine(def: ThicknessSurvey): P[] {
  const middle = alongLine(tube.points, at(def.site))
  const line: P[] = []
  for (let s = -def.before; s <= def.past + 1e-6; s += step) {
    line.push(offLine(tube.points, middle + s, def.weave.metres * Math.sin((s / def.weave.wavelength) * Math.PI * 2)))
  }
  return line
}

/** Percy's planned track between the survey's two sites. */
function trackBetween(def: HollowSurvey): P[] {
  const route = roverRoutePlan.map(plan)
  const from = alongLine(route, at(def.from))
  const to = alongLine(route, at(def.to))
  const line: P[] = []
  for (let s = from; s < to; s += step) line.push(offLine(route, s, 0))
  return line
}

function hollowLine(track: readonly P[], hollow: HollowSurvey['hollows'][number]): P[] {
  const { start, end, side } = hollow
  const line: P[] = []
  for (let s = start; s <= end; s += step) {
    const t = ((s - start) / (end - start)) * (side.length - 1)
    const i = Math.min(side.length - 2, Math.floor(t))
    const f = (1 - Math.cos((t - i) * Math.PI)) / 2
    line.push(offLine(track, s, side[i] + (side[i + 1] - side[i]) * f))
  }
  return line
}

function compile(def: SurveyDef): Survey {
  const track = def.kind === 'hollows' ? trackBetween(def) : []
  const parts = def.kind === 'edge' ? [edgeLine(def)] : def.kind === 'thickness' ? [tubeLine(def)] : def.hollows.map((hollow) => hollowLine(track, hollow))
  const stations = parts.flatMap((line, part) => {
    // Whole steps, so a loop closes evenly and a line has a station at both ends.
    const length = polylineLength(line)
    const count = Math.max(1, Math.round(length / def.spacing))
    return Array.from({ length: def.kind === 'edge' ? count : count + 1 }, (_, i) => ({ ...offLine(line, (length * i) / count, 0), part }))
  })
  const xs = stations.map((item) => item.x)
  const zs = stations.map((item) => item.z)
  const centre = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
  const reach = Math.max(...stations.map((item) => Math.hypot(item.x - centre.x, item.z - centre.z)))
  return { def, parts, stations, track, centre, reach, inside: def.kind === 'thickness' }
}

export const surveys: readonly Survey[] = surveyDefs.map(compile)

export function surveyById(id: string): Survey | undefined {
  return surveys.find((survey) => survey.def.id === id)
}

const tubeSurvey = surveyDefs.find((def) => def.kind === 'thickness')
/** The ice that shows on the tube's floor, by metres along the tube. */
const tubeIce = depositsOf('ice')
  .filter((patch) => polylineDistance(patch.x, patch.z, tube.points).distance < tube.halfWidth)
  .map((patch) => ({ along: alongLine(tube.points, patch), main: tubeSurvey != null && Math.hypot(patch.x - at(tubeSurvey.site).x, patch.z - at(tubeSurvey.site).z) < 1 }))

/** Ice under the tube's floor: thickest at the patches that show. None in the sun under a skylight, or in the cave-in. */
function iceInTube(x: number, z: number): Underground['ice'] {
  if (!tubeSurvey) return null
  const along = alongLine(tube.points, { x, z })
  if (tube.length - along < tube.chokeLength || openingEdge(x, z, compileMap(mapLayout)) < 3) return null
  const bumps = tubeIce.map((patch) => (patch.main ? tubeSurvey.peak : tubeSurvey.otherPeak) * Math.exp(-(((along - patch.along) / tubeSurvey.spread) ** 2)))
  const thickness = tubeSurvey.ice.thickness + Math.max(0, ...bumps) * (1 + 0.12 * fbm(x, z, 9, 2, 902))
  return { depth: tubeSurvey.ice.depth + 0.12 * fbm(x, z, 11, 2, 903), thickness }
}

/** The buried sheet of ice a survey goes round: thinning out over its last few metres. */
function iceSheet(x: number, z: number): Underground['ice'] {
  for (const { def } of surveys) {
    if (def.kind !== 'edge') continue
    const site = at(def.site)
    const inside = edgeRadius(def, Math.atan2(z - site.z, x - site.x)) - Math.hypot(x - site.x, z - site.z)
    if (inside <= 0) continue
    return {
      depth: def.ice.depth + 0.35 * fbm(x, z, 26, 2, 900),
      thickness: def.ice.thickness * (0.25 + 0.75 * Math.sqrt(Math.min(1, inside / def.ice.taper))) * (1 + 0.25 * fbm(x, z, 17, 2, 901)),
    }
  }
  return null
}

function smallHollow(x: number, z: number): Underground['hollow'] {
  for (const survey of surveys) {
    const { def } = survey
    if (def.kind !== 'hollows' || Math.hypot(x - survey.centre.x, z - survey.centre.z) > survey.reach + 10) continue
    for (const [part, hollow] of def.hollows.entries()) {
      const across = polylineDistance(x, z, survey.parts[part]).distance / hollow.halfWidth
      if (across >= 1) continue
      const crown = hollow.height * 0.75 * (1 - Math.sqrt(1 - across * across))
      return { depth: hollow.depth + crown + 0.2 * fbm(x, z, 14, 2, 904), height: hollow.height - crown }
    }
  }
  return null
}

/** What lies under a point: from the surface, or from the lava tube's floor when `inside` it. */
export function underground(x: number, z: number, inside = false): Underground {
  if (inside) return { ice: iceInTube(x, z), hollow: null }
  const space = tubeSpace(x, z, terrainTuning)
  if (space) return { ice: null, hollow: { depth: Math.max(0, space.top - space.roof), height: space.roof - space.floor } }
  return { ice: iceSheet(x, z), hollow: smallHollow(x, z) }
}

/**
 * Ginny's height for the radar. `agl` counts from the tube's floor even when she is over its
 * roof, so there the metres of roof come off.
 */
export function radarStand(x: number, z: number, agl: number): { inside: boolean; height: number } {
  const space = tubeSpace(x, z, terrainTuning)
  if (!space) return { inside: false, height: agl }
  const over = space.floor + agl - space.top
  return over > -1 ? { inside: false, height: Math.max(0, over) } : { inside: true, height: agl }
}

/** The ground a survey is flown over. In the tube this is its floor. */
export function surveyGround(point: P): number {
  return terrainHeight(point.x, point.z, terrainTuning)
}

/** The nearest point of the survey's lines (or only of `parts`), or null with none to look at. */
export function nearestLine(survey: Survey, x: number, z: number, parts = survey.parts.map((_, i) => i)): (P & { part: number; metres: number }) | null {
  let best: (P & { part: number; metres: number }) | null = null
  for (const part of parts) {
    const line = survey.parts[part]
    const hit = polylineDistance(x, z, line)
    if (best && hit.distance >= best.metres) continue
    const a = line[hit.segment]
    const b = line[hit.segment + 1]
    best = { part, metres: hit.distance, x: a.x + (b.x - a.x) * hit.t, z: a.z + (b.z - a.z) * hit.t }
  }
  return best
}

/** Metres to the nearest place there is something to fly over: a station, or Percy's track. */
export function surveyDistance(survey: Survey, x: number, z: number): number {
  const line = nearestLine(survey, x, z)?.metres ?? Infinity
  return survey.track.length > 1 ? Math.min(line, polylineDistance(x, z, survey.track).distance) : line
}

/** Whether one of the lines crosses the picture: the strip `swath` metres to each side of Ginny. */
export function lineInPicture(survey: Survey, x: number, z: number, headingDeg: number, swath: number, parts = survey.parts.map((_, i) => i)): boolean {
  const heading = (headingDeg * Math.PI) / 180
  const ahead = { x: Math.sin(heading), z: -Math.cos(heading) }
  const right = { x: Math.cos(heading), z: Math.sin(heading) }
  return parts.some((part) =>
    survey.parts[part].some((b, i, line) => {
      if (i === 0) return false
      const a = line[i - 1]
      const da = (a.x - x) * ahead.x + (a.z - z) * ahead.z
      const db = (b.x - x) * ahead.x + (b.z - z) * ahead.z
      if (da > 0 === db > 0) return false
      const t = clamp(da / (da - db), 0, 1)
      const across = (a.x + (b.x - a.x) * t - x) * right.x + (a.z + (b.z - a.z) * t - z) * right.z
      return Math.abs(across) <= swath
    }),
  )
}
