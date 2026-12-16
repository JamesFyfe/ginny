import { soundTuning, type SoundTuning } from '../config/sound.ts'
import { clamp } from '../game/vec.ts'

/**
 * How the game state maps to sound levels. Pure, so it can be tested; the
 * engine in engine.ts only turns these numbers into Web Audio parameters.
 */

/** Level falloff with distance: 1 at `ref` metres, halving roughly as distance doubles. */
export function distanceGain(distance: number, ref: number): number {
  const d = Math.max(0, distance)
  return ref / Math.max(ref, d)
}

export type RotorMix = {
  /** Blade-pass frequency, Hz. */
  hz: number
  hum: number
  chop: number
  whineHz: number
  whine: number
}

/**
 * Rotor voice from rotor speed (0..1), power fraction (0..1 of full power)
 * and the listener's distance from the craft.
 */
export function rotorMix(
  rotorSpeed: number,
  powerFraction: number,
  distance: number,
  tuning: SoundTuning['rotor'] = soundTuning.rotor,
): RotorMix {
  const speed = clamp(rotorSpeed, 0, 1)
  const load = clamp(powerFraction, 0, 1)
  const near = distanceGain(distance, tuning.refDistance)
  return {
    hz: tuning.bladeHz * Math.max(speed, 0.04),
    hum: tuning.hum * speed * speed * near,
    // Power climbs with the cube of rotor speed; the chop follows the load.
    chop: tuning.chop * (0.35 * speed * speed + 0.65 * load) * near,
    whineHz: tuning.whineHz * Math.max(speed, 0.04),
    // The whine is thin and only carries a short way.
    whine: tuning.whine * speed * near * near,
  }
}

export type WindMix = { gain: number; hz: number }

/** Wind voice from wind speed, m/s, and how much of it reaches the craft (0..1). */
export function windMix(speed: number, felt: number, tuning: SoundTuning['wind'] = soundTuning.wind): WindMix {
  const strength = clamp((Math.max(0, speed) * clamp(felt, 0, 1)) / tuning.strongSpeed, 0, 1)
  return {
    // A floor so the air never goes fully silent.
    gain: tuning.gain * (0.12 + 0.88 * strength * strength),
    hz: tuning.calmHz + (tuning.strongHz - tuning.calmHz) * strength,
  }
}

export type ArmMix = { level: number; hz: number }

/**
 * Percy's arm servos from how fast its busiest joint turns, rad/s, and the
 * listener's distance from the rover. Silent when the arm is still.
 */
export function armMix(jointSpeed: number, distance: number, tuning: SoundTuning['rover'] = soundTuning.rover): ArmMix {
  const motion = clamp(Math.max(0, jointSpeed) / tuning.armFullSpeed, 0, 1)
  const near = distanceGain(distance, tuning.refDistance)
  return {
    // A square root so slow, deliberate moves are still heard.
    level: motion < 0.02 ? 0 : tuning.arm * Math.sqrt(motion) * near,
    hz: tuning.armLowHz + (tuning.armHighHz - tuning.armLowHz) * motion,
  }
}

/** Percy's mast head servos from how fast the head turns, rad/s, and the listener's distance. Silent when still. */
export function mastMix(headSpeed: number, distance: number, tuning: SoundTuning['rover'] = soundTuning.rover): ArmMix {
  const motion = clamp((headSpeed - tuning.mastQuietBelow) / (tuning.mastFullSpeed - tuning.mastQuietBelow), 0, 1)
  const near = distanceGain(distance, tuning.refDistance)
  return {
    level: motion < 0.02 ? 0 : tuning.mast * Math.sqrt(motion) * near,
    hz: tuning.mastLowHz + (tuning.mastHighHz - tuning.mastLowHz) * motion,
  }
}

/** Percy's idle electronics hum: only heard close by, so it falls off faster than the other voices. */
export function roverHumLevel(distance: number, tuning: SoundTuning['rover'] = soundTuning.rover): number {
  const near = distanceGain(distance, tuning.refDistance)
  return tuning.hum * near * near
}

/** Thud strength 0..1 from the closing speed at touchdown, m/s. 0 means no thud. */
export function landingStrength(closingSpeed: number, tuning: SoundTuning['landing'] = soundTuning.landing): number {
  const speed = Math.abs(closingSpeed)
  if (speed < tuning.softSpeed) return 0
  return clamp(0.25 + (0.75 * (speed - tuning.softSpeed)) / (tuning.hardSpeed - tuning.softSpeed), 0, 1)
}

/**
 * How urgent a battery alert the drop from `before` to `after` deserves:
 * -1 for none, 0 for the highest threshold, rising for each lower one.
 * A drop past several thresholds at once sounds the most urgent.
 */
export function batteryAlert(
  before: number,
  after: number,
  thresholds: readonly number[] = soundTuning.batteryAlerts,
): number {
  const sorted = [...thresholds].sort((a, b) => a - b)
  for (let i = 0; i < sorted.length; i++) {
    if (before >= sorted[i] && after < sorted[i]) return sorted.length - 1 - i
  }
  return -1
}
