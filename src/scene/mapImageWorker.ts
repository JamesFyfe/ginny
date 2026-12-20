/** Builds the pop-up map's terrain picture off the main thread. See game/mapImage.ts. */
import { exploreTuning, mapImageTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { buildMapImage } from '../game/mapImage.ts'

self.onmessage = () => {
  const image = buildMapImage(terrainTuning, exploreTuning.bounds, mapImageTuning.metresPerPixel, mapImageTuning.shade)
  self.postMessage(image, { transfer: [image.rgba.buffer] })
}
