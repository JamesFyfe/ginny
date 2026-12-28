import { laserTuning } from '../config/laser.ts'
import { cameraTuning } from '../config/tuning.ts'

type Tuning = typeof laserTuning

/** How strongly the landing laser shines, 0..1: only in the air, slow, and close over the spot she would land on, `below` metres down. */
export function laserShine(
  craft: { airborne: boolean; crashed: boolean; below: number; speed: number },
  tuning: Pick<Tuning, 'height' | 'speed'> = laserTuning,
): number {
  if (!craft.airborne || craft.crashed) return 0
  return fade(craft.below, tuning.height) * fade(craft.speed, tuning.speed)
}

/**
 * How much of Ginny's height the chase camera makes room for as she comes in to land, metres
 * (cameraTuning.landing*). `flying` is in the air and in one piece, `below` how far down the pad or the ground is, `speed`
 * and `climb` hers across the ground and up, and `lookPitch` the orbit's pitch, below zero looking up.
 */
export function landingRoom(flying: boolean, below: number, { speed, climb }: { speed: number; climb: number }, lookPitch: number): number {
  if (!flying) return 0
  const lookingUp = Math.min(1, Math.max(0, -lookPitch / cameraTuning.landingLookUp))
  const landing = fade(below, cameraTuning.landingHeight) * fade(speed, cameraTuning.landingSpeed) * fade(climb, cameraTuning.landingClimb)
  return landing * (1 - lookingUp) * Math.min(cameraTuning.landingMost, Math.max(0, below))
}

function fade(value: number, { full, none }: { full: number; none: number }): number {
  const share = Math.min(1, Math.max(0, (none - value) / (none - full)))
  return share * share * (3 - 2 * share)
}
