/**
 * The live ground radar: "trace" steps. It runs by itself while it is fitted, Ginny is in the
 * air and a survey is near (config/radar.ts, survey.ts). Each station she passes low and slow
 * enough is read for good; a share of them finishes the step.
 */
import { radarTuning } from '../config/radar.ts'
import type { Campaign, CampaignTick } from './campaign.ts'
import type { ShotDef } from './mission.ts'
import { bearingTo, wrapDegrees } from './compass.ts'
import { lineInPicture, nearestLine, radarStand, surveyById, surveyDistance, type Survey } from './survey.ts'
import { instrumentsFor } from './upgrades.ts'
import { clamp } from './vec.ts'
import { openWork, setWork, workDone, type OpenWork, type WorkResult } from './work.ts'

/** What a radar survey has drawn so far: the stations of its line that have been read. */
export type SurveyState = { stations: number[] }

/** Why the picture is static, or `ok`. `outside`: over the roof of a tube the survey is in, or the other way round. */
export type RadarSight = 'ok' | 'low' | 'high' | 'fast' | 'outside'

type Band = Pick<ShotDef, 'minAgl' | 'maxAgl'>

/** Whether the radar can see from here, and how clear its picture is, 0 all static .. 1. */
export function radarSight(survey: Survey, band: Band, stand: { inside: boolean; height: number }, speed: number): { sight: RadarSight; clear: number } {
  const { cleanSpeed, maxSpeed, highFade } = radarTuning
  if (stand.inside !== survey.inside) return { sight: 'outside', clear: 0 }
  if (stand.height < (band.minAgl ?? 0)) return { sight: 'low', clear: 0 }
  const top = band.maxAgl ?? Infinity
  if (stand.height > top) return { sight: 'high', clear: 0 }
  if (speed >= maxSpeed) return { sight: 'fast', clear: 0 }
  const slow = clamp((maxSpeed - speed) / (maxSpeed - cleanSpeed), 0, 1)
  const low = Number.isFinite(top) ? clamp((top - stand.height) / (top * highFade), 0, 1) : 1
  return { sight: 'ok', clear: Math.min(slow, low) }
}

/** The radar is running: in the air, not far up, and near the survey's ground. */
export function radarRuns(survey: Survey, x: number, z: number, stand: { inside: boolean; height: number }): boolean {
  if (stand.height > radarTuning.below || (survey.inside && !stand.inside)) return false
  if (Math.hypot(x - survey.centre.x, z - survey.centre.z) > survey.reach + radarTuning.near) return false
  return surveyDistance(survey, x, z) <= radarTuning.near
}

/** The stations read so far, less any a changed survey no longer has. */
export function readStations(survey: Survey, state: SurveyState | undefined): ReadonlySet<number> {
  return new Set((state?.stations ?? []).filter((index) => index >= 0 && index < survey.stations.length))
}

/** How far along a step is, 0..1: 1 when `share` of the stations are read. */
export function surveyProgress(survey: Survey, read: ReadonlySet<number>, share: number): number {
  return Math.min(1, read.size / Math.ceil(share * survey.stations.length))
}

/** The hollows found: enough of the length of each is read to mark it. */
export function foundParts(survey: Survey, read: ReadonlySet<number>): number[] {
  return survey.parts.flatMap((_, part) => {
    const own = survey.stations.flatMap((station, index) => (station.part === part ? [index] : []))
    const done = own.filter((index) => read.has(index)).length
    return done >= own.length * radarTuning.foundShare ? [part] : []
  })
}

/** The live ground radar: "trace" steps. */
export function stepRadar(campaign: Campaign, tick: CampaignTick): WorkResult {
  const craft = tick.craft
  if (!craft || tick.airborne !== true || tick.agl == null) return { campaign, done: [] }
  const open = openWork(campaign, 'trace')
  if (open.length === 0 || !instrumentsFor(campaign.owned).includes('radar')) return { campaign, done: [] }
  let next = campaign
  const done: WorkResult['done'] = []
  for (const item of open) {
    const survey = surveyById(item.step.survey)
    if (!survey) continue
    next = readHere(next, survey, item, { x: craft.x, z: craft.z, agl: tick.agl, speed: tick.speed ?? 0 })
    if (workDone(next, item.def.id, item.index) >= 1) done.push({ def: item.def, index: item.index })
  }
  return { campaign: next, done }
}

function readHere(campaign: Campaign, survey: Survey, item: OpenWork<'trace'>, at: { x: number; z: number; agl: number; speed: number }): Campaign {
  const { read: radius, id } = survey.def
  if (Math.hypot(at.x - survey.centre.x, at.z - survey.centre.z) > survey.reach + radius) return campaign
  const before = readStations(survey, campaign.surveys?.[id])
  const here = survey.stations.flatMap((station, index) => (!before.has(index) && Math.hypot(station.x - at.x, station.z - at.z) <= radius ? [index] : []))
  const seen = here.length > 0 && radarSight(survey, item.shot, radarStand(at.x, at.z, at.agl), at.speed).sight === 'ok'
  const read = seen ? new Set([...before, ...here]) : before
  const progress = surveyProgress(survey, read, item.step.share)
  // The same survey for a second step, or one whose share has come down since, may be done already.
  if (!seen && progress === workDone(campaign, item.def.id, item.index)) return campaign
  return setWork({ ...campaign, surveys: { ...campaign.surveys, [id]: { stations: [...read] } } }, item.def.id, item.index, progress)
}

export type RadarCue = { side: 'left' | 'right' | 'ahead' | 'behind'; metres: number }

/**
 * Which way back to the line when it has left the picture: the way to turn, not where to go.
 * Null while it is in the picture, too far off to know, or there is nothing to follow: down the
 * tube there is only one way, and a hollow counts only while it is partly read.
 */
export function radarCue(survey: Survey, read: ReadonlySet<number>, x: number, z: number, headingDeg: number): RadarCue | null {
  if (survey.def.kind === 'thickness' || read.size === 0) return null
  const found = foundParts(survey, read)
  const parts = survey.parts.flatMap((_, part) => {
    const begun = survey.stations.some((station, index) => station.part === part && read.has(index))
    return survey.def.kind === 'edge' || (begun && !found.includes(part)) ? [part] : []
  })
  const near = nearestLine(survey, x, z, parts)
  if (!near || near.metres > radarTuning.cueMetres || lineInPicture(survey, x, z, headingDeg, radarTuning.swath, parts)) return null
  const off = ((wrapDegrees(bearingTo(x, z, near.x, near.z) - headingDeg) + 540) % 360) - 180
  const side = Math.abs(off) < 35 ? 'ahead' : Math.abs(off) > 145 ? 'behind' : off < 0 ? 'left' : 'right'
  return { side, metres: near.metres }
}
