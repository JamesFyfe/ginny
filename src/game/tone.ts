import { siteById } from '../config/sites.ts'
import { toneTuning } from '../config/tone.ts'
import type { Campaign } from './campaign.ts'
import { bearingTo } from './compass.ts'
import { missions, openMissions, openShots } from './mission.ts'
import { clamp } from './vec.ts'

/** The tone as Ginny's radio could pick it up at a place, with the rotors stopped and the view on it. */
export type ToneField = {
  /** 0 none .. 1 at the source. */
  strength: number
  /** Where it comes from, degrees clockwise from north. */
  bearing: number
}

/** Percy has heard it, so Ginny's radio listens for it. */
export function toneKnown(finds: readonly string[]): boolean {
  return finds.includes(toneTuning.find)
}

export function toneAt(x: number, z: number): ToneField {
  let power = 0
  let east = 0
  let south = 0
  for (const source of toneTuning.sources) {
    const site = siteById(source.site)!
    const dx = site.x - x
    const dz = site.z - z
    const metres = Math.hypot(dx, dz)
    const level = source.strength * clamp(1 - metres / source.reach, 0, 1) ** source.falloff
    // Two signals add by power, so the stronger one leads and neither vanishes.
    power += level * level
    if (metres < 1e-6) continue
    east += (dx / metres) * level * level
    south += (dz / metres) * level * level
  }
  return { strength: clamp(Math.sqrt(power), 0, 1), bearing: bearingTo(0, 0, east, south) }
}

/** 0..1: how much of it plays aloud here, and not just on the meter. */
export function toneAloud(campaign: Pick<Campaign, 'missions'>, x: number, z: number): number {
  let most = 0
  for (const source of toneTuning.sources) {
    const site = siteById(source.site)!
    const { full, gone } = source.aloud
    most = Math.max(most, clamp((gone - Math.hypot(site.x - x, site.z - z)) / (gone - full), 0, 1))
  }
  for (const { def, state } of openMissions(campaign.missions, missions)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      const site = shot.listen ? siteById(shot.site ?? '') : undefined
      if (site && Math.hypot(site.x - x, site.z - z) <= (shot.radius ?? 0)) return 1
    }
  }
  return most
}

/** 0..1: how much of it gets through with the view `offDeg` degrees off its bearing. */
export function toneFacing(offDeg: number): number {
  const ahead = (1 + Math.cos((offDeg * Math.PI) / 180)) / 2
  return toneTuning.behind + (1 - toneTuning.behind) * ahead ** toneTuning.focus
}

/** What the radio picks up now, 0..1: the field less the rotors' noise, by where the view points. */
export function toneHeard(field: ToneField, rotorSpeed: number, viewHeadingDeg: number): number {
  const through = field.strength - toneTuning.rotorNoise * clamp(rotorSpeed, 0, 1)
  const heard = Math.max(0, through) * toneFacing(field.bearing - viewHeadingDeg)
  return heard < toneTuning.floor ? 0 : heard
}

/** 0 all static .. 1 a clean tone. It clears up on the way to the source. */
export function toneClarity(strength: number): number {
  const t = clamp((strength - toneTuning.staticAt) / (toneTuning.cleanAt - toneTuning.staticAt), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The beat, 0..1, at `seconds` on any steady clock. */
export function tonePulse(seconds: number): number {
  return Math.max(0, Math.sin((seconds / toneTuning.period) * Math.PI * 2)) ** 6
}
