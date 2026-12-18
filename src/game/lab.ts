/**
 * Samples and Percy's lab (docs/percy.md "Lab"). Ginny takes a sample on a
 * `sample` shot and carries it (one at a time, two with the Drill sampler); the
 * arm takes it at the hand-over beside Percy; the analysis runs 5–60 Mars minutes;
 * when it returns, the mission completes and pays, and the sample stays in
 * Percy's store as a material for upgrades.
 *
 * The result text is the notice and is kept in the science team's message log
 * (id `analysis-<sampleId>`), so the board can show it again.
 */
import { timeTuning } from '../config/time.ts'
import type { Campaign } from './campaign.ts'
import { finds } from './finds.ts'
import { completionText } from './insight.ts'
import { markComplete, missionById, missions, recordShot, type MissionDef } from './mission.ts'
import { marsHourSeconds } from './time.ts'
import { carryCapacityFor } from './upgrades.ts'

/**
 * Where an upgrade material comes from, for the workshop: the mission whose sample
 * it is ("Ripple wavelength sample"), or Percy's own finds on the drive.
 */
export function materialSource(id: string): string {
  const def = missions.find((mission) => mission.sample?.id === id)
  if (def) return `${def.title} sample`
  if (finds.some((find) => find.material === id)) return 'Percy may find it on the drive'
  return "Percy's lab"
}

/** A sample in Ginny's sample box, waiting for the hand-over. */
export type CarriedSample = { sampleId: string; missionId: string }

/** A sample in Percy's lab. `readyAt` is campaign absSeconds. */
export type Analysis = { sampleId: string; missionId: string; readyAt: number }

/** Where a mission's sample is: in Ginny's box, in Percy's lab, or analysed. Null before it is taken. */
export type SampleStage = 'carried' | 'analysing' | 'analysed'

/** Samples Ginny can still take before a hand-over. */
export function freeSlots(campaign: Pick<Campaign, 'carried' | 'owned'>): number {
  return Math.max(0, carryCapacityFor(campaign.owned) - campaign.carried.length)
}

/** Sealed sample tubes Percy has filled: one per sample handed over. */
export function tubesFilled(campaign: Pick<Campaign, 'materials' | 'analyses'>): number {
  return campaign.materials.length + campaign.analyses.length
}

/** Where mission `def`'s sample is now, or null when it has none or it is not taken yet. */
export function sampleStage(
  campaign: Pick<Campaign, 'carried' | 'analyses' | 'materials'>,
  def: MissionDef,
): SampleStage | null {
  if (!def.sample) return null
  if (campaign.materials.includes(def.sample.id)) return 'analysed'
  if (campaign.analyses.some((item) => item.missionId === def.id)) return 'analysing'
  if (campaign.carried.some((item) => item.missionId === def.id)) return 'carried'
  return null
}

/** The display name of a sample id, from the mission that takes it. */
export function sampleName(sampleId: string, defs: readonly MissionDef[] = missions): string {
  return defs.find((def) => def.sample?.id === sampleId)?.sample?.name ?? sampleId
}

/**
 * The sample shot `index` of `def` was taken: Ginny now carries it. No file.
 * A mission's sample is taken once: a second press while it is carried, in the
 * lab or analysed changes nothing.
 */
export function takeSample(campaign: Campaign, def: MissionDef, index: number): Campaign {
  if (!def.sample || sampleStage(campaign, def) != null) return campaign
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
    const minutes = missionById(missions, item.missionId)?.sample?.minutes ?? 15
    return { ...item, readyAt: campaign.absSeconds + (minutes / 60) * marsHourSeconds(timeTuning) }
  })
  const names = started.map((item) => sampleName(item.sampleId).toLowerCase())
  const longest = Math.max(...started.map((item) => item.readyAt)) - campaign.absSeconds
  return {
    ...campaign,
    carried: [],
    analyses: [...campaign.analyses, ...started],
    // The player handed it over themselves: a passing hint, not a logged update.
    hint: `Percy has the ${names.join(' and the ')}: analysis about ${formatLabTime(longest)}.`,
    hintId: campaign.hintId + 1,
  }
}

/** Whether a sample mission may complete: its analysis is back. Missions without a sample always may. */
export function analysisBack(campaign: Pick<Campaign, 'materials'>, def: MissionDef): boolean {
  return !def.sample || campaign.materials.includes(def.sample.id)
}

/**
 * Returns analyses that are done: the sample goes into the store, the result
 * is kept in the message log, and its mission completes and pays when its files
 * are all in. The notice is the result, then the award. campaign.ts re-checks
 * the board afterwards, so a result can open the next mission.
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
    // The result itself is read on the message card; the notice carries only the award.
    const id = `analysis-${def.sample.id}`
    if (!next.messages.some((message) => message.id === id)) {
      next = {
        ...next,
        messages: [...next.messages, { id, text: `Analysis back: ${def.sample.name}. ${def.sample.result}`, at: campaign.absSeconds, read: false }],
      }
    }
    const paid = payIfReady(next, def)
    next = paid.campaign
    if (paid.text) lines.push(paid.text)
  }
  if (lines.length === 0) return next
  return { ...next, notice: lines.join(' '), noticeId: next.noticeId + 1 }
}

/** Completes and pays `def` when every shot is in, no file is still sending, and its analysis is back. */
export function completeIfReady(campaign: Campaign, def: MissionDef): Campaign {
  return payIfReady(campaign, def).campaign
}

/** completeIfReady, with the award line ("Spherule patch complete. Insight +26.") or '' when nothing paid. */
export function payIfReady(campaign: Campaign, def: MissionDef): { campaign: Campaign; text: string } {
  const state = campaign.missions.find((mission) => mission.id === def.id)
  if (state?.status !== 'captured') return { campaign, text: '' }
  if (campaign.outbound.some((item) => item.missionId === def.id)) return { campaign, text: '' }
  if (!analysisBack(campaign, def)) return { campaign, text: '' }
  const text = completionText(def.title, def.insight)
  return {
    campaign: { ...campaign, insight: campaign.insight + def.insight, missions: markComplete(campaign.missions, def.id) },
    text,
  }
}

/** Game seconds until the next analysis returns, or null with none running. */
export function analysisEtaSeconds(campaign: Pick<Campaign, 'analyses' | 'absSeconds'>): number | null {
  if (campaign.analyses.length === 0) return null
  return Math.max(0, Math.min(...campaign.analyses.map((item) => item.readyAt)) - campaign.absSeconds)
}

/** Lab time in Mars hours: "2 h", "1.5 h", "40 min". */
export function formatLabTime(seconds: number): string {
  const hours = Math.max(0, seconds) / marsHourSeconds(timeTuning)
  if (hours >= 0.95) {
    const halves = Math.round(hours * 2) / 2
    return `${Number.isInteger(halves) ? halves : halves.toFixed(1)} h`
  }
  return `${Math.max(1, Math.round(hours * 60))} min`
}

/** Board lines for the lab: "Percy: analysing Spherule glass, 2 h", soonest first. */
export function analysisLines(campaign: Pick<Campaign, 'analyses' | 'absSeconds'>): string[] {
  return [...campaign.analyses]
    .sort((a, b) => a.readyAt - b.readyAt)
    .map((item) => `Percy: analysing ${sampleName(item.sampleId)}, ${formatLabTime(item.readyAt - campaign.absSeconds)}`)
}

/** HUD line for the sample box: "Sample box: Spherule glass (1/2)", or '' when empty. */
export function sampleBoxLine(campaign: Pick<Campaign, 'carried' | 'owned'>): string {
  if (campaign.carried.length === 0) return ''
  const names = campaign.carried.map((item) => sampleName(item.sampleId))
  return `Sample box: ${names.join(', ')} (${campaign.carried.length}/${carryCapacityFor(campaign.owned)})`
}
