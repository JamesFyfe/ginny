import type { Campaign } from './campaign.ts'
import { missionById, missions, type MissionDef, type MissionState } from './mission.ts'

export type LoggedMission = { def: MissionDef; state: MissionState }

/** Finished and expired missions, the latest to come up first. */
export function loggedMissions(campaign: Pick<Campaign, 'missions'>): LoggedMission[] {
  return campaign.missions
    .flatMap((state): LoggedMission[] => {
      const def = state.status === 'complete' || state.status === 'expired' ? missionById(missions, state.id) : undefined
      return def ? [{ def, state }] : []
    })
    .reverse()
    .sort((a, b) => (b.state.availableAt ?? 0) - (a.state.availableAt ?? 0))
}
