/** Scatters rock chunks off the main thread. See game/rockChunks.ts. */
import { rockArea, rockAssets, rockStream } from '../config/rocks.ts'
import { rockKeepOuts } from '../config/keepOuts.ts'
import { terrainTuning } from '../config/tuning.ts'
import { packRocks, rockField, scatterRockChunk, type RockTier } from '../game/rockChunks.ts'

export type RockChunkRequest = { ix: number; iz: number; tier: RockTier }
export type RockChunkReply = RockChunkRequest & { rocks: Float64Array }

const field = rockField(terrainTuning, rockAssets, rockKeepOuts, rockArea)

// The app's lib is DOM, so `self` is typed as a window. Its postMessage takes the same transfer option.
self.onmessage = (event: MessageEvent<RockChunkRequest>) => {
  const { ix, iz, tier } = event.data
  const rocks = packRocks(scatterRockChunk(field, ix, iz, tier, rockStream.tiers[tier].roles).rocks)
  const reply: RockChunkReply = { ix, iz, tier, rocks }
  self.postMessage(reply, { transfer: [rocks.buffer] })
}
