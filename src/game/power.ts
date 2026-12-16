import { clamp } from './vec.ts'

/**
 * Battery state and solar charging. Callers pass weather and panel cleanliness;
 * storms and dust come later.
 */

export type BatteryConfig = {
  capacityWh: number
  panelPeakWatts: number
  taper: number
}

function clampWattHours(wattHours: number, config: BatteryConfig): number {
  return clamp(wattHours, 0, config.capacityWh)
}

function untaperedPanelWatts(
  sun: number,
  weather: number,
  panel: number,
  config: BatteryConfig,
): number {
  const s = clamp(sun, 0, 1)
  const w = clamp(weather, 0, 1)
  const p = clamp(panel, 0, 1)
  return config.panelPeakWatts * s * w * p
}

export function fullBattery(config: BatteryConfig): number {
  return config.capacityWh
}

export function batteryFraction(wattHours: number, config: BatteryConfig): number {
  const wh = clampWattHours(wattHours, config)
  return wh / config.capacityWh
}

export function chargeRateWatts(
  fraction: number,
  sun: number,
  weather: number,
  panel: number,
  config: BatteryConfig,
): number {
  const f = clamp(fraction, 0, 1)
  const untapered = untaperedPanelWatts(sun, weather, panel, config)
  return untapered * (1 - config.taper * f)
}

export function stepBattery(
  wattHours: number,
  dtSeconds: number,
  drawWatts: number,
  sun: number,
  weather: number,
  panel: number,
  config: BatteryConfig,
): number {
  const wh = clampWattHours(wattHours, config)
  if (dtSeconds <= 0) return wh

  const fraction = batteryFraction(wh, config)
  const charge = chargeRateWatts(fraction, sun, weather, panel, config)
  const netWatts = charge - drawWatts
  const next = wh + (netWatts * dtSeconds) / 3600
  return clampWattHours(next, config)
}

export function secondsToFull(
  wattHours: number,
  sun: number,
  weather: number,
  panel: number,
  config: BatteryConfig,
): number | null {
  const wh = clampWattHours(wattHours, config)
  const { capacityWh: C, taper: k } = config

  if (C - wh <= 1e-6) return 0

  const P = untaperedPanelWatts(sun, weather, panel, config)
  if (P <= 0) return null

  const f0 = wh / C
  let hours: number
  if (k === 0) {
    hours = (C * (1 - f0)) / P
  } else {
    hours = (C / (P * k)) * Math.log((1 - k * f0) / (1 - k))
  }
  return hours * 3600
}

export function chargeAcross(
  wattHours: number,
  seconds: number,
  sunAt: (offsetSeconds: number) => number,
  weather: number,
  panel: number,
  config: BatteryConfig,
  stepSeconds = 30,
  /** Steady draw over the span, W, by offset: battery heating at night. Default none. */
  drawAt?: (offsetSeconds: number) => number,
): number {
  let wh = clampWattHours(wattHours, config)
  if (seconds <= 0) return wh

  let offset = 0
  let remaining = seconds
  while (remaining > 0) {
    const dt = Math.min(stepSeconds, remaining)
    const sun = sunAt(offset)
    wh = stepBattery(wh, dt, drawAt ? drawAt(offset) : 0, sun, weather, panel, config)
    offset += dt
    remaining -= dt
  }
  return wh
}