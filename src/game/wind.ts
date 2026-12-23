import { windTuning, type WindConfig } from '../config/wind.ts'
import type { FlightConfig } from './flight.ts'
import { hash2 } from './noise.ts'
import { clamp } from './vec.ts'

/**
 * Wind as a pure function of the campaign clock, so a reload or a sleep lands
 * on the same weather. x is east, z is south, in m/s: the way the air moves.
 */
export type Wind = {
  x: number
  z: number
  speed: number
  /** Where it blows from, degrees clockwise from north. */
  fromDeg: number
}

/** Smooth 1D noise in -1..1. */
export function noise1(t: number, seed: number): number {
  const i = Math.floor(t)
  const f = t - i
  const u = f * f * (3 - 2 * f)
  const a = hash2(i, 0, seed) * 2 - 1
  const b = hash2(i + 1, 0, seed) * 2 - 1
  return a + (b - a) * u
}

export function windAt(absSeconds: number, config: WindConfig = windTuning): Wind {
  const t = Number.isFinite(absSeconds) ? absSeconds : 0
  const wander = noise1(t / config.wanderSeconds, config.seed) * config.wanderDeg
  const fromDeg = (((config.fromDeg + wander) % 360) + 360) % 360
  const steady = config.meanSpeed + noise1(t / config.swingSeconds, config.seed + 1) * config.swing
  // Two octaves so gusts do not arrive on a beat; only the positive part gusts.
  const gustNoise =
    noise1(t / config.gustSeconds, config.seed + 2) * 0.7 + noise1(t / (config.gustSeconds * 0.37), config.seed + 3) * 0.3
  const speed = Math.max(0, steady + Math.max(0, gustNoise) * config.gustSpeed)
  // From north means it blows toward the south, +z.
  const to = (fromDeg * Math.PI) / 180
  return { x: -Math.sin(to) * speed, z: Math.cos(to) * speed, speed, fromDeg }
}

/** How much of the wind reaches the craft at this height above ground, 0..1. */
export function windHeightFactor(agl: number, config: WindConfig = windTuning): number {
  const h = clamp(agl / Math.max(config.boundaryHeight, 1e-3), 0, 1)
  return config.surfaceFraction + (1 - config.surfaceFraction) * Math.sqrt(h)
}

/** The flight config with the wind right now. `scale` is the tuning panel's wind multiplier. */
export function withWind(
  flight: FlightConfig,
  wind: Wind,
  agl: number,
  scale = 1,
  config: WindConfig = windTuning,
): FlightConfig {
  const felt = windHeightFactor(agl, config) * scale
  return {
    ...flight,
    windX: wind.x * felt,
    windZ: wind.z * felt,
    windAccelX: wind.x * felt * config.push,
    windAccelZ: wind.z * felt * config.push,
  }
}
