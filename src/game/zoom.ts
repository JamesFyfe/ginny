/**
 * The onboard camera's zoom (docs/missions.md, "Shot conditions"). 1× is the
 * stock 50° lens; the stock camera zooms to cameraTuning.zoomStockMax and Camera
 * II raises the top (`maxZoom`). Zooming narrows the picture, so the frame check
 * narrows with it, and stretches how far a picture or a tag still counts from.
 */
import { missionTuning } from '../config/campaign.ts'
import { cameraTuning } from '../config/tuning.ts'

/** Keeps a zoom between 1× and `max`. */
export function clampZoom(zoom: number, max: number): number {
  if (!Number.isFinite(zoom)) return 1
  return Math.min(Math.max(1, max), Math.max(1, zoom))
}

/** The zoom after `notches` wheel notches (negative zooms out). */
export function wheelZoom(zoom: number, notches: number, max: number): number {
  return clampZoom(zoom * cameraTuning.zoomWheelStep ** notches, max)
}

/** The zoom after holding a zoom key for `dt` seconds, `direction` +1 in, -1 out. */
export function heldZoom(zoom: number, direction: number, dt: number, max: number): number {
  return clampZoom(zoom * cameraTuning.zoomKeyRate ** (direction * dt), max)
}

/** Vertical field of view, degrees, of a `fovDeg` lens at `zoom`. */
export function zoomedFov(fovDeg: number, zoom: number): number {
  const half = (fovDeg * Math.PI) / 360
  return (Math.atan(Math.tan(half) / Math.max(1, zoom)) * 360) / Math.PI
}

/**
 * How much farther a framed picture (and an air photo's radius) counts from at
 * `zoom`: zoom ^ missionTuning.zoomReachExponent. 1 at 1×.
 */
export function zoomReachScale(zoom: number): number {
  return Math.max(1, zoom) ** missionTuning.zoomReachExponent
}

/**
 * An angle off the view axis as it looks on screen at `zoom`, in 1× terms: the
 * frame rules are written for the 1× lens, and zooming spreads everything out.
 */
export function zoomedOffAxis(angle: number, zoom: number): number {
  if (angle >= Math.PI / 2) return angle
  return Math.atan(Math.tan(angle) * Math.max(1, zoom))
}
