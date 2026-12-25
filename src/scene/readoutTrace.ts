import type { Campaign } from '../game/campaign.ts'
import { bearingTo, compassPoint } from '../game/compass.ts'
import { formatCompassDist } from '../game/finding.ts'
import type { MissionDef } from '../game/mission.ts'
import { radarSight, type RadarSight } from '../game/radar.ts'
import { radarStand, surveyById, surveyDistance } from '../game/survey.ts'
import { radarTuning } from '../config/radar.ts'
import { siteById } from '../config/sites.ts'
import { workDone } from '../game/work.ts'
import type { HudState } from './hud.ts'
import type { Readout } from './workReadout.ts'

const words: Record<Exclude<RadarSight, 'ok'>, string> = { low: 'Higher', high: 'Lower', fast: 'Slower', outside: 'Go inside' }

/** The board's reading for a radar survey: the way there, then what spoils the picture, then how much is drawn. */
export function traceReadout(def: MissionDef, index: number, hud: HudState, live: Campaign): Readout {
  const shot = def.shots[index]
  const work = shot.work
  const survey = work?.kind === 'trace' ? surveyById(work.survey) : undefined
  if (!survey || hud.crashed) return undefined
  const { craftX: x, craftZ: z } = hud
  if (surveyDistance(survey, x, z) > radarTuning.near) {
    // Where the briefing sends her, until something is read; then back to the survey.
    const begun = (live.surveys?.[survey.def.id]?.stations.length ?? 0) > 0
    const to = begun ? survey.centre : (siteById(shot.site ?? '') ?? survey.centre)
    const coarse = formatCompassDist(Math.hypot(to.x - x, to.z - z))
    return { text: `${coarse === '<50' ? '<50 m' : coarse} ${compassPoint(bearingTo(x, z, to.x, to.z))}`, good: false }
  }
  if (!hud.airborne) return { text: 'Lift off', good: false }
  const { sight } = radarSight(survey, shot, radarStand(x, z, hud.agl), hud.speed)
  if (sight !== 'ok') return { text: words[sight], good: false }
  return { text: `${Math.floor(workDone(live, def.id, index) * 100)}%`, good: true }
}
