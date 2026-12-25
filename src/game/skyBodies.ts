/**
 * Where Mars' moons, the planets and the stars stand in the sky, from the clock alone.
 * World axes: +x east, +y up, -z north.
 */
import { marsBody, moons, planets, skyBodyLook, type MoonDef, type PlanetDef } from '../config/skyBodies.ts'
import { sunAt, type TimeConfig } from './time.ts'
import { clamp, cross, dot, length, type Vec3 } from './vec.ts'

const rad = Math.PI / 180
const daySeconds = 86400

/** From an hour angle (west of south) and a declination, radians, to a direction at `latitude`. */
function fromEquator(hour: number, declination: number, latitude: number): Vec3 {
  const { sin, cos } = Math
  return {
    x: -cos(declination) * sin(hour),
    y: sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hour),
    z: -(cos(latitude) * sin(declination) - sin(latitude) * cos(declination) * cos(hour)),
  }
}

/** How far along its yearly path the sun is: its declination says. Radians from the spring equinox. */
function sunAlongPath(config: TimeConfig): number {
  return Math.asin(clamp(Math.sin(config.declination) / Math.sin(marsBody.tiltDeg * rad), -1, 1))
}

/** Right ascension on Mars of a place `along` the sun's path, radians. */
function ascensionOf(along: number): number {
  return Math.atan2(Math.cos(marsBody.tiltDeg * rad) * Math.sin(along), Math.cos(along))
}

/** The star chart's axes: x to its zero of right ascension, z to Earth's north pole. */
function chartDirection(ra: number, dec: number): Vec3 {
  const flat = Math.cos(dec * rad)
  return { x: flat * Math.cos(ra * rad), y: flat * Math.sin(ra * rad), z: Math.sin(dec * rad) }
}

const poleAxis = chartDirection(...marsBody.pole)
const equinoxAxis = chartDirection(...marsBody.equinox)
const thirdAxis = cross(poleAxis, equinoxAxis)

/** A star's place on the chart, degrees, to its right ascension and declination on Mars, radians. */
export function marsPlace(ra: number, dec: number): { ascension: number; declination: number } {
  const star = chartDirection(ra, dec)
  return {
    ascension: Math.atan2(dot(star, thirdAxis), dot(star, equinoxAxis)),
    declination: Math.asin(clamp(dot(star, poleAxis), -1, 1)),
  }
}

/** The right ascension on Mars that is due south, radians. Sol 1 starts with the sun due north, below ground. */
export function starsTurn(absSeconds: number, config: TimeConfig): number {
  return ascensionOf(sunAlongPath(config)) - Math.PI + ((marsBody.spinPerDay * absSeconds) / daySeconds) * rad
}

/** The sun's hour angle, radians west of south. */
function sunHour(absSeconds: number, config: TimeConfig): number {
  const secondOfSol = ((absSeconds % config.solSeconds) + config.solSeconds) % config.solSeconds
  return 2 * Math.PI * (secondOfSol / config.solSeconds - 0.5)
}

export type MoonPosition = {
  def: MoonDef
  /** Unit vector from Ginny. */
  direction: Vec3
  /** Unit vector from the moon to the middle of Mars, which its long axis points at. */
  toMars: Vec3
  /** Drawn radius of its long axis, radians. */
  radius: number
  /** Share of the sun's light on it: 0 deep in Mars' shadow. */
  sunlight: number
}

export function moonAt(def: MoonDef, absSeconds: number, config: TimeConfig): MoonPosition {
  // Phobos goes round faster than Mars turns, so its hour angle falls: it moves west to east.
  const round = (def.startDeg + ((marsBody.spinPerDay - def.perDay) * absSeconds) / daySeconds) * rad
  const orbit = def.orbitKm / marsBody.radiusKm
  // The orbit's tilt keeps its place against the sun: farthest north on the day side, south behind Mars.
  const noon = sunHour(absSeconds, config)
  const past = round - noon
  const tilt = def.tiltDeg * rad
  const hour = noon + Math.atan2(Math.sin(past), Math.cos(past) * Math.cos(tilt))
  const declination = Math.asin(Math.cos(past) * Math.sin(tilt))
  // Both orbit only a few radii up, so where Ginny stands on the globe matters.
  const out = fromEquator(hour, declination, config.latitude)
  const centre = { x: out.x * orbit, y: out.y * orbit, z: out.z * orbit }
  const seen = { x: centre.x, y: centre.y - 1, z: centre.z }
  const distance = length(seen)
  const sun = sunAt(absSeconds, config).direction
  const behind = -dot(centre, sun)
  const aside = Math.sqrt(Math.max(0, orbit * orbit - behind * behind))
  return {
    def,
    direction: { x: seen.x / distance, y: seen.y / distance, z: seen.z / distance },
    toMars: { x: -out.x, y: -out.y, z: -out.z },
    radius: ((def.radiusKm / marsBody.radiusKm) * def.drawScale) / distance,
    sunlight: behind <= 0 ? 1 : clamp((aside - 0.98) / 0.04, 0, 1),
  }
}

export type PlanetPosition = { def: PlanetDef; direction: Vec3; /** Degrees east of the sun: an evening star when positive. */ elongation: number }

export function planetAt(def: PlanetDef, absSeconds: number, config: TimeConfig): PlanetPosition {
  const days = absSeconds / daySeconds
  // Seen from above the sun's north, Mars held at angle 0.
  const ahead = (def.startDeg + (def.perDay - marsBody.orbitPerDay) * days) * rad
  const from = Math.atan2(def.orbitAu * Math.sin(ahead), def.orbitAu * Math.cos(ahead) - marsBody.orbitAu)
  // From Mars the sun lies the other way, at half a turn.
  const elongation = Math.atan2(Math.sin(from - Math.PI), Math.cos(from - Math.PI))
  // The planets keep to the sun's yearly path.
  const sunAlong = sunAlongPath(config)
  const along = sunAlong + elongation
  const hour = sunHour(absSeconds, config) - (ascensionOf(along) - ascensionOf(sunAlong))
  return { def, direction: fromEquator(hour, Math.asin(Math.sin(marsBody.tiltDeg * rad) * Math.sin(along)), config.latitude), elongation: elongation / rad }
}

/**
 * The moon or planet nearest the middle of the onboard picture, or null. The planets need a dark
 * sky and a moon needs the sun on it. The caller checks that no ground or storm is in the way.
 */
export function bodyInView(view: { dx: number; dy: number; dz: number; zoom?: number }, absSeconds: number, config: TimeConfig): string | null {
  const look = { x: view.dx, y: view.dy, z: view.dz }
  const dark = sunAt(absSeconds, config).elevation < -0.03
  const up: { name: string; direction: Vec3 }[] = [
    ...moons.map((def) => moonAt(def, absSeconds, config)).filter((moon) => moon.sunlight > 0.3).map((moon) => ({ name: moon.def.name, direction: moon.direction })),
    ...(dark ? planets.map((def) => ({ name: def.name, direction: planetAt(def, absSeconds, config).direction })) : []),
  ]
  let nearest: string | null = null
  let best = skyBodyLook.nameWithin / Math.max(1, view.zoom ?? 1)
  for (const { name, direction } of up) {
    if (direction.y < skyBodyLook.lowest) continue
    const off = Math.acos(clamp(dot(direction, look) / Math.max(1e-9, length(look)), -1, 1))
    if (off >= best) continue
    best = off
    nearest = name
  }
  return nearest
}
