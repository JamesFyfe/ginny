/**
 * Clips from the onboard camera (docs/missions.md, "Clips"): the "film" steps. While the camera
 * records, every tick judges the picture like a photo's, and the step is done once its subject has
 * been held for long enough in one take. The count belongs to the take: stopping loses it.
 */
import { roverTuning } from '../config/rover.ts'
import { videoTuning } from '../config/video.ts'
import { equipContext, type Campaign, type CampaignTick } from './campaign.ts'
import { judgeShot, roverSite, type ShutterContext } from './mission.ts'
import { openWork, workDone, workKey, type WorkResult } from './work.ts'

/** What the scene says about the recording each tick: whether the camera runs, and what it sees. */
export type FilmReport = { recording: boolean; shutter?: ShutterContext }

/** Beside the seconds held, campaign.work keeps how long the subject has been out of the picture. */
function slipKey(missionId: string, index: number): string {
  return `${workKey(missionId, index)}/slip`
}

/** Seconds the open film step's subject has been held in this take. */
export function filmHeld(campaign: Pick<Campaign, 'work'>, missionId: string, index: number): number {
  return workDone(campaign, missionId, index)
}

/**
 * One tick of a step's count. In the picture it grows; out of it, it waits videoTuning.slipSeconds
 * for the subject to come back, and then starts again.
 */
export function holdStep(held: number, slipped: number, inPicture: boolean, dt: number): { held: number; slipped: number } {
  if (inPicture) return { held: held + dt, slipped: 0 }
  const out = slipped + dt
  return out > videoTuning.slipSeconds ? { held: 0, slipped: 0 } : { held, slipped: held > 0 ? out : 0 }
}

/** The recording has run as long as a take may. */
export function takeOver(seconds: number): boolean {
  return seconds >= videoTuning.maxSeconds
}

/** The camera is running with Percy near: a driving picture's cue to roll on (rover.ts currentHold). */
export function filmingPercy(campaign: Pick<Campaign, 'missions'>, tick: Pick<CampaignTick, 'film' | 'roverDistance'>): boolean {
  if (tick.film?.recording !== true || tick.roverDistance > roverTuning.filmedWithin) return false
  return openWork(campaign, 'film').some(({ shot }) => shot.frame === roverSite)
}

export function stepVideo(campaign: Campaign, tick: CampaignTick): WorkResult {
  const shutter = tick.film?.recording ? tick.film.shutter : undefined
  // Not recording costs nothing: only a count left over from the last take is cleared.
  if (!shutter && !Object.values(campaign.work ?? {}).some((value) => value > 0)) return { campaign, done: [] }
  const open = openWork(campaign, 'film')
  if (open.length === 0) return { campaign, done: [] }
  const ctx = shutter ? equipContext(campaign, shutter) : null
  const work = { ...campaign.work }
  const done: WorkResult['done'] = []
  let changed = false
  for (const { def, index, shot, step } of open) {
    const [key, slip] = [workKey(def.id, index), slipKey(def.id, index)]
    const before = { held: work[key] ?? 0, slipped: work[slip] ?? 0 }
    const after = ctx ? holdStep(before.held, before.slipped, judgeShot(shot, ctx).ok, tick.dt) : { held: 0, slipped: 0 }
    const met = after.held >= step.seconds
    if (met) done.push({ def, index })
    if (!met && after.held === before.held && after.slipped === before.slipped) continue
    changed = true
    delete work[key]
    delete work[slip]
    if (met) continue
    if (after.held > 0) work[key] = after.held
    if (after.slipped > 0) work[slip] = after.slipped
  }
  return { campaign: changed ? { ...campaign, work } : campaign, done }
}
