/**
 * Small pieces of machine motion shared by Ginny and Percy: a joint driven by a motor,
 * and a mass on a spring. Both are stepped in place, give the same motion at any frame
 * rate, and never allocate.
 */

/** 0..1 eased in and out. */
export function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** The share of the way to a target covered in `dt` when the gap closes at `rate`, 1/s. */
export function approach(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * Math.max(0, dt))
}

/** A motor-driven joint: where it is and how fast it turns. */
export type Servo = { at: number; speed: number }

/** Longest step a servo is worked out in, seconds, so a slow frame cannot overshoot. */
const servoStep = 1 / 120

/**
 * Turn a servo toward `goal`: it gathers speed at `accel`, never passes `maxSpeed`, and
 * brakes in time to stop on the goal.
 */
export function stepServo(servo: Servo, goal: number, maxSpeed: number, accel: number, dt: number) {
  let left = Math.max(0, dt)
  while (left > 1e-9) {
    const step = Math.min(left, servoStep)
    left -= step
    const gap = goal - servo.at
    if (Math.abs(gap) < 1e-5 && Math.abs(servo.speed) <= accel * step) {
      servo.at = goal
      servo.speed = 0
      return
    }
    // The fastest it may go and still stop on the goal, a step's travel in hand.
    const brake = Math.sqrt(2 * accel * Math.abs(gap) + (accel * step) ** 2 / 4) - (accel * step) / 2
    const want = Math.sign(gap) * Math.min(maxSpeed, brake, Math.abs(gap) / step)
    servo.speed += Math.max(-accel * step, Math.min(accel * step, want - servo.speed))
    servo.at += servo.speed * step
  }
}

/** A mass on a spring: how far it is from rest, and its speed. */
export type Spring = { at: number; speed: number }

/**
 * Let a spring swing toward `goal` for `dt`, by the exact solution, so the frame rate does
 * not matter. `rate` is how fast it swings, rad/s, and `damping` its share of critical
 * (under 1: it overshoots and settles). A knock is added to `speed` by the caller.
 */
export function stepSpring(spring: Spring, goal: number, rate: number, damping: number, dt: number) {
  if (!(dt > 0)) return
  const z = Math.min(0.999, damping)
  const swing = rate * Math.sqrt(1 - z * z)
  const fade = Math.exp(-z * rate * dt)
  const cos = Math.cos(swing * dt)
  const sin = Math.sin(swing * dt)
  const x = spring.at - goal
  const v = spring.speed
  const k = (v + z * rate * x) / swing
  spring.at = goal + fade * (x * cos + k * sin)
  spring.speed = fade * (v * cos - (z * rate * k + swing * x) * sin)
}
