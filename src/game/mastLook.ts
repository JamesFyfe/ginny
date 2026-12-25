/**
 * Where Percy's mast head looks, as plain rules: when Ginny is worth stopping to watch, the
 * step-and-settle of a picture mosaic, and the dip of the head that thanks her for a sample.
 */
import { roverMastTuning as tuning } from '../config/rover.ts'

/** What the head remembers about Ginny from frame to frame. */
export type GinnyWatch = {
  /** Watch her until this time, seconds, whatever else Percy is doing. */
  until: number
  landed: boolean
  distance: number
  /** How fast she is coming closer, m/s, smoothed. */
  closing: number
}

/**
 * Notes where Ginny is, and says whether Percy should be watching her come or go: for a
 * while after she lifts off nearby, and all the way in as she comes back to land.
 */
export function watchGinny(watch: GinnyWatch, now: { landed: boolean; distance: number; time: number; dt: number }): boolean {
  if (now.dt > 0) {
    const closing = (watch.distance - now.distance) / now.dt
    // A jump (a restart, or the first frame) is not a flight.
    const steady = Math.abs(closing) < 40 ? closing : 0
    watch.closing += (steady - watch.closing) * (1 - Math.exp(-3 * now.dt))
  }
  const { eventRange, liftoffSeconds, landingSeconds, closingSpeed } = tuning.attention
  if (now.distance < eventRange) {
    if (watch.landed && !now.landed) watch.until = now.time + liftoffSeconds
    else if (!now.landed && watch.closing > closingSpeed) watch.until = Math.max(watch.until, now.time + landingSeconds)
  }
  watch.landed = now.landed
  watch.distance = now.distance
  return now.distance < eventRange && now.time < watch.until
}

/**
 * Taking pictures round the rock it is working: the head watches the tool for a while, then
 * steps through a grid of frames, holding still for each. Which frame at `seconds`, or null
 * while it watches the tool.
 */
export function mosaicFrame(seconds: number): { x: number; z: number } | null {
  const { watchSeconds, frameSeconds, frames } = tuning.mosaic
  const at = seconds % (watchSeconds + frameSeconds * frames.length)
  return at < watchSeconds ? null : frames[Math.min(frames.length - 1, Math.floor((at - watchSeconds) / frameSeconds))]
}

/** How far the head is dipped, radians, `seconds` after it began to nod. */
export function nodAngle(seconds: number): number {
  const { angle, seconds: length } = tuning.nod
  if (seconds <= 0 || seconds >= length) return 0
  return angle * Math.sin((Math.PI * seconds) / length) ** 2
}
