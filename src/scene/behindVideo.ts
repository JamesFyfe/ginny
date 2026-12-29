import type { WebGPURenderer } from 'three/webgpu'
import { landingTuning, landingVideo } from '../config/landing.ts'
import { useLoading } from '../state/loading.ts'
import { useLanding } from './landing.ts'
import { openingPlaying, openingSeconds } from './openingVideo.ts'

/**
 * Drawing while the opening scene's video covers the picture. Nothing on screen waits for a covered
 * picture, so nothing holds it to the graphics card's pace: the card fell further behind with each
 * one, and the cut froze for seconds while it caught up.
 */

/** Pictures the graphics card may have still to do before another is drawn. */
const mostUnfinished = 2

let unfinished = 0
let drew = true

/** Draws the picture with `render`, unless the video covers it and it can wait. */
export function drawBehindVideo(renderer: WebGPURenderer, render: () => void) {
  drew = !openingPlaying() || (unfinished < mostUnfinished && !standingBy())
  if (!drew) return
  render()
  if (!openingPlaying()) return
  const { device } = renderer.backend as unknown as { device?: GPUDevice }
  if (!device) return
  unfinished += 1
  const finished = () => {
    unfinished -= 1
  }
  device.queue.onSubmittedWorkDone().then(finished, finished)
}

/** The last frame was drawn, not left out. */
export function frameDrawn(): boolean {
  return drew
}

/** Ready, with nothing moving until the cut. The first pictures after a rest are slow, so it starts again a little before. */
function standingBy(): boolean {
  if (!useLoading.getState().open || useLanding.getState().phase !== 'waiting') return false
  return openingSeconds() < landingTuning.deploy - landingVideo.drawBefore
}
