/**
 * How close a landing counts as a visit, and the waits the board can offer.
 * Weather and dust stay at 1 until storms and panel cleaning exist.
 */

import { timeTuning } from './time.ts'

export const campaignTuning = {
  /** Horizontal metres. The pad sits about 4 m from the rover, so this includes a landing beside it. */
  roverRadius: 8,
  weather: 1,
  panel: 1,
  waitHourSeconds: 3600,
  /** Sleep-until-charged will not skip more than two sols. */
  maxWaitSeconds: timeTuning.solSeconds * 2,
  /** Close enough to call the pack full. The taper never needs the last sliver. */
  chargedFraction: 0.995,
} as const
