import { laserTuning } from '../config/laser.ts'

type Tuning = typeof laserTuning

/** How strongly the landing laser shines, 0..1: only in the air, slow, and close over the spot she would land on, `below` metres down. */
export function laserShine(
  craft: { airborne: boolean; crashed: boolean; below: number; speed: number },
  tuning: Pick<Tuning, 'height' | 'speed'> = laserTuning,
): number {
  if (!craft.airborne || craft.crashed) return 0
  return fade(craft.below, tuning.height) * fade(craft.speed, tuning.speed)
}

function fade(value: number, { full, none }: { full: number; none: number }): number {
  const share = Math.min(1, Math.max(0, (none - value) / (none - full)))
  return share * share * (3 - 2 * share)
}
