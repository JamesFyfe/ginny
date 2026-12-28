/**
 * The mission round Phobos crossing the sun (docs/missions.md, "Phobos crosses the sun"): when
 * it opens, when a missed one comes back, how the clock slows for it, and when a sleep ends for
 * it. The crossings themselves are in phobosSun.ts; campaign.ts calls these.
 */
import { phobosSunTuning } from '../config/phobosSun.ts'
import { conditionEvents } from '../config/urgent.ts'
import { timeTuning } from '../config/time.ts'
import type { Campaign } from './campaign.ts'
import { missions, takesShots, type MissionState, type ShutterContext } from './mission.ts'
import { crossingRate, nextCrossing, phobosFromSun, phobosOnSun, type SunCrossing } from './phobosSun.ts'
import { stormAt } from './storm.ts'
import { clockAt, formatLocalTime } from './time.ts'

const tuning = phobosSunTuning
const lastMission = missions.find((def) => def.ending)?.id
type Sky = Pick<Campaign, 'missions' | 'absSeconds'>

function missionState(campaign: Pick<Campaign, 'missions'>): MissionState | undefined {
  return campaign.missions.find((state) => state.id === tuning.mission)
}

/** The crossing the mission on the board is for: the first one after it opened. Null when it is not open, or filmed. */
export function crossingToFilm(campaign: Pick<Campaign, 'missions'>): SunCrossing | null {
  const state = missionState(campaign)
  return state && takesShots(state) && state.availableAt != null ? nextCrossing(state.availableAt) : null
}

/** What the shutter needs of it (ShutterContext.phobos), or undefined when there is nothing to film. */
export function phobosSubject(campaign: Sky & Pick<Campaign, 'storms'>): ShutterContext['phobos'] {
  if (!crossingToFilm(campaign)) return undefined
  const { sun } = phobosFromSun(campaign.absSeconds)
  return { sun, on: phobosOnSun(campaign.absSeconds), dusty: stormAt(campaign.storms, campaign.absSeconds)?.phase === 'overhead' }
}

/**
 * The clock rate to make for while Ginny is awake: slow through a crossing on the board, so it
 * lasts about 20 real seconds. Filmed, it stays slow to the end: the rest is worth watching.
 */
export function wakingClockRate(campaign: Sky): number {
  const state = missionState(campaign)
  if (!state || state.availableAt == null || state.status === 'locked' || state.status === 'expired') return timeTuning.clockRate
  return crossingRate(nextCrossing(state.availableAt), campaign.absSeconds)
}

/** "Phobos will cross the sun at 12:31.": the find's words with the time put in. */
export function crossingNews(text: string, campaign: Pick<Campaign, 'missions'>): string {
  const crossing = crossingToFilm(campaign)
  return crossing ? text.replace('{time}', crossingTime(crossing)) : text
}

/** The local time Phobos is on the disc. */
export function crossingTime(crossing: SunCrossing): string {
  return formatLocalTime(clockAt(crossing.on.start, timeTuning))
}

/**
 * Locked, far enough along, and with no dust storm in the sky or on its way: the mission may open
 * for a crossing. Not once the last mission is on the board, as with storms.
 */
function mayOpen(campaign: Pick<Campaign, 'missions' | 'rover' | 'storms'>): boolean {
  const event = conditionEvents.find((item) => item.when === 'phobos-crossing')
  if (campaign.missions.some((state) => state.id === lastMission && state.status !== 'locked')) return false
  return event != null && campaign.rover.stop >= event.minStop && missionState(campaign)?.status === 'locked' && campaign.storms?.at == null
}

/** A good crossing is coming up, near enough to open the mission for and not too near to get ready for. */
export function crossingDue(campaign: Sky & Pick<Campaign, 'rover' | 'storms'>): boolean {
  if (!mayOpen(campaign)) return false
  const wait = (nextCrossing(campaign.absSeconds)?.start ?? Infinity) - campaign.absSeconds
  return wait <= tuning.lead && wait >= tuning.minLead
}

/**
 * A crossing, or an evening with Earth in it, went by without its picture: the mission is locked
 * again and its find forgotten, so it comes back for a later one. The same campaign when nothing was missed.
 */
export function forgetMissed(campaign: Campaign, { mission, find }: { mission: string; find: string }): Campaign {
  if (campaign.missions.find((state) => state.id === mission)?.status !== 'expired') return campaign
  const message = `find-${find}`
  return {
    ...campaign,
    finds: campaign.finds.filter((id) => id !== find),
    seen: campaign.seen.filter((id) => id !== mission),
    // The old announcement stays in the log, and makes room for the next.
    messages: campaign.messages.map((item) => (item.id === message ? { ...item, id: `${message}-${Math.round(item.at)}`, read: true } : item)),
    missions: campaign.missions.map((state) => (state.id === mission ? { id: state.id, status: 'locked', taken: [], availableAt: null } : state)),
  }
}

/** Game seconds from `campaign` to when a sleep has to end for the crossing on the board, or null. 0: no sleep now. */
export function crossingWakeSeconds(campaign: Sky): number | null {
  const crossing = crossingToFilm(campaign)
  if (!crossing || campaign.absSeconds >= crossing.end) return null
  const wait = crossing.start - tuning.wakeLead - campaign.absSeconds
  // Within a second is there: a sleep must not creep toward it in ever smaller steps.
  return wait < 1 ? 0 : wait
}

/**
 * How far a sleep may run in one go: to the wake before a crossing on the board, or to when the
 * mission could open for the next one. Infinity when neither is ahead.
 */
export function sleepReach(campaign: Sky & Pick<Campaign, 'rover' | 'storms'>): number {
  const wake = crossingWakeSeconds(campaign)
  if (wake != null) return wake
  if (!mayOpen(campaign)) return Infinity
  const opens = (nextCrossing(campaign.absSeconds)?.start ?? Infinity) - tuning.lead - campaign.absSeconds
  return opens > 0 ? opens + 1 : Infinity
}

