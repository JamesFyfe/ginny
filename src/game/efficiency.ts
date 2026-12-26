/**
 * Energy per distance, Wh/km: what level flight at the current horizontal speed takes,
 * over that speed. Only horizontal movement counts: climbing or descending changes the
 * rotors' real draw but never this figure, so it answers "is this a good speed?". The
 * HUD shows it under the speed, smoothed, and colours it against the best steady cruise
 * the power model allows for the fitted upgrades. Tuning in src/config/efficiency.ts.
 */
import { efficiencyTuning } from '../config/efficiency.ts'
import { climbThrustToWeight, flightPowerWatts, rotorPowerWatts, type FlightConfig } from './flight.ts'

type EfficiencyTuning = typeof efficiencyTuning

/** W per (m/s) is J/m; 1000 m per km over 3600 J per Wh. */
const whPerKmPerJoulePerMetre = 1000 / 3600

/** Wh/km at `watts` and `speed` m/s, or null below the hover speed. */
export function whPerKm(watts: number, speed: number, minSpeed: number = efficiencyTuning.minSpeed): number | null {
  if (!(speed >= minSpeed) || speed <= 0) return null
  return (Math.max(0, watts) / speed) * whPerKmPerJoulePerMetre
}

/**
 * Battery draw in steady level flight at `speed` m/s with no wind, or null when the
 * rotors cannot hold it (out of thrust, or past the assisted tilt limit). Thrust
 * holds the weight and the horizontal drag; rotor speed follows from thrust
 * (out of ground effect) and power from flightPowerWatts.
 */
export function cruiseWatts(speed: number, config: FlightConfig): number | null {
  const weight = config.mass * config.gravity
  const drag = config.speedDrag * speed * speed + 0.5 * config.airDensity * config.dragArea * speed * speed
  if (drag > weight * Math.tan(config.maxTilt)) return null
  const thrust = Math.hypot(weight, drag)
  if (thrust > climbThrustToWeight(config) * weight) return null
  const rotorSpeed = Math.sqrt(thrust / (config.thrustToWeight * weight))
  if (rotorPowerWatts(rotorSpeed, config) <= 0) return null
  return flightPowerWatts(rotorSpeed, { x: speed, y: 0, z: 0 }, config)
}

/**
 * The draw level flight at horizontal `speed` takes. Faster than the rotors can hold level
 * (a dive, a tail wind), it is flat out at that speed, so the figure carries on without a gap.
 */
export function levelFlightWatts(speed: number, config: FlightConfig): number {
  return cruiseWatts(speed, config) ?? flightPowerWatts(config.climbRotorMax, { x: speed, y: 0, z: 0 }, config)
}

export type BestCruise = { whPerKm: number; speed: number }

const bestCache = new WeakMap<FlightConfig, BestCruise>()

/** The lowest steady-cruise Wh/km for this config, and the speed it comes at. Cached per config object. */
export function bestCruise(config: FlightConfig, tuning: EfficiencyTuning = efficiencyTuning): BestCruise {
  const cached = tuning === efficiencyTuning ? bestCache.get(config) : undefined
  if (cached) return cached
  let best: BestCruise = { whPerKm: Number.POSITIVE_INFINITY, speed: tuning.minSpeed }
  for (let speed = tuning.minSpeed; speed <= tuning.scanMaxSpeed + 1e-9; speed += tuning.scanStep) {
    const watts = cruiseWatts(speed, config)
    if (watts == null) break
    const value = whPerKm(watts, speed, tuning.minSpeed)
    if (value != null && value < best.whPerKm) best = { whPerKm: value, speed }
  }
  if (tuning === efficiencyTuning) bestCache.set(config, best)
  return best
}

/** Smoothed horizontal speed, m/s: smoothing it keeps the readout steady. */
export type EfficiencyMeter = { speed: number }

export function createEfficiencyMeter(): EfficiencyMeter {
  return { speed: 0 }
}

/** One frame of smoothing, `dt` real seconds. `velocity` is world m/s; its vertical part is ignored. */
export function stepEfficiencyMeter(
  meter: EfficiencyMeter,
  velocity: { x: number; z: number },
  dt: number,
  tuning: EfficiencyTuning = efficiencyTuning,
): EfficiencyMeter {
  const k = dt <= 0 ? 0 : 1 - Math.exp(-dt / Math.max(1e-3, tuning.smoothSeconds))
  return { speed: meter.speed + (Math.hypot(velocity.x, velocity.z) - meter.speed) * k }
}

/** The smoothed Wh/km for this craft, or null (a dash) while hovering. */
export function meterWhPerKm(meter: EfficiencyMeter, config: FlightConfig, tuning: EfficiencyTuning = efficiencyTuning): number | null {
  return whPerKm(levelFlightWatts(meter.speed, config), meter.speed, tuning.minSpeed)
}

export type EfficiencyTone = 'good' | 'neutral' | 'bad'

/** Green within goodWithin of the best cruise, orange beyond badBeyond worse, gray between. */
export function efficiencyTone(value: number, best: number, tuning: EfficiencyTuning = efficiencyTuning): EfficiencyTone {
  if (!(best > 0) || !Number.isFinite(best)) return 'neutral'
  const worse = value / best - 1
  if (worse <= tuning.goodWithin) return 'good'
  if (worse > tuning.badBeyond) return 'bad'
  return 'neutral'
}
