/** Builds terrain chunk meshes off the main thread. See game/terrainChunks.ts. */
import { terrainTuning } from '../config/tuning.ts'
import { cutLedges } from '../game/strataMesh.ts'
import { buildChunk, chunkTransfer } from '../game/terrainChunks.ts'

export type ChunkRequest = { ix: number; iz: number; lod: number }

// The app's lib is DOM, so `self` is typed as a window. Its postMessage takes the same transfer option.
self.onmessage = (event: MessageEvent<ChunkRequest>) => {
  const { ix, iz, lod } = event.data
  const chunk = cutLedges(buildChunk(terrainTuning, ix, iz, lod), terrainTuning)
  self.postMessage(chunk, { transfer: chunkTransfer(chunk) })
}
