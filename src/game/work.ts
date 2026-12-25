/**
 * Runs the worked steps (workSteps.ts) each live tick: every mechanic moves its own state on
 * and says which steps that finished. campaign.ts files and pays them.
 */
import type { Campaign, CampaignTick } from './campaign.ts'
import { missions, openMissions, openShots, type MissionDef, type ShotDef } from './mission.ts'
import type { WorkKind, WorkStep } from './workSteps.ts'
import { stepRotorWash } from './rotorWash.ts'
import { stepVideo } from './video.ts'
import { stepRadar } from './radar.ts'
import { stepWinch } from './winch.ts'

export type OpenWork<K extends WorkKind = WorkKind> = {
  def: MissionDef
  index: number
  shot: ShotDef
  step: Extract<WorkStep, { kind: K }>
}

/** What a mechanic's step gives back: the campaign moved on, and the steps now done. */
export type WorkResult = { campaign: Campaign; done: { def: MissionDef; index: number }[] }

/** The open steps of one kind on the board, urgent missions included. */
export function openWork<K extends WorkKind>(campaign: Pick<Campaign, 'missions'>, kind: K): OpenWork<K>[] {
  const found: OpenWork<K>[] = []
  for (const { def, state } of openMissions(campaign.missions, missions)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      if (shot.work?.kind === kind) found.push({ def, index, shot, step: shot.work as OpenWork<K>['step'] })
    }
  }
  return found
}

/** Campaign.work's key for a step. */
export function workKey(missionId: string, index: number): string {
  return `${missionId}/${index}`
}

/** How far along a worked step is, in its own measure (seconds held, or a share). */
export function workDone(campaign: Pick<Campaign, 'work'>, missionId: string, index: number): number {
  return campaign.work?.[workKey(missionId, index)] ?? 0
}

export function setWork(campaign: Campaign, missionId: string, index: number, value: number): Campaign {
  return { ...campaign, work: { ...campaign.work, [workKey(missionId, index)]: value } }
}

/** `finish` files each done step before the next mechanic looks at the board. */
export function stepWork(campaign: Campaign, tick: CampaignTick, finish: (campaign: Campaign, done: WorkResult['done']) => Campaign): Campaign {
  let next = campaign
  for (const step of [stepRotorWash, stepVideo, stepRadar, stepWinch]) {
    const result = step(next, tick)
    next = result.done.length > 0 ? finish(result.campaign, result.done) : result.campaign
  }
  return next
}
