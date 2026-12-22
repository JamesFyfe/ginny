/**
 * Martian sol clock, sun direction, and sky grades blended on solar elevation.
 */

import { skyPalette, sunlightTuning, type SkyKeyframe } from '../config/skyPalette.ts'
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

/** The sky and its light at one moment. Colours are sRGB hex. */
export type SkyGrade = SkyKeyframe & {
  /** Direct sunlight colour and intensity after the dust (`sunlightAt`). */
  sun: string
  sunIntensity: number
  direction: Vec3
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
    zenith: lerpHex(a.zenith, b.zenith, t),
    aureole: lerpHex(a.aureole, b.aureole, t),
    aureoleStrength: lerp(a.aureoleStrength, b.aureoleStrength, t),
    aureoleTight: lerp(a.aureoleTight, b.aureoleTight, t),
    horizonGlow: lerp(a.horizonGlow, b.horizonGlow, t),
    antiSun: lerp(a.antiSun, b.antiSun, t),
    skyLight: lerp(a.skyLight, b.skyLight, t),
    ambient: lerpHex(a.ambient, b.ambient, t),
    ambientIntensity: lerp(a.ambientIntensity, b.ambientIntensity, t),
    fogNear: lerp(a.fogNear, b.fogNear, t),
    fogFar: lerp(a.fogFar, b.fogFar, t),
    belowDarken: lerp(a.belowDarken, b.belowDarken, t),
    stars: lerp(a.stars, b.stars, t),
  }
}

function skyPaletteForElevation(elevation: number, palette: readonly { elevation: number; sky: SkyKeyframe }[]): SkyKeyframe {
  const first = palette[0]!
  const last = palette[palette.length - 1]!
  if (elevation <= first.elevation) return { ...first.sky }
  if (elevation >= last.elevation) return { ...last.sky }
  for (let index = 1; index < palette.length; index += 1) {
    const high = palette[index]!
    if (elevation > high.elevation) continue
    const low = palette[index - 1]!
    return lerpSky(low.sky, high.sky, smoothstep(low.elevation, high.elevation, elevation))
  }
  return { ...last.sky }
}

/** Kasten–Young relative air mass; finite at and a little below the horizon. */
export function airMass(elevation: number): number {
  const degrees = Math.max(-0.5, (elevation * 180) / Math.PI)
  return 1 / (Math.sin(Math.max(0, elevation)) + 0.50572 * Math.pow(degrees + 6.07995, -1.6364))
}

/**
 * The sun's own light at `elevation`: its colour (sRGB hex) and intensity after
 * the dust between it and the ground. Zero once the disc has set.
 */
export function sunlightAt(elevation: number, tuning: typeof sunlightTuning = sunlightTuning): { color: string; intensity: number } {
  const base = parseHex(tuning.color) ?? { r: 255, g: 255, b: 255 }
  const extra = airMass(elevation) - airMass(tuning.referenceElevation)
  const channel = (value: number, depth: number) => srgbToLinear(value / 255) * Math.exp(-depth * extra)
  const r = channel(base.r, tuning.depth[0])
  const g = channel(base.g, tuning.depth[1])
  const b = channel(base.b, tuning.depth[2])
  // Brightness goes into the intensity, hue into the colour.
  const peak = Math.max(r, g, b, 1e-6)
  const set = smoothstep(-tuning.setBy, tuning.setBy * 0.25, elevation)
  return {
    color: formatHex(linearToSrgb(r / peak) * 255, linearToSrgb(g / peak) * 255, linearToSrgb(b / peak) * 255),
    intensity: tuning.intensity * peak * set,
  }
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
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

export function skyAt(
  absSeconds: number,
  config: TimeConfig,
  dayHorizon?: string,
): SkyGrade {
  const { elevation, direction } = sunAt(absSeconds, config)
  const palette = skyPaletteForElevation(elevation, skyPalette)
  const top = skyPalette[skyPalette.length - 1]!
  if (dayHorizon && parseHex(dayHorizon)) {
    // The Leva horizon tints the day keyframe only, fading out toward sunset.
    const p = parseHex(dayHorizon)!
    const day = formatHex(p.r, p.g, p.b)
    const t = smoothstep(skyPalette[skyPalette.length - 2]!.elevation, top.elevation, elevation)
    palette.horizon = t >= 1 ? day : lerpHex(palette.horizon, day, t)
  }
  const sun = sunlightAt(elevation)
  return { ...palette, sun: sun.color, sunIntensity: sun.intensity, direction }
}
