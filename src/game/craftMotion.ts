/**
 * Ginny's small motions, as plain numbers: how the rotors run down, bend and lean, how much
 * of her weight is on her legs, and how she shakes as the rotors pass through their rough
 * patch. The scene poses the model from these (src/scene/ginnyMotion.ts).
 */
import { droneVisual, flightTuning } from '../config/tuning.ts'
import { smooth } from './motion.ts'

const tuning = droneVisual.motion

/**
 * How fast the drawn rotors turn, 0..1. They follow the flight model up at once, but coast
 * down on their own weight, so cutting the power does not stop them dead.
 */
export function rotorCoast(shown: number, speed: number, dt: number): number {
  const { drag, friction } = tuning.coast
  return Math.max(speed, shown - (shown * drag + friction) * Math.max(0, dt), 0)
}

/** Share of her weight the rotors carry at this speed, 0..1. */
export function liftShare(rotorSpeed: number): number {
  return Math.min(1, rotorSpeed * rotorSpeed * flightTuning.thrustToWeight)
}

/**
 * How far the blade tips are bent up (plus) or hang down, metres: they droop at rest,
 * straighten as spinning pulls them out, and cone upward with the lift.
 */
export function bladeBend(rotorSpeed: number): number {
  const { droop, cone } = tuning.blades
  // Spinning stiffens a blade with the square of the speed.
  const slack = 1 / (1 + (rotorSpeed / 0.18) ** 2)
  return cone * rotorSpeed * rotorSpeed - droop * slack
}

/** How hard the airframe shakes, 0..1: most as the rotors run through its resonance, a trace at speed. */
export function rotorShake(rotorSpeed: number): number {
  const { at, width, trace } = tuning.shake
  if (rotorSpeed <= 0) return 0
  return Math.exp(-(((rotorSpeed - at) / width) ** 2)) + trace * rotorSpeed
}

/** How much of a blur the spinning blades have become, 0 at rest to 1. */
export function rotorBlur(rotorSpeed: number): number {
  const { from, to } = tuning.blur
  return smooth((rotorSpeed - from) / (to - from))
}

/** How solid the blades themselves still look, 1 at rest, down to `bladeSolid` in the blur. */
export function bladeSolid(rotorSpeed: number): number {
  return 1 - (1 - tuning.blur.bladeSolid) * rotorBlur(rotorSpeed)
}

/** The turn at the hip that lets the foot stay down while the body moves by `rise` metres. `reach` is how far out the foot is from the hip. */
export function legSwing(rise: number, reach: number): number {
  return Math.asin(Math.max(-0.5, Math.min(0.5, rise / Math.max(reach, 1e-3))))
}
