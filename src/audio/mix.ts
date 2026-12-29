import { soundTuning, type SoundTuning } from '../config/sound.ts'
import { toneClarity } from '../game/tone.ts'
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
    // The buzz swells a little as the motors work harder.
    hum: tuning.hum * speed * speed * (0.8 + 0.2 * load) * near,
    // Power climbs with the cube of rotor speed; the chop follows the load.
    chop: tuning.chop * (0.35 * speed * speed + 0.65 * load) * near,
    whineHz: tuning.whineHz * Math.max(speed, 0.04),
    // The whine is thin and only carries a short way.
    whine: tuning.whine * speed * near * near,
  }
}

export type WindMix = { gain: number; hz: number }

/** How strong the wind is for sound, 0..1, from its speed, m/s, and how much of it reaches the craft (0..1). */
export function windStrength(speed: number, felt: number, tuning: SoundTuning['wind'] = soundTuning.wind): number {
  return clamp((Math.max(0, speed) * clamp(felt, 0, 1)) / tuning.strongSpeed, 0, 1)
}

/**
 * A gust's swell, 0..1, at `t` seconds into a gust `length` seconds long: rises over
 * the first third, fades over the rest, smooth at both ends. 0 outside the gust.
 */
export function gustEnvelope(t: number, length: number): number {
  if (!(length > 0) || t <= 0 || t >= length) return 0
  const peakAt = length / 3
  const x = t < peakAt ? t / peakAt : 1 - (t - peakAt) / (length - peakAt)
  return x * x * (3 - 2 * x)
}

/** Seconds to the next gust for a wind strength 0..1 and a random 0..1. */
export function gustGap(strength: number, random: number, tuning: SoundTuning['wind'] = soundTuning.wind): number {
  const s = clamp(strength, 0, 1)
  const mean = tuning.gapSeconds.calm + (tuning.gapSeconds.strong - tuning.gapSeconds.calm) * s
  return mean * (0.6 + 0.8 * clamp(random, 0, 1))
}

/** Wind voice from wind strength (0..1, see windStrength) and the current gust swell (0..1). Silent between gusts. */
export function windMix(strength: number, gust: number, tuning: SoundTuning['wind'] = soundTuning.wind): WindMix {
  const s = clamp(strength, 0, 1)
  const g = clamp(gust, 0, 1)
  return {
    gain: tuning.gain * g * (0.35 + 0.65 * s),
    hz: tuning.calmHz + (tuning.strongHz - tuning.calmHz) * (0.5 * s + 0.5 * g),
  }
}

/** The wind voice inside a dust storm: `strength` 0..1 over the gusts of the breeze, `swell` -1..1 the storm's own. */
export function stormMix(breeze: WindMix, strength: number, swell: number, tuning: SoundTuning['wind'] = soundTuning.wind): WindMix {
  const s = clamp(strength, 0, 1)
  if (s <= 0) return breeze
  const g = clamp(swell, -1, 1)
  return {
    gain: Math.max(breeze.gain, tuning.stormGain * s * (1 + tuning.stormSwing * g)),
    hz: breeze.hz + (tuning.stormHz * (1 + 0.35 * g) - breeze.hz) * s,
  }
}

export type DevilMix = { level: number; hz: number; pan: number }

/**
 * The dust devil's roar from the metres to its column, its `strength` as it builds up and
 * breaks up (0..1), and how far to the right of the view it is (-1..1).
 */
export function devilMix(metres: number, strength: number, right: number, tuning: SoundTuning['devil'] = soundTuning.devil): DevilMix {
  const away = clamp((metres - tuning.near) / (tuning.reach - tuning.near), 0, 1)
  const close = (1 - away) ** tuning.falloff
  return {
    level: tuning.gain * close * clamp(strength, 0, 1),
    hz: tuning.farHz * (tuning.nearHz / tuning.farHz) ** close,
    // Close by it is all round her.
    pan: 0.7 * clamp(right, -1, 1) * Math.min(1, Math.max(0, metres) / 25),
  }
}

export type ArmMix = { level: number; hz: number }

/**
 * Percy's arm servos from how fast its busiest joint turns, rad/s, and the
 * listener's distance from the rover. Silent when the arm is still.
 */
export function armMix(jointSpeed: number, distance: number, tuning: SoundTuning['rover'] = soundTuning.rover): ArmMix {
  const motion = clamp(Math.max(0, jointSpeed) / tuning.armFullSpeed, 0, 1)
  const heard = clamp((jointSpeed - tuning.armQuietBelow) / (tuning.armFullSpeed - tuning.armQuietBelow), 0, 1)
  const near = distanceGain(distance, tuning.refDistance)
  return {
    // Only real moves whirr: fine creeping stays quiet, so the arm never drones.
    level: heard < 0.02 ? 0 : tuning.arm * heard * near,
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

/** The winch motor from the line's speed, m/s (winding in is negative), and whether it lifts a load. Silent when still. */
export function winchMix(lineSpeed: number, loaded: boolean, distance: number, tuning: SoundTuning['winch'] = soundTuning.winch): ArmMix {
  const speed = clamp(Math.abs(lineSpeed) / tuning.fullSpeed, 0, 1)
  const strain = loaded && lineSpeed < 0 ? tuning.strain : 0
  return {
    level: speed < 0.04 ? 0 : tuning.level * Math.sqrt(speed) * (1 + strain) * distanceGain(distance, tuning.refDistance),
    hz: (tuning.lowHz + (tuning.highHz - tuning.lowHz) * speed) * (1 - strain),
  }
}

export type ToneMix = {
  /** The note's level, already on the beat. */
  note: number
  /** The static that comes and goes with it. */
  static: number
  /** -1 left .. 1 right. */
  pan: number
}

/**
 * The tone on the radio from what is `heard` (tone.ts toneHeard), the signal's own
 * `strength` there (how clean it is), how far right of the view it lies, degrees, the
 * beat (0..1), and the real seconds Ginny has sat with it.
 */
export function toneMix(
  heard: number,
  strength: number,
  offDeg: number,
  pulse: number,
  parkedSeconds: number,
  tuning: SoundTuning['tone'] = soundTuning.tone,
): ToneMix {
  if (!(heard > 0)) return { note: 0, static: 0, pan: 0 }
  const clean = toneClarity(strength)
  const settle = clamp((parkedSeconds - tuning.settleAfter) / tuning.settleOver, 0, 1)
  // Loudness by the square root, so a faint signal is faint and not silent.
  const level = Math.sqrt(clamp(heard, 0, 1)) * (1 - (1 - tuning.settled) * settle)
  return {
    note: tuning.level * level * (0.6 + 0.4 * clean) * pulse,
    static: tuning.static * level * (1 - clean) * (0.3 + 0.7 * pulse),
    pan: 0.8 * Math.sin((offDeg * Math.PI) / 180),
  }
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
