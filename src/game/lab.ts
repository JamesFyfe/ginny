/**
 * Samples and Percy's lab (docs/percy.md "Lab"). Ginny takes a sample on a
 * `sample` shot and carries it (one at a time, two with the Drill sampler); the
 * arm takes it at the hand-over beside Percy; the analysis runs 1–4 game hours;
 * when it returns, the mission completes and pays, and the sample stays in
 * Percy's store as a material for upgrades.
 *
 * Phase A contract: a minimal working version. The samples workstream owns this
 * file and refines it (notices, the board line, edge cases, tests).
 */
import { timeTuning } from '../config/time.ts'
import type { Campaign } from './campaign.ts'
import { insightOnDelivery } from './insight.ts'
import { markComplete, missionById, missions, recordShot, type MissionDef } from './mission.ts'
import { clockAt, marsHourSeconds } from './time.ts'
import { carryCapacityFor } from './upgrades.ts'

/** A sample in Ginny's sample box, waiting for the hand-over. */
export type CarriedSample = { sampleId: string; missionId: string }

/** A sample in Percy's lab. `readyAt` is campaign absSeconds. */
export type Analysis = { sampleId: string; missionId: string; readyAt: number }

/** Samples Ginny can still take before a hand-over. */
export function freeSlots(campaign: Pick<Campaign, 'carried' | 'owned'>): number {
  return Math.max(0, carryCapacityFor(campaign.owned) - campaign.carried.length)
}

/** Sealed sample tubes Percy has filled: one per sample handed over. */
export function tubesFilled(campaign: Pick<Campaign, 'materials' | 'analyses'>): number {
  return campaign.materials.length + campaign.analyses.length
}

/** The sample shot `index` of `def` was taken: Ginny now carries it. No file. */
export function takeSample(campaign: Campaign, def: MissionDef, index: number): Campaign {
  if (!def.sample) return campaign
  return {
    ...campaign,
    missions: recordShot(campaign.missions, def, index),
    carried: [...campaign.carried, { sampleId: def.sample.id, missionId: def.id }],
  }
}

/** Landed beside Percy with the rotors stopped: the arm takes every carried sample into the lab. */
export function handOver(campaign: Campaign): Campaign {
  if (campaign.carried.length === 0) return campaign
  const started: Analysis[] = campaign.carried.map((item) => {
    const hours = missionById(missions, item.missionId)?.sample?.hours ?? 1
    return { ...item, readyAt: campaign.absSeconds + hours * marsHourSeconds(timeTuning) }
  })
  const names = started.map((item) => missionById(missions, item.missionId)?.sample?.name ?? 'sample')
  return {
    ...campaign,
    carried: [],
    analyses: [...campaign.analyses, ...started],
    notice: `Percy's arm took the ${names.join(' and the ')}. Analysis under way.`,
    noticeId: campaign.noticeId + 1,
  }
}

/** Whether a sample mission may complete: its analysis is back. Missions without a sample always may. */
export function analysisBack(campaign: Pick<Campaign, 'materials'>, def: MissionDef): boolean {
  return !def.sample || campaign.materials.includes(def.sample.id)
}

/**
 * Returns analyses that are done: the sample goes into the store, and its
 * mission completes and pays when its files are all in. The result text is the notice.
 */
export function stepLab(campaign: Campaign): Campaign {
  const done = campaign.analyses.filter((item) => item.readyAt <= campaign.absSeconds)
  if (done.length === 0) return campaign
  let next: Campaign = {
    ...campaign,
    analyses: campaign.analyses.filter((item) => item.readyAt > campaign.absSeconds),
    materials: [...campaign.materials, ...done.map((item) => item.sampleId).filter((id) => !campaign.materials.includes(id))],
  }
  const lines: string[] = []
  for (const item of done) {
    const def = missionById(missions, item.missionId)
    if (!def?.sample) continue
    lines.push(`Analysis back: ${def.sample.name}. ${def.sample.result}`)
    next = completeIfReady(next, def)
  }
  return { ...next, notice: lines.join(' '), noticeId: next.noticeId + 1 }
}

/** Completes and pays `def` when every shot is in, no file is still sending, and its analysis is back. */
export function completeIfReady(campaign: Campaign, def: MissionDef): Campaign {
  const state = campaign.missions.find((mission) => mission.id === def.id)
  if (state?.status !== 'captured') return campaign
  if (campaign.outbound.some((item) => item.missionId === def.id)) return campaign
  if (!analysisBack(campaign, def)) return campaign
  const award = insightOnDelivery({
    base: def.insight,
    bonus: def.bonusInsight,
    deliveredSol: clockAt(campaign.absSeconds, timeTuning).sol,
    targetSol: clockAt(state.availableAt ?? campaign.absSeconds, timeTuning).sol + def.bonusSols,
  })
  return { ...campaign, insight: campaign.insight + award.total, missions: markComplete(campaign.missions, def.id) }
}

/** Game seconds until the next analysis returns, or null with none running. */
export function analysisEtaSeconds(campaign: Pick<Campaign, 'analyses' | 'absSeconds'>): number | null {
  if (campaign.analyses.length === 0) return null
  return Math.max(0, Math.min(...campaign.analyses.map((item) => item.readyAt)) - campaign.absSeconds)
}

