/**
 * The mission to photograph Earth (docs/missions.md, "A picture of home"): when it opens, when a
 * missed one comes back, and when a sleep ends for it. campaign.ts calls these.
 */
import { earthPhotoTuning } from '../config/earthPhoto.ts'
import { timeTuning } from '../config/time.ts'
import { conditionEvents } from '../config/urgent.ts'
import type { Campaign } from './campaign.ts'
import { earthDirection, earthUp, nextEarthEvening, type EarthEvening } from './earthSky.ts'
import { isOpen, missionById, missions, takesShots, type MissionState, type ShutterContext } from './mission.ts'
import { clockAt, formatLocalTime } from './time.ts'

const tuning = earthPhotoTuning
const event = conditionEvents.find((item) => item.when === 'earth-evening')
const lastMission = missions.find((def) => def.ending)?.id
type Sky = Pick<Campaign, 'missions' | 'absSeconds'>

const stateOf = (campaign: Pick<Campaign, 'missions'>, id: string): MissionState | undefined => campaign.missions.find((state) => state.id === id)

/** The evening the mission on the board is for, or null when it is not open, or the picture is in. */
export function earthToShoot(campaign: Pick<Campaign, 'missions'>): EarthEvening | null {
  const state = stateOf(campaign, tuning.mission)
  return state && takesShots(state) && state.availableAt != null ? nextEarthEvening(state.availableAt) : null
}

/** What the shutter needs of it (ShutterContext.earth), or undefined when there is no picture to take. */
export function earthSubject(campaign: Sky): ShutterContext['earth'] {
  if (!earthToShoot(campaign)) return undefined
  return { direction: earthDirection(campaign.absSeconds), up: earthUp(campaign.absSeconds) }
}

/** The local time Earth shows. */
export function earthTime(evening: EarthEvening): string {
  return formatLocalTime(clockAt(evening.start, timeTuning))
}

/** The find's words with the time put in. */
export function earthNews(text: string, campaign: Pick<Campaign, 'missions'>): string {
  const evening = earthToShoot(campaign)
  return evening ? text.replace('{time}', earthTime(evening)) : text
}

/**
 * Locked, far enough along, no dust storm about, and no rescue or fleeting event to see to first.
 * Not once the last mission is on the board, as with storms.
 */
function mayOpen(campaign: Pick<Campaign, 'missions' | 'rover' | 'storms'>): boolean {
  if (!event || campaign.rover.stop < event.minStop || campaign.storms?.at != null) return false
  if (stateOf(campaign, tuning.mission)?.status !== 'locked' || stateOf(campaign, tuning.after)?.status !== 'complete') return false
  return campaign.missions.every((state) => {
    if (state.id === lastMission) return state.status === 'locked'
    const urgent = missionById(missions, state.id)?.urgent
    return urgent == null || urgent === 'lasting' || !isOpen(state)
  })
}

/** Late in the day, with Earth soon up or up for a while yet: the mission may open. */
export function earthDue(campaign: Sky & Pick<Campaign, 'rover' | 'storms'>): boolean {
  if (!mayOpen(campaign)) return false
  const evening = nextEarthEvening(campaign.absSeconds)
  return evening != null && campaign.absSeconds >= evening.start - tuning.lead && campaign.absSeconds <= evening.end - tuning.minLeft
}

/** Game seconds until Earth shows for the mission on the board, 0 while it is up, or null with no picture to take. */
export function earthWakeSeconds(campaign: Sky): number | null {
  const evening = earthToShoot(campaign)
  if (!evening || campaign.absSeconds >= evening.end) return null
  const wait = evening.start - campaign.absSeconds
  // Within a second is there: a sleep must not creep toward it in ever smaller steps.
  return wait < 1 ? 0 : wait
}

/** How far a sleep may run in one go: to Earth showing, or to when the mission could open. Infinity when neither is ahead. */
export function earthSleepReach(campaign: Sky & Pick<Campaign, 'rover' | 'storms'>): number {
  const wake = earthWakeSeconds(campaign)
  if (wake != null) return wake
  if (!mayOpen(campaign)) return Infinity
  const opens = (nextEarthEvening(campaign.absSeconds)?.start ?? Infinity) - tuning.lead - campaign.absSeconds
  return opens > 0 ? opens + 1 : Infinity
}
