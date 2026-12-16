/**
 * Martian sol clock, sun direction, and sky grades blended on solar elevation.
 */

import { timeTuning } from '../config/time.ts'
import { clamp, length, type Vec3 } from './vec.ts'

/** The clock's shape, with plain numbers, so tests can run it at a fixed start. */
export type TimeConfig = { readonly [K in keyof typeof timeTuning]: number }

export type SolClock = {
  /** 1-based sol index. */
  sol: number
  /** SI seconds since local midnight of this sol. Range [0, solSeconds). */
  secondOfSol: number
  /** SI hours since local midnight, fractional. */
  hour: number
}

export type SunPosition = {
  /** Radians above the horizon. Negative at night. */
  elevation: number
  /** Radians from north toward east. */
  azimuth: number
  direction: Vec3
}

export type SkyGrade = {
  horizon: string
  zenithLift: number
  sun: string
  ambient: string
  fill: string
  ambientIntensity: number
  sunIntensity: number
  fillIntensity: number
  fogNear: number
  fogFar: number
  belowDarken: number
  sunGlow: number
  direction: Vec3
}

const DAY_SKY = {
  horizon: '#d3a078',
  zenithLift: 0.38,
  sun: '#ffe4c8',
  ambient: '#f4c4a0',
  fill: '#e8b48c',
  ambientIntensity: 0.55,
  sunIntensity: 2.05,
  fillIntensity: 0.4,
  fogNear: 300,
  fogFar: 1250,
  belowDarken: 0.18,
  sunGlow: 0.16,
} as const

const TWILIGHT_SKY = {
  horizon: '#c45a32',
  zenithLift: 0.12,
  sun: '#ffb070',
  ambient: '#c47858',
  fill: '#8a4030',
  ambientIntensity: 0.32,
  sunIntensity: 0.7,
  fillIntensity: 0.18,
  fogNear: 220,
  fogFar: 900,
  belowDarken: 0.28,
  sunGlow: 0.28,
} as const

const NIGHT_SKY = {
  horizon: '#241610',
  zenithLift: 0.08,
  sun: '#ffd0a8',
  ambient: '#6e5348',
  fill: '#3a2a28',
  ambientIntensity: 0.22,
  sunIntensity: 0,
  fillIntensity: 0.08,
  fogNear: 90,
  fogFar: 420,
  belowDarken: 0.45,
  sunGlow: 0,
} as const

type SkyKeyframe = {
  horizon: string
  zenithLift: number
  sun: string
  ambient: string
  fill: string
  ambientIntensity: number
  sunIntensity: number
  fillIntensity: number
  fogNear: number
  fogFar: number
  belowDarken: number
  sunGlow: number
}

function positiveMod(x: number, m: number): number {
  return ((x % m) + m) % m
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!m) return null
  let s = m[1]!
  if (s.length === 3) {
    s = `${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`
  }
  const n = Number.parseInt(s, 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

function formatHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.round(clamp(v, 0, 255))
      .toString(16)
      .padStart(2, '0')
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`
}

function lerpHex(a: string, b: string, t: number): string {
  const ca = parseHex(a)
  const cb = parseHex(b)
  if (!ca || !cb) return t < 0.5 ? a : b
  return formatHex(
    lerp(ca.r, cb.r, t),
    lerp(ca.g, cb.g, t),
    lerp(ca.b, cb.b, t),
  )
}

function lerpSky(a: SkyKeyframe, b: SkyKeyframe, t: number): SkyKeyframe {
  return {
    horizon: lerpHex(a.horizon, b.horizon, t),
    zenithLift: lerp(a.zenithLift, b.zenithLift, t),
    sun: lerpHex(a.sun, b.sun, t),
    ambient: lerpHex(a.ambient, b.ambient, t),
    fill: lerpHex(a.fill, b.fill, t),
    ambientIntensity: lerp(a.ambientIntensity, b.ambientIntensity, t),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    fillIntensity: lerp(a.fillIntensity, b.fillIntensity, t),
    fogNear: lerp(a.fogNear, b.fogNear, t),
    fogFar: lerp(a.fogFar, b.fogFar, t),
    belowDarken: lerp(a.belowDarken, b.belowDarken, t),
    sunGlow: lerp(a.sunGlow, b.sunGlow, t),
  }
}

function skyPaletteForElevation(elevation: number, day: SkyKeyframe): SkyKeyframe {
  if (elevation <= -0.2) return { ...NIGHT_SKY }
  if (elevation >= 0.45) return { ...day }
  if (elevation < 0.08) {
    const t = smoothstep(-0.2, 0.08, elevation)
    return lerpSky(NIGHT_SKY, TWILIGHT_SKY, t)
  }
  const t = smoothstep(0.08, 0.45, elevation)
  return lerpSky(TWILIGHT_SKY, day, t)
}

/**
 * One Mars hour, in SI seconds. Local time on Mars splits the sol into 24 hours,
 * each about 1 h 1.65 min long, so noon is always 12:00 and midnight 24:00.
 */
export function marsHourSeconds(config: Pick<TimeConfig, 'solSeconds'>): number {
  return config.solSeconds / 24
}

export function startSeconds(config: TimeConfig): number {
  return (config.startSol - 1) * config.solSeconds + config.startHour * marsHourSeconds(config)
}

export function clockAt(absSeconds: number, config: TimeConfig): SolClock {
  const { solSeconds } = config
  const secondOfSol = positiveMod(absSeconds, solSeconds)
  // Modulo can land a hair above the input. Floor would then report the previous sol.
  const sol = Math.round((absSeconds - secondOfSol) / solSeconds) + 1
  const hour = secondOfSol / marsHourSeconds(config)
  return { sol, secondOfSol, hour }
}

export function addSeconds(absSeconds: number, delta: number): number {
  return absSeconds + delta
}

/** Mars local time, hh:mm in Mars hours and minutes. */
export function formatLocalTime(clock: SolClock): string {
  const minutes = Math.floor(clock.hour * 60 + 1e-6)
  const hh = String(Math.floor(minutes / 60) % 24).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

export function formatClock(clock: SolClock): string {
  return `Sol ${clock.sol} · ${formatLocalTime(clock)}`
}

export function sunAt(absSeconds: number, config: TimeConfig): SunPosition {
  const { solSeconds, latitude: phi, declination: delta } = config
  const { secondOfSol } = clockAt(absSeconds, config)
  const H = 2 * Math.PI * (secondOfSol / solSeconds - 0.5)

  const sinElev =
    Math.sin(phi) * Math.sin(delta) +
    Math.cos(phi) * Math.cos(delta) * Math.cos(H)
  const elevation = Math.asin(clamp(sinElev, -1, 1))

  const cosElev = Math.cos(elevation)
  let azimuth = 0
  if (Math.abs(cosElev) > 1e-8) {
    const sinAz = (-Math.sin(H) * Math.cos(delta)) / cosElev
    const cosAz =
      (Math.sin(delta) * Math.cos(phi) -
        Math.cos(delta) * Math.sin(phi) * Math.cos(H)) /
      cosElev
    azimuth = Math.atan2(sinAz, cosAz)
  }

  const horizontal = Math.cos(elevation)
  const raw: Vec3 = {
    x: Math.sin(azimuth) * horizontal,
    y: Math.sin(elevation),
    z: -Math.cos(azimuth) * horizontal,
  }
  const direction = length(raw) > 1e-8 ? normalizeSun(raw) : raw

  return { elevation, azimuth, direction }
}

function normalizeSun(v: Vec3): Vec3 {
  const len = length(v)
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

/**
 * Game seconds from `absSeconds` until the sun next clears the horizon, or null
 * where it never sets or never rises. Sunrise is when the sun's centre reaches elevation 0.
 */
export function secondsToSunrise(absSeconds: number, config: TimeConfig): number | null {
  const { solSeconds, latitude: phi, declination: delta } = config
  const cosH0 = -Math.tan(phi) * Math.tan(delta)
  if (!(cosH0 > -1 && cosH0 < 1)) return null
  const H0 = Math.acos(cosH0)
  const sunriseOfSol = solSeconds * (0.5 - H0 / (2 * Math.PI))
  const { secondOfSol } = clockAt(absSeconds, config)
  const wait = positiveMod(sunriseOfSol - secondOfSol, solSeconds)
  // Right at sunrise, the next one is a sol away.
  return wait < 1 ? wait + solSeconds : wait
}

export function sunFactor(elevation: number): number {
  if (elevation <= 0) return 0
  return Math.sin(elevation)
}

function dayKeyframe(dayHorizon?: string): SkyKeyframe {
  const day: SkyKeyframe = { ...DAY_SKY }
  if (dayHorizon && parseHex(dayHorizon)) {
    day.horizon = dayHorizon.toLowerCase()
    if (/^#[0-9a-f]{3}$/.test(day.horizon)) {
      const p = parseHex(day.horizon)!
      day.horizon = formatHex(p.r, p.g, p.b)
    }
  }
  return day
}

export function skyAt(
  absSeconds: number,
  config: TimeConfig,
  dayHorizon?: string,
): SkyGrade {
  const { elevation, direction } = sunAt(absSeconds, config)
  const day = dayKeyframe(dayHorizon)
  const palette = skyPaletteForElevation(elevation, day)
  return { ...palette, direction }
}