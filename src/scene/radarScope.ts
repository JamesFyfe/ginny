/** What the radar panel and the board say: words from the rules, with nothing drawn. */
import { radarTuning } from '../config/radar.ts'
import type { Campaign } from '../game/campaign.ts'
import type { ShotDef } from '../game/mission.ts'
import { foundParts, radarCue, radarRuns, radarSight, readStations, type RadarCue, type RadarSight } from '../game/radar.ts'
import { radarStand, surveyById, underground, type Survey, type Underground } from '../game/survey.ts'
import { instrumentsFor } from '../game/upgrades.ts'
import { openWork, workDone } from '../game/work.ts'
import type { HudState } from './hud.ts'

/** A trace step on the board, and its survey. */
export type Trace = { missionId: string; index: number; shot: ShotDef; survey: Survey }

/** The trace step the radar works on: the first on the board, with the radar fitted. */
export function openTrace(live: Campaign): Trace | null {
  const item = openWork(live, 'trace')[0]
  const survey = item && surveyById(item.step.survey)
  if (!survey || !instrumentsFor(live.owned).includes('radar')) return null
  return { missionId: item.def.id, index: item.index, shot: item.shot, survey }
}

type Place = Pick<HudState, 'craftX' | 'craftZ' | 'agl' | 'airborne' | 'crashed'>

/** The panel is up: she is flying near the survey. Too high or too fast it stays up, full of static. */
export function scopeOn(survey: Survey, hud: Place): boolean {
  return hud.airborne && !hud.crashed && radarRuns(survey, hud.craftX, hud.craftZ, radarStand(hud.craftX, hud.craftZ, hud.agl))
}

export type ScopeReading = {
  sight: RadarSight
  clear: number
  inside: boolean
  below: Underground
  cue: RadarCue | null
  /** 0..1, 1 when the step is done. */
  progress: number
  read: ReadonlySet<number>
}

export function scopeReading(trace: Trace, hud: Place & Pick<HudState, 'speed' | 'headingDeg'>, live: Campaign): ScopeReading {
  const { survey, shot, missionId, index } = trace
  const { craftX: x, craftZ: z } = hud
  const stand = radarStand(x, z, hud.agl)
  const { sight, clear } = radarSight(survey, shot, stand, hud.speed)
  const read = readStations(survey, live.surveys?.[survey.def.id])
  return {
    sight,
    clear,
    inside: stand.inside,
    below: underground(x, z, stand.inside),
    cue: sight === 'ok' ? radarCue(survey, read, x, z, hud.headingDeg) : null,
    progress: workDone(live, missionId, index),
    read,
  }
}

const target = { edge: 'Edge', thickness: 'Ice', hollows: 'Hollow' } as const
const turn: Record<RadarCue['side'], string> = { left: '◀ {what} to the left', right: '{what} to the right ▶', ahead: '▲ {what} ahead', behind: '▼ {what} behind you' }

/** One short line under the picture: why it is static, the way back, or what is under her now. */
export function scopeCaption(trace: Trace, reading: ScopeReading): { text: string; tone: 'warn' | 'cue' | 'plain' } {
  const { shot, survey } = trace
  const { sight, cue, below } = reading
  if (sight === 'high') return { text: `Too high · under ${shot.maxAgl} m`, tone: 'warn' }
  if (sight === 'low') return { text: `Too low · over ${shot.minAgl} m`, tone: 'warn' }
  if (sight === 'fast') return { text: `Too fast · under ${radarTuning.maxSpeed} m/s`, tone: 'warn' }
  if (sight === 'outside') return { text: 'No signal', tone: 'warn' }
  if (cue) return { text: turn[cue.side].replace('{what}', target[survey.def.kind]), tone: 'cue' }
  if (survey.def.kind === 'thickness') return { text: below.ice ? `Ice ${below.ice.thickness.toFixed(1)} m thick` : 'No ice', tone: 'plain' }
  if (survey.def.kind === 'edge') return { text: below.ice ? `Ice ${below.ice.depth.toFixed(1)} m down` : 'No ice', tone: 'plain' }
  return { text: below.hollow ? `Hollow ${below.hollow.depth.toFixed(1)} m down` : 'Solid rock', tone: 'plain' }
}

/** "62%", and how many hollows are marked. */
export function scopeProgress(trace: Trace, reading: Pick<ScopeReading, 'progress' | 'read'>): string {
  const percent = `${Math.floor(reading.progress * 100)}%`
  if (trace.survey.def.kind !== 'hollows') return percent
  return `${foundParts(trace.survey, reading.read).length} of ${trace.survey.parts.length} · ${percent}`
}
