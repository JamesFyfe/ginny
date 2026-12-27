/**
 * The meteorite that lands near Percy in the foothills (docs/missions.md, "The meteorite").
 * It falls once a game, on a night Ginny is parked between missions, and opens a mission that
 * never expires. Only the time of the impact is kept (Campaign.meteorite): the fireball, the
 * dust and the crater all follow from it and the clock. campaign.ts calls these.
 */
import { meteoriteLook, meteoriteTuning } from '../config/meteorite.ts'
import { sites, type SiteId } from '../config/sites.ts'
import { timeTuning } from '../config/time.ts'
import { conditionEvents } from '../config/urgent.ts'
import type { Campaign } from './campaign.ts'
import { bearingTo, compassPoint } from './compass.ts'
import { lockReasons, missionById, missions } from './mission.ts'
import { addSeconds, sunAt } from './time.ts'

const tuning = meteoriteTuning
const event = conditionEvents.find((item) => item.when === 'meteorite')
/** It never falls before Percy has reached this stop. */
export const meteoriteMinStop = event?.minStop ?? Infinity
const lastMission = missions.find((def) => def.ending)?.id

export const impactSite = sites[tuning.site as SiteId]
export const pieceSite = sites[tuning.pieceSite as SiteId]

export type MeteoriteState = {
  /** When it hits, absSeconds. */
  at: number
}

type Sky = Pick<Campaign, 'missions' | 'absSeconds' | 'rover' | 'storms' | 'finds' | 'meteorite'>
type Spot = { x: number; z: number } | null | undefined

/** Real seconds since the impact, negative before it, or null while none is on its way. */
export function sinceImpact(campaign: Pick<Campaign, 'meteorite' | 'absSeconds'>): number | null {
  return campaign.meteorite ? (campaign.absSeconds - campaign.meteorite.at) / timeTuning.clockRate : null
}

/** On its way or just down, with the mission yet to open: Ginny stays awake for it. */
export function meteoriteFalling(campaign: Pick<Campaign, 'meteorite' | 'finds'>): boolean {
  return campaign.meteorite != null && !campaign.finds.includes(tuning.find)
}

/**
 * Whether one could fall now but for the light: far enough along, Ginny between missions, and
 * nothing else going on. Not once the last mission is on the board, as with storms and Phobos.
 */
function mayFall(campaign: Sky): boolean {
  if (campaign.meteorite || campaign.finds.includes(tuning.find)) return false
  if (campaign.rover.stop < meteoriteMinStop || campaign.rover.stuck || campaign.storms?.at != null) return false
  return campaign.missions.every((state) => {
    if (state.id === lastMission) return state.status === 'locked'
    if (missionById(missions, state.id)?.urgent) return state.status !== 'available' && state.status !== 'active' && state.status !== 'captured'
    return state.status !== 'active' && state.status !== 'captured'
  })
}

function dark(absSeconds: number): boolean {
  return sunAt(absSeconds, timeTuning).elevation <= (-tuning.sunBelow * Math.PI) / 180
}

/** The meteorite is due: it hits `lead` seconds from now. `craft` is where Ginny is parked, when known. */
export function meteoriteDue(campaign: Sky & Pick<Campaign, 'landed'>, craft?: Spot): boolean {
  if (campaign.landed === false || !mayFall(campaign) || !dark(campaign.absSeconds)) return false
  return !craft || Math.hypot(craft.x - impactSite.x, craft.z - impactSite.z) >= tuning.clearOf
}

/** The campaign with one on its way. */
export function dropMeteorite<T extends Pick<Campaign, 'absSeconds' | 'meteorite'>>(campaign: T): T {
  return { ...campaign, meteorite: { at: addSeconds(campaign.absSeconds, tuning.lead * timeTuning.clockRate) } }
}

/** The mission may open: the dust is up and the thump has been heard. */
export function meteoriteDown(campaign: Pick<Campaign, 'meteorite' | 'absSeconds' | 'finds'>): boolean {
  const since = sinceImpact(campaign)
  return since != null && since >= tuning.missionAfter && !campaign.finds.includes(tuning.find)
}

/** The fireball lit up between `before` and `now`, real seconds since the impact. */
export function lightsUp(before: number | null, now: number | null): boolean {
  return now != null && now >= -tuning.burn && now < 0 && (before == null || before < -tuning.burn)
}

/** What the player is told as it lights up: which way to look from where Ginny is, to see the last of its fall. */
export function fireballNotice(from: { x: number; z: number }): string {
  return `Fireball in the sky! Look ${compassPoint(bearingTo(from.x, from.z, impactSite.x + meteoriteLook.from.x / 4, impactSite.z + meteoriteLook.from.z / 4))}.`
}

/**
 * The next chain mission waits on nothing but the meteorite, and the board is empty: game seconds
 * until the sky is dark enough for it, 0 when it is. Null when something else is in the way.
 */
export function waitForDark(campaign: Sky & Pick<Campaign, 'owned'>): number | null {
  if (!mayFall(campaign) || campaign.missions.some((state) => state.status === 'available')) return null
  const waiting = missions.some((def) => {
    if (def.urgent || !def.finds.includes(tuning.find)) return false
    if (campaign.missions.find((state) => state.id === def.id)?.status !== 'locked') return false
    return lockReasons(def, campaign.missions, campaign.rover.stop, campaign.owned, [...campaign.finds, tuning.find]).length === 0
  })
  if (!waiting) return null
  if (dark(campaign.absSeconds)) return 0
  const step = 60
  for (let wait = step; wait < timeTuning.solSeconds; wait += step) if (dark(addSeconds(campaign.absSeconds, wait))) return wait
  return null
}

/** Seconds after the impact that its thump reaches a listener `metres` away. */
export function thumpDelay(metres: number): number {
  return Math.min(tuning.latest, metres / tuning.soundSpeed)
}

/** The only piece of it is still lying out there: Ginny has not picked it up, or it was lost again. */
export function pieceOut(campaign: Pick<Campaign, 'missions' | 'analysed'>): boolean {
  const def = missionById(missions, tuning.mission)
  const id = def?.sample?.id
  if (!def || !id) return false
  const taken = campaign.missions.find((state) => state.id === def.id)?.taken ?? []
  return !campaign.analysed.includes(id) && !taken.includes(def.shots.findIndex((shot) => shot.sample != null))
}
