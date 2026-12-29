/**
 * The mission to photograph Earth (docs/missions.md, "A picture of home"): when it opens, which
 * wakes Ginny, and when a missed one comes back. campaign.ts calls these.
 */
import { earthPhotoTuning } from '../config/earthPhoto.ts'
import { conditionEvents } from '../config/urgent.ts'
import type { Campaign } from './campaign.ts'
import { earthDirection, earthUp, nextEarthEvening, type EarthEvening } from './earthSky.ts'
import { isOpen, missionById, missions, takesShots, type MissionState, type ShutterContext } from './mission.ts'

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

/** Earth is out, with time left to take the picture: the mission may open. */
export function earthDue(campaign: Sky & Pick<Campaign, 'rover' | 'storms'>): boolean {
  if (!mayOpen(campaign)) return false
  const evening = nextEarthEvening(campaign.absSeconds)
  return evening != null && campaign.absSeconds >= evening.start && campaign.absSeconds <= evening.end - tuning.minLeft
}

/** Earth is out and its picture is still to be taken: something to look at, not to sleep through. */
export function earthWaiting(campaign: Sky): boolean {
  return earthToShoot(campaign) != null && earthUp(campaign.absSeconds)
}

/** How far a sleep may run in one go: to when the mission could open, which wakes her. Infinity when that is not ahead. */
export function earthSleepReach(campaign: Sky & Pick<Campaign, 'rover' | 'storms'>): number {
  if (!mayOpen(campaign)) return Infinity
  const opens = (nextEarthEvening(campaign.absSeconds)?.start ?? Infinity) - campaign.absSeconds
  return opens > 0 ? opens + 1 : Infinity
}
