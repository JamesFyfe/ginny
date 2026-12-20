import { create } from 'zustand'
import { exploreTuning, mapImageTuning } from '../config/exploration.ts'
import { terrainTuning } from '../config/tuning.ts'
import { buildMapImage, lowQualityImage, type MapImage } from '../game/mapImage.ts'

/** The map's two pictures as canvases: explored (sharp) and unexplored (coarse, muted). */
export type MapCanvases = { sharp: HTMLCanvasElement; low: HTMLCanvasElement }

/** The pictures once built; null until then. */
export const useMapImages = create<{ images: MapCanvases | null }>(() => ({ images: null }))

let started = false

function toCanvas(image: MapImage): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.width, image.height), 0, 0)
  return canvas
}

function finish(image: MapImage) {
  const { lowFactor, lowSaturation, lowBrightness } = mapImageTuning
  const low = lowQualityImage(image, lowFactor, lowSaturation, lowBrightness)
  useMapImages.setState({ images: { sharp: toCanvas(image), low: toCanvas(low) } })
}

/** Build the pictures once, in a worker where there is one. Later calls do nothing. */
export function buildMapImages() {
  if (started || typeof document === 'undefined') return
  started = true
  if (typeof Worker === 'undefined') {
    finish(buildMapImage(terrainTuning, exploreTuning.bounds, mapImageTuning.metresPerPixel, mapImageTuning.shade))
    return
  }
  const worker = new Worker(new URL('./mapImageWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<MapImage>) => {
    worker.terminate()
    finish(event.data)
  }
  worker.postMessage(null)
}
