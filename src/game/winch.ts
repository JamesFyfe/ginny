/**
 * Jobs for the winch ("winch" steps, workSteps.ts): Percy hangs the cargo on, Ginny sets it
 * down, holds it in an opening or hooks it up again. The swing itself is in winchLoad.ts;
 * here a tick only says where the load is. A crash or a reload puts cargo, set-down gear and
 * progress back with the rest of the campaign.
 */
import { cargoTuning, winchRules, winchTuning } from '../config/winch.ts'
import { siteById } from '../config/sites.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { lightShining, sunriseWakeSeconds, type Campaign, type CampaignTick } from './campaign.ts'
import { rotorsTurning } from './flight.ts'
import { overOpening, rimHeight } from './loadGround.ts'
import { focusedMission, isNight, missionById, missions, openShots, type MissionDef, type MissionState, type ShotDef } from './mission.ts'
import { terrainHeight } from './terrain.ts'
import { marsHourSeconds, sunAt } from './time.ts'
import { hasWinch } from './upgrades.ts'
import { openWork, setWork, workDone, workKey, type OpenWork, type WorkResult } from './work.ts'
import type { CargoKind, WorkStep } from './workSteps.ts'

/** What hangs on the winch. A mission that wants several takes them all at once and sets one at a time. */
export type Cargo = { kind: CargoKind; missionId: string; left: number }
/** Cargo standing on the ground where Ginny set it. */
export type PlacedCargo = { kind: CargoKind; missionId: string; index: number; x: number; z: number; at: number }

/** Where the scene's load is, each tick: its lowest point, or the hook's with nothing on it. */
export type WinchReport = {
  x: number
  y: number
  z: number
  /** Line out, m. */
  length: number
  /** Over the ground, m/s. */
  speed: number
  /** Standing on the ground. */
  resting: boolean
  /** Touching the side of an opening. */
  wall: boolean
}

type WinchStep = Extract<WorkStep, { kind: 'winch' }>
type Job = OpenWork<'winch'>

export function stepWinch(campaign: Campaign, tick: CampaignTick): WorkResult {
  let next = loadOnPad(dropUseless(campaign), tick)
  for (const item of openWork(next, 'winch')) {
    const result = doJob(next, item, tick)
    next = result.campaign
    // One at a time: finishing one can change what the hook carries.
    if (result.done) return { campaign: next, done: [{ def: item.def, index: item.index }] }
  }
  return { campaign: next, done: [] }
}

function doJob(campaign: Campaign, item: Job, tick: CampaignTick): { campaign: Campaign; done: boolean } {
  switch (item.step.job) {
    case 'set':
      return setDown(campaign, item, item.shot, item.index, tick)
    case 'probe':
      return holdProbe(campaign, item, tick)
    case 'overnight': {
      const standing = placedFor(campaign, item.def.id, item.step.cargo)
      if (standing) return { campaign, done: nightOver(standing, campaign.absSeconds) }
      // A save from before the winch can be here with no station out: it is set where it belongs first.
      const index = item.def.shots.findIndex((shot) => shot.work?.kind === 'winch' && shot.work.job === 'set')
      const set = item.def.shots[index]
      return set ? { campaign: setDown(campaign, item, set, index, tick).campaign, done: false } : { campaign, done: false }
    }
    case 'collect':
      return hookAgain(campaign, item, tick)
  }
}

/* On Percy's pad */

/** What Percy should hang on the winch for the missions on the board, or null. */
export function cargoWanted(campaign: Campaign): Cargo | null {
  if (!hasWinch(campaign.owned)) return null
  for (const { def, step } of openWork(campaign, 'winch')) {
    const state = campaign.missions.find((item) => item.id === def.id)!
    if (step.job === 'set') return { kind: step.cargo, missionId: def.id, left: setsLeft(def, state, step.cargo) }
    // A station that stands where it was set is waited for, not carried out again.
    if (step.job !== 'probe' && placedFor(campaign, def.id, step.cargo)) continue
    return { kind: step.cargo, missionId: def.id, left: 1 }
  }
  return null
}

/** On the pad with room on the hook and cargo to fetch: Percy is about to hang it on, or is doing so. */
export function loadingCargo(campaign: Campaign): boolean {
  return !campaign.cargo && cargoWanted(campaign) != null
}

const isSet = (shot: ShotDef, kind: CargoKind) => shot.work?.kind === 'winch' && shot.work.job === 'set' && shot.work.cargo === kind

function setsLeft(def: MissionDef, state: MissionState, kind: CargoKind): number {
  return def.shots.filter((shot, index) => isSet(shot, kind) && !state.taken.includes(index)).length
}

/** Campaign.work's key for how long Percy has been loading. */
const loadKey = 'winch/load'

/** Share of Percy's loading done, 0..1. */
export function loadShare(campaign: Pick<Campaign, 'work'>): number {
  return Math.min(1, (campaign.work?.[loadKey] ?? 0) / winchRules.loadSeconds)
}

/** Parked on the pad with the rotors stopped, Percy hangs the cargo on. It always has another. */
function loadOnPad(campaign: Campaign, tick: CampaignTick): Campaign {
  const cargo = tick.onPad === true && !rotorsTurning(tick.rotorSpeed ?? 0) && !campaign.cargo ? cargoWanted(campaign) : null
  const before = campaign.work?.[loadKey] ?? 0
  if (!cargo) return before > 0 ? { ...campaign, work: { ...campaign.work, [loadKey]: 0 } } : campaign
  const seconds = before + tick.dt
  if (seconds < winchRules.loadSeconds) return { ...campaign, work: { ...campaign.work, [loadKey]: seconds } }
  return { ...campaign, cargo, work: { ...campaign.work, [loadKey]: 0 } }
}

/** Cargo for a mission that is over goes back to Percy: nothing is left hanging with no use for it. */
function dropUseless(campaign: Campaign): Campaign {
  const { cargo } = campaign
  if (!cargo) return campaign
  const status = campaign.missions.find((item) => item.id === cargo.missionId)?.status
  return status === 'active' || status === 'available' ? campaign : { ...campaign, cargo: null }
}

/** What hangs from the hook, kg, the hook itself included. */
export function cargoMass(cargo: Pick<Cargo, 'kind' | 'left'> | null | undefined): number {
  return winchTuning.hookMass + (cargo ? cargoTuning[cargo.kind].mass * cargo.left : 0)
}

/* Setting down */

const carries = (campaign: Campaign, item: Job) => campaign.cargo?.missionId === item.def.id && campaign.cargo.kind === item.step.cargo

/** Metres from a load to a step's site, or Infinity for a step without one. */
export function loadDistance(at: { x: number; z: number }, shot: ShotDef): number {
  const site = shot.site ? siteById(shot.site) : undefined
  return site ? Math.hypot(at.x - site.x, at.z - site.z) : Infinity
}

/** Slung clear of Ginny in the air, not just hanging under her as she lands. */
const slung = (tick: CampaignTick): tick is CampaignTick & { winch: WinchReport } =>
  tick.winch != null && tick.airborne === true && tick.winch.length >= winchTuning.slungLength

function setDown(campaign: Campaign, item: Job, shot: ShotDef, index: number, tick: CampaignTick): { campaign: Campaign; done: boolean } {
  const { def, step } = item
  const down =
    carries(campaign, item) &&
    slung(tick) &&
    tick.winch.resting &&
    tick.winch.speed < winchRules.gentle &&
    loadDistance(tick.winch, shot) <= (shot.radius ?? 0)
  const held = count(campaign, def.id, item.index, down ? tick.dt : null)
  if (!down || workDone(held, def.id, item.index) < step.seconds) return { campaign: held, done: false }
  const { cargo, placed } = held
  const stood: PlacedCargo = { kind: step.cargo, missionId: def.id, index, x: tick.winch!.x, z: tick.winch!.z, at: held.absSeconds }
  return {
    campaign: { ...held, cargo: cargo!.left > 1 ? { ...cargo!, left: cargo!.left - 1 } : null, placed: [...(placed ?? []), stood] },
    done: true,
  }
}

/** Adds `dt` to a step's count, or starts it again with null. */
function count(campaign: Campaign, missionId: string, index: number, dt: number | null): Campaign {
  const before = workDone(campaign, missionId, index)
  if (dt == null) return before === 0 ? campaign : setWork(campaign, missionId, index, 0)
  return setWork(campaign, missionId, index, before + dt)
}

/* Holding a probe in an opening */

export type ProbeState = 'away' | 'above' | 'wall' | 'day' | 'dark' | 'held'

/** Where the probe is, for the count and the board: only `held` counts. */
export function probeState(campaign: Campaign, shot: ShotDef, winch: WinchReport): ProbeState {
  if (loadDistance(winch, shot) > (shot.radius ?? 0) || overOpening(winch.x, winch.z, terrainTuning) >= 0) return 'away'
  if (winch.y > rimHeight(winch.x, winch.z, terrainTuning) - winchRules.probeBelow) return 'above'
  if (winch.wall || winch.resting) return 'wall'
  if (shot.night && !isNight(sunAt(campaign.absSeconds, timeTuning).elevation)) return 'day'
  if (shot.light && !lightShining(campaign)) return 'dark'
  return 'held'
}

const slipKey = (missionId: string, index: number) => `${workKey(missionId, index)}/slip`

function holdProbe(campaign: Campaign, item: Job, tick: CampaignTick): { campaign: Campaign; done: boolean } {
  const { def, index, shot, step } = item
  const state = carries(campaign, item) && slung(tick) ? probeState(campaign, shot, tick.winch) : 'away'
  const key = slipKey(def.id, index)
  const slipped = campaign.work?.[key] ?? 0
  if (state === 'held') {
    const held = count(campaign, def.id, index, tick.dt)
    const steady = slipped > 0 ? { ...held, work: { ...held.work, [key]: 0 } } : held
    return { campaign: steady, done: workDone(steady, def.id, index) >= step.seconds }
  }
  if (workDone(campaign, def.id, index) === 0) return { campaign, done: false }
  // A short slip only pauses the count. Touching the side, or a long one, starts it again.
  const slip = slipped + tick.dt
  const over = state === 'wall' || slip > winchRules.slipSeconds
  const next = over ? count(campaign, def.id, index, null) : campaign
  return { campaign: { ...next, work: { ...next.work, [key]: over ? 0 : slip } }, done: false }
}

/* Out overnight */

/** The gear this mission has standing on the ground, if any. */
export function placedFor(campaign: Pick<Campaign, 'placed'>, missionId: string, kind: CargoKind): PlacedCargo | undefined {
  return campaign.placed?.find((item) => item.missionId === missionId && item.kind === kind)
}

/** When its night is over: the first morning with a few hours of dark behind it. */
export function nightEnds(placed: Pick<PlacedCargo, 'at'>): number {
  const from = placed.at + winchRules.nightHours * marsHourSeconds(timeTuning)
  return from + sunriseWakeSeconds(from)
}

function nightOver(placed: PlacedCargo, now: number): boolean {
  return now >= nightEnds(placed) - 1
}

/** The nights that ended while Ginny slept or waited, with no live ticks to see them. */
export function stepNights(campaign: Campaign): WorkResult['done'] {
  if (!campaign.placed?.length) return []
  return openWork(campaign, 'winch').filter(({ def, step }) => {
    const standing = step.job === 'overnight' ? placedFor(campaign, def.id, step.cargo) : undefined
    return standing != null && nightOver(standing, campaign.absSeconds)
  })
}

/**
 * What the mission on the board is waiting for with Ginny: `morning` while its gear stands
 * out for the night, `dark` when its next step can only be done at night and she is ready
 * for it. Null when there is something to do now.
 */
export function waitsFor(campaign: Campaign): 'morning' | 'dark' | null {
  const item = focusedMission(campaign.missions, missions, campaign.focus)
  if (!item) return null
  const steps = openShots(item.def, item.state).map((index) => item.def.shots[index])
  if (steps.length === 0) return null
  const standing = (step: WinchStep) => step.job === 'overnight' && placedFor(campaign, item.def.id, step.cargo) != null
  if (steps.every(({ work }) => work?.kind === 'winch' && standing(work))) return 'morning'
  if (!steps.every((shot) => shot.night) || isNight(sunAt(campaign.absSeconds, timeTuning).elevation)) return null
  const ready = !loadingCargo(campaign) && item.def.shots.every((shot) => shot.work?.kind !== 'winch' || hasWinch(campaign.owned))
  return ready ? 'dark' : null
}

/* Hooking it again */

/** The hoop on top of gear standing on the ground, which the hook has to reach. */
export function hoopOf(placed: Pick<PlacedCargo, 'x' | 'z'>): { x: number; y: number; z: number } {
  return { x: placed.x, y: terrainHeight(placed.x, placed.z, terrainTuning) + winchRules.hoopHeight, z: placed.z }
}

function hookAgain(campaign: Campaign, item: Job, tick: CampaignTick): { campaign: Campaign; done: boolean } {
  const { def, index, step } = item
  // Nothing out there to fetch, but one on the hook (an odd save): that will do.
  if (carries(campaign, item)) return { campaign, done: true }
  const standing = placedFor(campaign, def.id, step.cargo)
  if (!standing || campaign.cargo || !slung(tick)) return { campaign: count(campaign, def.id, index, null), done: false }
  const hoop = hoopOf(standing)
  const near =
    Math.hypot(tick.winch.x - hoop.x, tick.winch.z - hoop.z) <= winchRules.hookReach && Math.abs(tick.winch.y - hoop.y) <= winchRules.hookHeight
  const held = count(campaign, def.id, index, near ? tick.dt : null)
  if (!near || workDone(held, def.id, index) < step.seconds) return { campaign: held, done: false }
  return {
    campaign: {
      ...held,
      cargo: { kind: step.cargo, missionId: def.id, left: 1 },
      placed: held.placed!.filter((other) => other !== standing),
    },
    done: true,
  }
}

/** The mission a load belongs to, for the board and the scene. */
export function cargoMission(cargo: Cargo): MissionDef | undefined {
  return missionById(missions, cargo.missionId)
}
