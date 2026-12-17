import { createCampaign, type Campaign } from '../game/campaign.ts'

/** A new campaign: Check on Percy is on the board from the start. */
export function hoppedCampaign(): Campaign {
  return createCampaign()
}
