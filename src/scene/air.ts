/**
 * The gust and the air right now, as the scene shows and feels them. No gusts while Ginny
 * sleeps: the clock runs so fast that a whole gusty spell would flash past. An install
 * plays at the normal clock, so it keeps them.
 */
import type { DevilAir } from '../game/dustDevil.ts'
import { gustAt, type Gust } from '../game/gusts.ts'
import { airAt, type Storm } from '../game/storm.ts'
import type { Wind } from '../game/wind.ts'
import { useCampaign } from '../state/campaign.ts'

export function gustNow(storm: Storm | null, devil: DevilAir | null = null): Gust | null {
  const { live, sleep } = useCampaign.getState()
  return sleep && sleep.goal !== 'install' ? null : gustAt(live.absSeconds, storm, devil)
}

export function airNow(storm: Storm | null, devil: DevilAir | null = null): Wind {
  return airAt(useCampaign.getState().live.absSeconds, storm, devil, gustNow(storm, devil))
}
