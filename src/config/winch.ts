/**
 * The winch and what hangs on it (src/game/winchLoad.ts, src/game/winch.ts). Lengths are
 * metres, times are real seconds, masses kilograms.
 */
import type { CargoKind } from '../game/workSteps.ts'

export const winchTuning = {
  /** The drum, above Ginny's feet along her up axis. */
  anchorHeight: 0.12,
  /** Where the line is drawn from: the roller beside the charge socket (winch-1 in scripts/generate-upgrades.py). */
  roller: { x: 0.031, y: 0.109, z: 0.004 },
  /** Line out with the load wound in, from the drum to the bottom of the load. */
  stowed: 0.45,
  /** The same for the bare hook. */
  stowedHook: 0.1,
  /** All the line there is. */
  maxLength: 12,
  /** How fast it pays out and winds in, m/s. */
  payOut: 1.6,
  windIn: 1.9,
  /** How quickly the drum gets up to speed, m/s². */
  spool: 5,
  /** Near the ground it pays out this slowly, from this height, so a set-down is gentle. */
  slowPayOut: 0.65,
  slowBelow: 1.6,
  /** With the load down, this much loose line pays out before the drum stops: room for Ginny to bob. */
  slack: 0.6,
  /** Line out from which the load counts as slung, not just stowed under her. */
  slungLength: 1.5,

  /**
   * The swing. A real pendulum this long in Mars gravity takes 11 s a swing, so nobody
   * could wait it out: the winch head steadies the load, as if gravity were stronger
   * sideways. `swing` is the slowest the load may swing, rad/s, and `damping` its damping
   * ratio: a metre of swing is under 15 cm in three seconds, after one swing past the middle.
   */
  swing: 1.15,
  damping: 0.5,
  /** Stowed, it is held snug: how fast it swings then, and the length it is free by. */
  snugSwing: 9,
  snugDamping: 1,
  freeLength: 2.2,
  /** The thin air: how quickly the load takes up the wind's speed, 1/s. Also trails it a little at speed. */
  airDrag: 0.045,
  /** A gust's shove on the load, as a share of the one Ginny feels. */
  gustShare: 0.7,

  /** Hitting the ground: the share of the speed it bounces back with, and sliding friction, 1/s. */
  bounce: 0.22,
  groundFriction: 9,
  /** Slower than this on the ground it stays where it is, even on a slope, m/s. */
  stick: 0.25,
  /** A knock softer than this, m/s, makes no bounce. */
  quietKnock: 0.35,
  /** Nothing hanging on the line ever moves faster than this past Ginny, m/s. */
  maxSpeed: 14,
  /** The load's own half width, m: how near a skylight's wall it touches. */
  loadRadius: 0.25,

  /** What Ginny feels: the pull is eased over this long, seconds, and never counts for more than this many times the load's weight. */
  pullEase: 0.22,
  maxPull: 1.6,
  /** The load never takes her thrust to weight, rotor at 100%, below this (1.1 climbing): with everything heavy fitted and stock blades she still climbs away. */
  minThrustToWeight: 1.21,
  /** Share of the line's sideways pull that reaches her. */
  tug: 0.7,

  /**
   * The line as drawn (src/game/rope.ts), which only shows what the load does: how much longer it is
   * than the drum has paid out, so it bows as it is dragged about, and how hard the air drags it, 1/s.
   */
  lineGive: 1.004,
  lineDrag: 1.6,

  /** The hook on its own, kg. */
  hookMass: 0.005,
} as const

export type WinchTuning = { readonly [K in Exclude<keyof typeof winchTuning, 'roller'>]: number }

/** One unit of each cargo: its weight, and what the game calls it. */
export const cargoTuning: Record<CargoKind, { mass: number; name: string; plural: string }> = {
  marker: { mass: 0.04, name: 'marker', plural: 'markers' },
  station: { mass: 0.08, name: 'weather station', plural: 'weather stations' },
  probe: { mass: 0.05, name: 'probe', plural: 'probes' },
  ear: { mass: 0.03, name: 'microphone', plural: 'microphones' },
}

export const winchRules = {
  /** Percy hangs the cargo on after she has stood on the pad this long with the rotors stopped. */
  loadSeconds: 4,
  /** The load has to move slower than this to be set down, m/s. */
  gentle: 0.3,
  /** Probe: a slip shorter than this only pauses the count, seconds. */
  slipSeconds: 2,
  /** How far below the rim the probe has to hang. */
  probeBelow: 0.7,
  /** Hooking a station again: how near the hook has to come, sideways and in height, m. */
  hookReach: 1.6,
  hookHeight: 1.1,
  /** The station's hoop, above the ground, m. */
  hoopHeight: 0.5,
  /** The station needs at least this many hours out before the sunrise that counts as its night. */
  nightHours: 3,
} as const

/** Warm air rising from the tube's openings (src/game/updraft.ts). */
export const updraftTuning = {
  /** Full over the opening, gone this far outside its edge, m. */
  fadeOut: 7,
  /** Full up to this height over the rim, gone by the second, m. */
  fullBelow: 6,
  goneAbove: 22,
  /** On Ginny, m/s²: the steady lift, and how far gusts take it either way, up and sideways. Full stick gives about 1.5. */
  lift: 0.16,
  liftGust: 0.14,
  sideGust: 0.45,
  /** Seconds for a gust to come and go. */
  gustSeconds: 3.5,
  /** Share of it left by day, when the air above is as warm as the tube. */
  day: 0.3,
  /** The probe is light: its share, against Ginny's. */
  loadShare: 1.3,
  seed: 907,
} as const
