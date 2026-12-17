/**
 * Ginny's sample arm: a small two-piece arm folded under her side. F at a sample
 * site (landed, or hovering low) swings it out to the ground and back; Drone.tsx
 * poses it from sampleArmReach each frame.
 */

/** Seconds to swing out, to hold on the ground while the tool works, and to fold back. */
export const sampleArmTiming = { out: 0.5, hold: 0.9, back: 0.6 } as const

let startedAt: number | null = null

function now(): number {
  return typeof performance === 'undefined' ? Date.now() / 1000 : performance.now() / 1000
}

/** A sample was taken: play the reach. */
export function startSampleArm(at = now()) {
  startedAt = at
}

/** How far out the arm is, 0 folded … 1 on the ground. */
export function sampleArmReach(at = now()): number {
  if (startedAt == null) return 0
  const { out, hold, back } = sampleArmTiming
  const t = at - startedAt
  if (t < 0 || t >= out + hold + back) {
    if (t >= out + hold + back) startedAt = null
    return 0
  }
  if (t < out) return ease(t / out)
  if (t < out + hold) return 1
  return ease(1 - (t - out - hold) / back)
}

function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/**
 * Two-bone reach in a plane: for bones `upper` and `fore` long, a target `distance`
 * off, the angle the upper bone turns off the line to the target and the elbow's
 * bend (0 straight). An out-of-reach target gets the arm held straight at it.
 */
export function twoBoneAngles(upper: number, fore: number, distance: number): { shoulder: number; elbow: number } {
  const d = Math.min(Math.max(distance, Math.abs(upper - fore) + 1e-4), upper + fore - 1e-4)
  const cosShoulder = (upper * upper + d * d - fore * fore) / (2 * upper * d)
  const cosElbow = (upper * upper + fore * fore - d * d) / (2 * upper * fore)
  return {
    shoulder: Math.acos(Math.min(1, Math.max(-1, cosShoulder))),
    elbow: Math.PI - Math.acos(Math.min(1, Math.max(-1, cosElbow))),
  }
}
