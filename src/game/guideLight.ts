import { guideLightTuning } from '../config/guideLight.ts'
import { cameraTuning } from '../config/tuning.ts'

type Tuning = typeof guideLightTuning

/** How strongly the guide light shines, 0..1: up only in the air, low down and slow. */
export function guideShine(
  craft: { airborne: boolean; crashed: boolean; agl: number; speed: number },
  tuning: Pick<Tuning, 'height' | 'speed'> = guideLightTuning,
): number {
  if (!craft.airborne || craft.crashed) return 0
  return fade(craft.agl, tuning.height) * fade(craft.speed, tuning.speed)
}

/** The circle's radius on a surface this far below her feet, metres. */
export function guideRadius(below: number, tuning: Pick<Tuning, 'footprint' | 'spread'> = guideLightTuning): number {
  return tuning.footprint + Math.max(0, below) * tuning.spread
}

/**
 * How much of Ginny's height the chase camera makes room for as she comes in to land, metres
 * (cameraTuning.landing*). `shine` is guideShine, `below` how far down the pad or the ground is, `speed`
 * and `climb` hers across the ground and up, and `lookPitch` the orbit's pitch, below zero looking up.
 */
export function landingRoom(shine: number, below: number, { speed, climb }: { speed: number; climb: number }, lookPitch: number): number {
  const lookingUp = Math.min(1, Math.max(0, -lookPitch / cameraTuning.landingLookUp))
  const landing = fade(below, cameraTuning.landingHeight) * fade(speed, cameraTuning.landingSpeed) * fade(climb, cameraTuning.landingClimb)
  return shine * landing * (1 - lookingUp) * Math.min(cameraTuning.landingMost, Math.max(0, below))
}

function fade(value: number, { full, none }: { full: number; none: number }): number {
  const share = Math.min(1, Math.max(0, (none - value) / (none - full)))
  return share * share * (3 - 2 * share)
}
