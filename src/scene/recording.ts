import { create } from 'zustand'
import { videoTuning } from '../config/video.ts'
import type { Campaign } from '../game/campaign.ts'
import { takeOver } from '../game/video.ts'
import { openWork } from '../game/work.ts'
import { play } from '../audio/engine.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGallery, type PhotoMeta } from '../state/gallery.ts'
import { canvasToJpeg, copyCanvas, currentExposure, darken, photoTuning } from './photo.ts'

/**
 * The onboard camera's recording: the REC light, the clock on it, and the clip for the gallery.
 *
 * The clip is made from the picture already on screen: right after the frame is drawn the canvas
 * is copied, small, into a plain one (ClipRecorder.tsx), and the browser's MediaRecorder encodes
 * that in the background. Nothing is rendered twice, and it works the same with WebGPU and WebGL.
 * The mission's step is judged by the rules (src/game/video.ts), so it counts with or without a
 * clip: where a browser cannot record, the gallery keeps a still.
 */
export const useRecording = create<{ on: boolean; seconds: number }>(() => ({ on: false, seconds: 0 }))

/** One take on its way to the gallery. */
type Take = {
  meta: PhotoMeta
  seconds: number
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  /** Seconds until the next picture is due. */
  due: number
  /** The picture that stands for the clip: the first, then the one that finished a mission's step. */
  poster: HTMLCanvasElement | null
  posterDue: boolean
  recorder: MediaRecorder | null
  chunks: Blob[]
  bytes: number
  failed: boolean
}

let take: Take | null = null

export function recordingNow(): boolean {
  return useRecording.getState().on
}

/** The first type of clip this browser can record, or null when it can record none. */
export function clipType(supported: ((type: string) => boolean) | undefined = recorderSupport()): string | null {
  return supported ? (videoTuning.types.find((type) => supported(type)) ?? null) : null
}

function recorderSupport(): ((type: string) => boolean) | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return undefined
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return undefined
  return (type) => MediaRecorder.isTypeSupported(type)
}

/** The clip's size for a view of this shape: videoTuning.width across, both sides even, as the encoders want. */
export function clipSize(width: number, height: number): { width: number; height: number } {
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2)
  const scale = Math.min(1, videoTuning.width / Math.max(width, height, 1))
  return { width: even(width * scale), height: even(height * scale) }
}

export function startRecording(meta: PhotoMeta) {
  if (recordingNow()) return
  play('recordStart')
  useRecording.setState({ on: true, seconds: 0 })
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { alpha: false })
  if (context) {
    take = { meta, seconds: 0, canvas, context, due: 0, poster: null, posterDue: true, recorder: null, chunks: [], bytes: 0, failed: false }
  }
}

/** Stops the take, if one runs, and sends it to the gallery. `quiet`: with no sound, when something else ended it. */
export function stopRecording(quiet = false) {
  if (!recordingNow()) return
  useRecording.setState({ on: false })
  if (!quiet) play('recordStop')
  const done = take
  take = null
  if (!done) return
  const { recorder } = done
  if (!recorder || recorder.state === 'inactive') {
    void keep(done)
    return
  }
  recorder.onstop = () => {
    for (const track of recorder.stream.getTracks()) track.stop()
    void keep(done)
  }
  recorder.stop()
}

/** One frame of `dt` real seconds: the clock on the REC light, and the longest take. */
export function stepRecording(dt: number) {
  if (!recordingNow()) return
  const seconds = useRecording.getState().seconds + dt
  useRecording.setState({ seconds })
  if (take) take.seconds = seconds
  if (takeOver(seconds)) stopRecording()
}

/** Names the clip after the mission step it has just finished, if it has, and takes its poster then. */
export function creditClip(before: Campaign, after: Campaign) {
  if (!take || before.missions === after.missions) return
  for (const { def, index, shot } of openWork(before, 'film')) {
    if (!after.missions.find((state) => state.id === def.id)?.taken.includes(index)) continue
    take.meta = { ...take.meta, mission: def.title, shot: shot.label }
    take.posterDue = true
  }
}

/** Copies the picture just drawn into the clip, at the clip's own pace. Call in the frame that drew it. */
export function filmFrame(source: HTMLCanvasElement, dt: number) {
  if (!take || !source.width || !source.height) return
  take.due -= dt
  if (take.due > 0 && !take.posterDue) return
  take.due = Math.max(0, take.due + 1 / videoTuning.fps)
  const { canvas, context } = take
  if (!take.recorder && !take.failed) {
    // The size is fixed for the take: a window resized meanwhile is squeezed into it.
    Object.assign(canvas, clipSize(source.width, source.height))
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  darken(context, canvas.width, canvas.height, currentExposure())
  if (!take.recorder && !take.failed) begin(take)
  if (!take.posterDue) return
  take.poster = copyCanvas(canvas, canvas.width)
  take.posterDue = false
}

/** Starts the browser's recorder on the take's canvas. Whatever goes wrong only costs the clip. */
function begin(on: Take) {
  const type = clipType()
  if (!type) {
    on.failed = true
    return
  }
  try {
    const recorder = new MediaRecorder(on.canvas.captureStream(videoTuning.fps), { mimeType: type, videoBitsPerSecond: videoTuning.bitsPerSecond })
    recorder.ondataavailable = ({ data }) => {
      on.bytes += data.size
      if (on.bytes > videoTuning.maxBytes) {
        on.failed = true
        on.chunks = []
      } else if (!on.failed) on.chunks.push(data)
    }
    recorder.onerror = () => {
      on.failed = true
    }
    // In pieces, so a clip that grows too big is noticed on the way.
    recorder.start(1000)
    on.recorder = recorder
  } catch {
    on.failed = true
  }
}

async function keep(done: Take) {
  if (!done.poster) return
  const [still, thumb] = await Promise.all([canvasToJpeg(done.poster), canvasToJpeg(copyCanvas(done.poster, photoTuning.thumbWidth))])
  if (!still || !thumb) return
  const type = done.recorder?.mimeType || done.chunks[0]?.type
  const clip = !done.failed && done.bytes > 0 && type ? new Blob(done.chunks, { type }) : null
  const kept = await useGallery
    .getState()
    .add(clip ? { ...done.meta, clip: { type: clip.type, seconds: Math.round(done.seconds) } } : done.meta, clip ?? still, thumb, still)
  if (clip && !kept) useCampaign.getState().notify('No room for the clip in the browser. The gallery kept a still.')
}
