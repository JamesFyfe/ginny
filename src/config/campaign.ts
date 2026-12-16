/**
 * How close a landing counts as a visit, the waits the board can offer, and panel dust.
 * Weather stays at 1 until storms exist.
 */

import { timeTuning } from './time.ts'

export const campaignTuning = {
  /** Horizontal metres. The pad sits about 4 m from the rover, so this includes a landing beside it. */
  roverRadius: 8,
  weather: 1,
  /** The sleep slider: steps and where it starts, seconds. Its top end is one sol. */
  sleepStepSeconds: 15 * 60,
  sleepDefaultSeconds: 60 * 60,
  /** Sleeping to send files will not skip more than two sols. */
  maxWaitSeconds: timeTuning.solSeconds * 2,
  /** Sleep-until-charged runs until the pack is full; this only guards a panel that can never fill it. */
  maxChargeSeconds: timeTuning.solSeconds * 5,
  /** Sleep-until-sunrise wakes this long after the sun is up, so the panel is already charging. Game seconds (30 Mars minutes). */
  sunriseExtraSeconds: timeTuning.solSeconds / 48,
  /** Close enough to call the pack full. The taper never needs the last sliver. */
  chargedFraction: 0.995,
  /**
   * The sleep fast-forward, in real seconds: a short sleep (shortGameSeconds of
   * game time) plays over shortSeconds, a full sol or more over maxSeconds, on a
   * square-root curve between, so Percy and the sun can be seen moving.
   * Never faster than minSeconds.
   */
  sleepAnimShortGameSeconds: 15 * 60,
  sleepAnimShortSeconds: 3,
  sleepAnimMaxSeconds: 12,
  sleepAnimMinSeconds: 1.5,
  /**
   * An upgrade install plays slower than a sleep, so the arm's work can be
   * watched: this many real seconds, plus perMinute for each install minute.
   */
  installAnimSeconds: 4,
  installAnimPerMinute: 0.8,
} as const

/**
 * Rotor wash near the ground lifts dust onto the solar panel.
 * Rate per second = perSecond · rotorSpeed² · (1 − agl / height) · (1 − dust),
 * so it is strongest spooled up on the ground and saturates as the panel coats.
 * A 30 s hover at 1.5 m adds about 0.13; a normal take-off and landing about 0.02–0.04.
 */
export const dustTuning = {
  /** Metres above ground where the wash stops reaching the panel. */
  height: 3,
  perSecond: 0.012,
  /** Panel output is 1 − panelLoss · dust: a fully coated panel gives 30%. */
  panelLoss: 0.7,
  /** Below this the HUD stays quiet about dust. */
  showAbove: 0.05,
  /**
   * Dust at which the panel art steps to its next texture: light, moderate, heavy, caked.
   * Below the first the panel shows clean.
   */
  levels: [0.05, 0.2, 0.4, 0.65],
} as const

/** Names for rover stops, for "offered at …" lines. Index is the stop number. */
export const stopNames = [
  'the pad',
  'Silt Flats',
  'the Knolls',
  'Quarry rim',
  'the Stillwater shore',
  'Kite Butte',
  'the canyon mouth',
  'the canyon head',
  'Sinter Terrace',
  'Umbra',
  'the foothills',
] as const

