import { Color } from 'three'
import { stormLook } from '../config/storm.ts'
import type { Storm } from '../game/storm.ts'
import type { SkyGrade } from '../game/time.ts'
import { clamp } from '../game/vec.ts'

const from = new Color()
const to = new Color()

function toward(hex: string, storm: string, light: number, share: number): string {
  return `#${from.set(hex).lerp(to.set(storm).multiplyScalar(light), share).getHexString()}`
}

/** Daylight left for the dust to show in, 0.08 at night .. 1 by day. */
export function dustLight(grade: Pick<SkyGrade, 'direction'>): number {
  return 0.08 + 0.92 * clamp((grade.direction.y + 0.12) / 0.4, 0, 1)
}

/** The sky and its light inside a dust storm: dark brown air, no sun and haze a stone's throw off. */
export function stormGrade(grade: SkyGrade, storm: Storm | null): SkyGrade {
  if (!storm || storm.haze <= 0) return grade
  const s = storm.haze
  const light = dustLight(grade)
  const look = stormLook
  const mixed = (a: number, b: number) => a + (b - a) * s
  // Haze closes in evenly in ratio, not in metres, or it would all happen in the last second.
  const closing = (a: number, b: number) => Math.exp(mixed(Math.log(a), Math.log(b)))
  return {
    ...grade,
    horizon: toward(grade.horizon, look.horizon, light, s),
    zenith: toward(grade.zenith, look.zenith, light, s),
    aureoleStrength: mixed(grade.aureoleStrength, 0),
    horizonGlow: mixed(grade.horizonGlow, 0),
    antiSun: mixed(grade.antiSun, 0.25),
    stars: grade.stars * (1 - s),
    skyLight: mixed(grade.skyLight, look.skyLight),
    ambient: toward(grade.ambient, look.ambient, 1, s),
    ambientIntensity: mixed(grade.ambientIntensity, look.ambientIntensity * light),
    sunIntensity: grade.sunIntensity * mixed(1, look.sun),
    fogNear: closing(grade.fogNear, look.fogNear),
    fogFar: closing(grade.fogFar, look.fogFar),
    belowDarken: mixed(grade.belowDarken, 0.1),
  }
}
