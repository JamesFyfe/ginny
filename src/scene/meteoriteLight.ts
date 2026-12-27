import { Color, Vector3 } from 'three'
import { meteoriteLook as look, meteoriteTuning as tuning } from '../config/meteorite.ts'
import type { Campaign } from '../game/campaign.ts'
import { impactSite, sinceImpact } from '../game/meteorite.ts'
import { terrainHeight } from '../game/terrain.ts'
import { terrainTuning } from '../config/tuning.ts'

/**
 * Where the meteorite's fireball is and the light it throws, from the clock alone. At night the
 * sun's light has nothing to do, so MarsSky lends it to the fireball: the shadows swing round as it
 * goes over, and at the impact they reach out long from the flash.
 */

export const impactGround = new Vector3(impactSite.x, terrainHeight(impactSite.x, impactSite.z, terrainTuning), impactSite.z)

const hot = new Color('#dff2ff')
const cooling = new Color('#ffb46a')
const flash = new Color('#fff3df')

export type FallLight = { toward: Vector3; color: Color; intensity: number }
const light: FallLight = { toward: new Vector3(), color: new Color(), intensity: 0 }
const at = new Vector3()

/** Where the fireball is `since` seconds from the impact (negative), into `out`. */
export function fireballAt(since: number, out: Vector3): Vector3 {
  const left = Math.min(1, Math.max(0, -since / tuning.burn))
  return out.set(look.from.x, look.from.y, look.from.z).multiplyScalar(left).add(impactGround)
}

/** How bright it burns, 0..1: up as it meets thicker air, with a flicker as pieces come off. */
export function fireballBurn(since: number): number {
  if (since >= 0 || since < -tuning.burn) return 0
  const done = 1 + since / tuning.burn
  const rise = Math.min(1, done / 0.55)
  const flicker = 1 + 0.12 * Math.sin(since * 23) + 0.09 * Math.sin(since * 41 + 1)
  return rise * rise * (3 - 2 * rise) * flicker
}

/** How much of the impact's flash is left, 0..1. */
export function flashLeft(since: number): number {
  return since < 0 ? 0 : Math.exp((-since * 3.2) / look.flashSeconds)
}

/** The light on the ground round `eye` now, in shares of full daylight, or null when there is none. */
export function fallLight(live: Pick<Campaign, 'meteorite' | 'absSeconds'>, eye: Vector3): FallLight | null {
  const since = sinceImpact(live)
  if (since == null || since < -tuning.burn || since > look.flashSeconds * 2) return null
  if (since < 0) {
    light.toward.copy(fireballAt(since, at)).sub(eye).normalize()
    light.color.copy(hot).lerp(cooling, 0.35)
    light.intensity = look.glow * fireballBurn(since)
  } else {
    // From a little over the ground, or it would only graze it. Weaker further off.
    light.toward.copy(impactGround).sub(eye)
    const metres = light.toward.length()
    light.toward.y = Math.max(light.toward.y, 0) + metres * 0.16
    light.toward.normalize()
    light.color.copy(flash)
    light.intensity = (look.flash * flashLeft(since)) / (1 + (metres / 700) ** 2)
  }
  return light
}
