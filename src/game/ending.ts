/** The ending's clock, and what the campaign is like once Ginny is back from it. */
import { endingTuning, film, type FilmScene } from '../config/ending.ts'
import { giftId } from '../config/gift.ts'
import { sites } from '../config/sites.ts'
import { timeTuning } from '../config/time.ts'
import { isEnded, refreshMissions, tellStory, type Campaign } from './campaign.ts'
import { missions } from './mission.ts'
import { fullBattery } from './power.ts'
import { marsHourSeconds, secondsToSunrise } from './time.ts'
import { powerFor } from './upgrades.ts'

export type FilmMoment = {
  scene: FilmScene
  /** Seconds into the scene, and its share done, 0..1. */
  at: number
  share: number
  /** How far Ginny's sight is open, 0 black to 1 clear. */
  sight: number
}

export const filmLength = film.reduce((sum, part) => sum + part.seconds, 0)

/** When a scene starts, seconds into the film. */
export function sceneStart(scene: FilmScene): number {
  let start = 0
  for (const part of film) {
    if (part.scene === scene) return start
    start += part.seconds
  }
  return start
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** How long a blink lasts, seconds, and how much sight is left in the middle of it. */
const blink = { seconds: 1.1, least: 0.04 }

export function filmAt(time: number): FilmMoment {
  let start = 0
  for (const part of film) {
    const last = part === film[film.length - 1]
    if (time < start + part.seconds || last) {
      const at = Math.min(part.seconds, Math.max(0, time - start))
      const share = at / part.seconds
      let sight = 0
      if (part.open > 0) {
        sight = Math.min(smooth(at / part.open), smooth((part.seconds - at) / part.shut))
        for (const when of part.blinks) sight *= blink.least + (1 - blink.least) * smooth(Math.abs(at - when * part.seconds) / (blink.seconds / 2))
      }
      return { scene: part.scene, at, share, sight }
    }
    start += part.seconds
  }
  return { scene: 'gone', at: 0, share: 1, sight: 0 }
}

/** Ginny is changed for good, however the ending was reached. Also for games that finished before there was a gift. */
export function withGift(campaign: Campaign): Campaign {
  const has = campaign.owned.includes(giftId)
  if (isEnded(campaign) === has) return campaign
  return { ...campaign, owned: has ? campaign.owned.filter((id) => id !== giftId) : [...campaign.owned, giftId] }
}

/** Some sols later, early in the morning, on the summit: the last mission done and Ginny glowing green. */
export function wakeFromEnding(campaign: Campaign): Campaign {
  const last = missions.find((def) => def.ending)
  if (!last) return campaign
  const later = campaign.absSeconds + (endingTuning.solsAway - 1) * timeTuning.solSeconds
  const morning = later + (secondsToSunrise(later, timeTuning) ?? 0) + endingTuning.hoursAfterSunrise * marsHourSeconds(timeTuning)
  const rim = sites['summit-rim']
  const back = withGift({
    ...campaign,
    absSeconds: morning,
    missions: campaign.missions.map((state) =>
      state.id === last.id ? { ...state, status: 'complete' as const, taken: last.shots.map((_, index) => index) } : state),
    focus: campaign.focus === last.id ? null : campaign.focus,
    panelDust: 0,
    legDamage: 0,
    // Clear air to come back to.
    storms: campaign.storms && { count: campaign.storms.count, wait: campaign.storms.wait, at: null, fromDeg: campaign.storms.fromDeg },
    spawn: { x: rim.x, z: rim.z, yaw: endingYaw },
    landed: true,
    // Ginny gives off light enough.
    lightOn: false,
    peakAgl: 0,
    cargo: null,
    listened: undefined,
    collecting: undefined,
    chargeLink: undefined,
  })
  return tellStory(campaign, refreshMissions({ ...back, batteryWh: fullBattery(powerFor(back)) }))
}

/** Facing west over the crater's low side, toward the plains and Percy, with the sunrise behind. */
const endingYaw = 1.25
