/**
 * The Boost motors: hold the key in the air for a burst of extra power, up to the burst's length
 * in one go. The motors heat up as it runs and cool when it stops; run them all the way and they
 * have to cool right down before the next. Boosting counts as full power up, so on its own it
 * throws Ginny upwards, and with the stick held it is speed. docs/upgrades.md.
 */
import { boostTuning } from '../config/boost.ts'
import { levelTiltLimit, type FlightConfig } from './flight.ts'

export type BoostState = {
  /** 0 cold, 1 as hot as they may get. */
  heat: number
  /** They ran to the limit: no boost until they are cold. */
  spent: boolean
  /** How much of the extra power is on, 0 to 1. */
  level: number
}

export const coldBoost: BoostState = Object.freeze({ heat: 0, spent: false, level: 0 })

export type BoostInput = {
  held: boolean
  /** In the air with power to fly on. */
  flying: boolean
  /** How long a burst lasts, s; 0 without the motors (upgrades.ts boostSecondsFor). */
  seconds: number
  dt: number
}

/** Whether the motors would answer the key now. */
export function boostReady(state: BoostState): boolean {
  return !state.spent && state.heat < 1
}

export function stepBoost(state: BoostState, { held, flying, seconds, dt }: BoostInput): BoostState {
  if (!(seconds > 0)) return coldBoost
  if (!(dt > 0)) return state
  const on = held && flying && boostReady(state)
  const heat = Math.min(1, Math.max(0, state.heat + (on ? dt / seconds : -dt / boostTuning.coolSeconds)))
  const spent = state.spent ? heat > 0 : heat >= 1
  const eased = state.level + ((on ? 1 : 0) - state.level) * (1 - Math.exp(-dt / boostTuning.ease))
  const level = !flying || (!on && eased < 0.01) ? 0 : eased
  if (heat === state.heat && spent === state.spent && level === state.level) return state
  return { heat, spent, level }
}

/** The motors are running: the key counts as power up. */
export function boosting(state: BoostState): boolean {
  return state.level > 0.05 && boostReady(state)
}

/** The flight tuning with the extra power on. */
export function withBoost(config: FlightConfig, level: number): FlightConfig {
  if (!(level > 0)) return config
  const mix = (to: number) => 1 + (to - 1) * level
  const boosted = {
    ...config,
    thrustToWeight: config.thrustToWeight * mix(boostTuning.thrust),
    // No reserve kept back: this is what it is for.
    climbRotorMax: config.climbRotorMax + (1 - config.climbRotorMax) * level,
    hoverPowerWatts: config.hoverPowerWatts * mix(boostTuning.waste),
    collectiveRate: config.collectiveRate * mix(boostTuning.response),
  }
  const lean = Math.min(levelTiltLimit(boosted), (boostTuning.maxTiltDeg * Math.PI) / 180)
  return { ...boosted, maxTilt: Math.max(config.maxTilt, config.maxTilt + (lean - config.maxTilt) * level) }
}

/** Seconds of boost left, or until the motors are cold once they are spent. For the HUD. */
export function boostSecondsLeft(state: BoostState, seconds: number): number {
  return state.spent ? state.heat * boostTuning.coolSeconds : (1 - state.heat) * seconds
}
