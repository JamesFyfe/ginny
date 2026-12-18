import { depositById } from '../config/deposits.ts'
import { createCampaign, handOverNow, takeSampleNow, waitSeconds, type Campaign } from '../game/campaign.ts'

/** A new campaign: Check on Percy is on the board from the start. */
export function hoppedCampaign(): Campaign {
  return createCampaign()
}

/**
 * Lands at deposit `id`, samples it (F), flies home to Percy, hands the sample over
 * (F on its pad, radio path `beside` metres) and waits for the analysis. Returns the campaign
 * unchanged if the sample could not be taken or handed over; the caller checks.
 */
export function collectDeposit(campaign: Campaign, id: string, beside = 4): Campaign {
  const deposit = depositById(id)
  if (!deposit) throw new Error(`No deposit ${id}`)
  const ctx = { x: deposit.x + 0.5, z: deposit.z, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover: { x: 0, z: 0 } }
  const taken = takeSampleNow(campaign, ctx)
  if (taken.carried.length === campaign.carried.length) return campaign
  let next = handOverNow(taken, true, true)
  for (let hour = 0; hour < 6 && next.analyses.length > 0; hour += 1) next = waitSeconds(next, 3600, beside)
  return next
}
