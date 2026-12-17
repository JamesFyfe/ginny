import { createCampaign, refreshMissions, type Campaign } from '../game/campaign.ts'

/** A new campaign with the test hop already flown, so Check on Percy is on the board. */
export function hoppedCampaign(): Campaign {
  const fresh = createCampaign()
  const missions = fresh.missions.map((mission) => (mission.id === 'test-hop' ? { ...mission, status: 'complete' as const } : mission))
  return refreshMissions({ ...fresh, missions })
}
