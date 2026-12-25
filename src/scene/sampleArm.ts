/**
 * Ginny's sample arm: a telescoping rod stowed inside her body behind a small knob.
 * F at a sample site (landed, or hovering low) slides it out to the ground and back;
 * Drone.tsx poses it from sampleArmReach each frame.
 */

/** Seconds to slide out, to hold on the ground while the tool works, and to fold back. */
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

/** How far through its work on the ground the tool is, 0..1; 0 on the way out, 1 on the way back. */
export function sampleArmWork(at = now()): number {
  if (startedAt == null) return 0
  return Math.min(1, Math.max(0, (at - startedAt - sampleArmTiming.out) / sampleArmTiming.hold))
}

function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}
