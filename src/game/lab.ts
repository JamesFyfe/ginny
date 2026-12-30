/**
 * Samples and Percy's lab (docs/percy.md "Lab"). Ginny takes a sample on a
 * `sample` shot, or at a deposit (src/config/deposits.ts), and carries it (one at
 * a time, two with the Drill sampler); the arm takes it automatically on
 * Percy's pad if the sample fits. A mission's sample is analysed in 12.5 real
 * seconds; when the result returns, the mission completes and pays. Any other sample
 * skips the analysis. Only workshop materials add a unit to Percy's store.
 * Upgrades use the units up.
 *
 * A mission's result text is kept in the science team's message log (id
 * `analysis-<sampleId>`), so the board can show it again.
 */
import { missionTuning } from '../config/campaign.ts'
import { depositById, storeTuning } from '../config/deposits.ts'
import { timeTuning } from '../config/time.ts'
import type { Campaign } from './campaign.ts'
import { finds } from './finds.ts'
import { completionText } from './insight.ts'
import { materialById, materialName, scienceOnly, unitsIn, type MaterialCounts } from './materials.ts'
import { markComplete, missionById, missions, recordShot, type MissionDef } from './mission.ts'
import { marsHourSeconds } from './time.ts'
import { carryCapacityFor, storeSlotsFor } from './upgrades.ts'

/** Where a material is found, for the workshop and the Resources window (materials.json `where`). */
export function materialSource(id: string): string {
  return materialById(id)?.where ?? "Percy's lab"
}

/**
 * A sample in Ginny's sample box, waiting for the hand-over. A deposit's sample has
 * `depositId`, its material as `sampleId` and no mission (`missionId` is '').
 */
export type CarriedSample = { sampleId: string; missionId: string; depositId?: string }

/**
 * A mission's sample in Percy's lab. (Saves from when deposits were analysed too may hold a
 * deposit's; stepLab stores those at once.) `readyAt` and `startedAt` are campaign absSeconds.
 */
export type Analysis = CarriedSample & { readyAt: number; startedAt?: number }

/** The material a carried or analysing sample identifies. */
export function sampleMaterial(item: CarriedSample): string | undefined {
  if (item.depositId) return depositById(item.depositId)?.material ?? item.sampleId
  return missionById(missions, item.missionId)?.sample?.material
}

/** Units in Percy's store now. */
export function storeUnits(campaign: Pick<Campaign, 'store'>): number {
  return unitsIn(campaign.store)
}

/** Units Percy's store holds with what is fitted (the Sample rack raises it). */
export function storeSlots(campaign: Pick<Campaign, 'owned'>): number {
  return storeSlotsFor(campaign.owned)
}

function sampleSlots(item: CarriedSample): number {
  return scienceOnly(sampleMaterial(item)) ? 0 : storeTuning.unitsPerSample
}

/** Reserve space for workshop materials while Percy analyses them. */
export function occupiedSlots(campaign: Pick<Campaign, 'store' | 'analyses'>): number {
  return storeUnits(campaign) + campaign.analyses.reduce((sum, item) => sum + sampleSlots(item), 0)
}

/** Units the store can still take, after reserving room for running analyses. */
export function storeRoom(campaign: Pick<Campaign, 'store' | 'owned' | 'analyses'>): number {
  return storeSlots(campaign) - occupiedSlots(campaign)
}

/** Adds `units` of `material` to a store. */
export function addUnits(store: MaterialCounts, material: string, units: number = storeTuning.unitsPerSample): MaterialCounts {
  if (scienceOnly(material)) return store
  return { ...store, [material]: (store[material] ?? 0) + units }
}

/** The Resources window's discard: throws `count` units of `material` out of Percy's store. */
export function discardMaterial(campaign: Campaign, material: string, count = 1): Campaign {
  const have = campaign.store[material] ?? 0
  if (have <= 0 || count <= 0 || materialById(material)?.only) return campaign
  const store = { ...campaign.store }
  if (have - count > 0) store[material] = have - count
  else delete store[material]
  return { ...campaign, store }
}

export type MaterialHistory = Pick<Campaign, 'store' | 'analysed' | 'depositsAnalysed' | 'finds' | 'legacyDiscoveries'>

const analysedMaterials = new Map(missions.flatMap(({ sample }) => sample ? [[sample.id, sample.material] as const] : []))

/**
 * Whether the player has come across a material: it is in the store, or a sample
 * or find of it has been analysed or kept. The Resources window shows the rest as
 * silhouettes.
 */
export function materialFound(campaign: MaterialHistory, id: string): boolean {
  if ((campaign.store[id] ?? 0) > 0 || campaign.legacyDiscoveries?.includes(id)) return true
  if (campaign.analysed.some((sampleId) => analysedMaterials.get(sampleId) === id)) return true
  if (campaign.depositsAnalysed.some((depositId) => depositById(depositId)?.material === id)) return true
  return campaign.finds.some((findId) => finds.some((find) => find.id === findId && find.material === id))
}

export const unknownDeposit = 'Unknown deposit'

/** A sighting or camera tag alone cannot name a material. */
export function depositName(campaign: MaterialHistory, material: string): string {
  return materialFound(campaign, material) ? materialName(material) : unknownDeposit
}

/**
 * Samples of a material Percy has analysed so far, from deposits and missions. A
 * deposit sample still in the box or the lab has been taken but does not count yet.
 */
export function samplesAnalysed(campaign: Pick<Campaign, 'deposits' | 'carried' | 'analyses' | 'analysed'>, material: string): number {
  let count = 0
  for (const [id, taken] of Object.entries(campaign.deposits)) if (depositById(id)?.material === material) count += taken
  for (const item of [...campaign.carried, ...campaign.analyses]) if (item.depositId && sampleMaterial(item) === material) count -= 1
  for (const def of missions) if (def.sample?.material === material && campaign.analysed.includes(def.sample.id)) count += 1
  return Math.max(0, count)
}

/** Insight for the next sample of a material after `before` of them: 10, then 5 each. */
export function sampleInsight(before: number): number {
  const steps = storeTuning.sampleInsight
  return steps[Math.min(Math.max(0, before), steps.length - 1)]
}

/** Where a mission's sample is: in Ginny's box, in Percy's lab, or analysed. Null before it is taken. */
export type SampleStage = 'carried' | 'analysing' | 'analysed'

/** Samples Ginny can still take before a hand-over. */
export function freeSlots(campaign: Pick<Campaign, 'carried' | 'owned'>): number {
  return Math.max(0, carryCapacityFor(campaign.owned) - campaign.carried.length)
}

/** Sealed sample tubes Percy has filled: one per sample handed over. */
export function tubesFilled(campaign: Pick<Campaign, 'analysed' | 'analyses' | 'deposits' | 'carried'>): number {
  const missionAnalyses = campaign.analyses.filter((item) => !item.depositId).length
  const depositTaken = Object.values(campaign.deposits).reduce((total, count) => total + count, 0)
  const depositCarried = campaign.carried.filter((item) => item.depositId).length
  return campaign.analysed.length + missionAnalyses + depositTaken - depositCarried
}

/** Where mission `def`'s sample is now, or null when it has none or it is not taken yet. */
export function sampleStage(
  campaign: Pick<Campaign, 'carried' | 'analyses' | 'analysed'>,
  def: MissionDef,
): SampleStage | null {
  if (!def.sample) return null
  if (campaign.analysed.includes(def.sample.id)) return 'analysed'
  if (campaign.analyses.some((item) => item.missionId === def.id)) return 'analysing'
  if (campaign.carried.some((item) => item.missionId === def.id)) return 'carried'
  return null
}

/** The display name of a sample id, from the mission that takes it; a deposit's is its material's name. */
export function sampleName(sampleId: string, defs: readonly MissionDef[] = missions): string {
  return defs.find((def) => def.sample?.id === sampleId)?.sample?.name ?? materialName(sampleId)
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

/** Ginny carries a sample that Percy's store has room for. */
export function canCollect(campaign: Campaign): boolean {
  if (!campaign.carried.length) return false
  const room = Math.max(0, storeRoom(campaign))
  return campaign.carried.some((item) => sampleSlots(item) <= room)
}

/**
 * Landed on Percy's pad with the rotors stopped: the arm takes every carried sample
 * that fits. Science-only samples always fit. Mission samples go to the lab and
 * other samples are processed immediately. A sample that would not fit stays in the box,
 * with a hint to make room in the Resources window.
 */
export function handOver(campaign: Campaign): Campaign {
  if (campaign.carried.length === 0) return campaign
  let room = Math.max(0, storeRoom(campaign))
  const taken: CarriedSample[] = []
  const kept: CarriedSample[] = []
  for (const item of campaign.carried) {
    const needed = sampleSlots(item)
    if (room >= needed) {
      taken.push(item)
      room -= needed
    } else kept.push(item)
  }
  const slots = storeSlots(campaign)
  const full = `Percy's store is full (${slots}/${slots}). Discard something in Resources (R) to make room.`
  // Auto hand-over retries every tick: do not bump the hint while the same refusal is already showing.
  if (taken.length === 0) return campaign.hint.endsWith(full) ? campaign : { ...campaign, hint: full, hintId: campaign.hintId + 1 }
  const duration = analysisGameSeconds()
  const started: Analysis[] = taken.map((item) => ({
    ...item,
    startedAt: campaign.absSeconds,
    readyAt: campaign.absSeconds + (item.depositId ? 0 : duration),
  }))
  const names = (items: readonly Analysis[]) => items
    .map((item) => (item.depositId ? materialName(item.sampleId) : sampleName(item.sampleId)).toLowerCase())
    .join(' and the ')
  const stored = started.filter((item) => item.depositId && sampleSlots(item) > 0)
  const studied = started.filter((item) => item.depositId && sampleSlots(item) === 0)
  const analysing = started.filter((item) => !item.depositId)
  const line = [
    ...(stored.length > 0 ? [`Percy has stored the ${names(stored)}.`] : []),
    ...(studied.length > 0 ? [`Percy has examined the ${names(studied)}.`] : []),
    ...(analysing.length > 0 ? [`Percy has the ${names(analysing)}: analysis about ${formatLabTime(duration)}.`] : []),
  ].join(' ')
  return {
    ...campaign,
    carried: kept,
    analyses: [...campaign.analyses, ...started],
    // The hand-over is a passing hint, not a logged update.
    hint: kept.length > 0 ? `${line} ${full}` : line,
    hintId: campaign.hintId + 1,
  }
}

/** Whether a sample mission may complete: its analysis is back. Missions without a sample always may. */
export function analysisBack(campaign: Pick<Campaign, 'analysed'>, def: MissionDef): boolean {
  return !def.sample || campaign.analysed.includes(def.sample.id)
}

/**
 * Finishes what the lab is done with: a mission's sample when its analysis is back, any
 * other at once. Workshop materials add a unit to the store, a mission's result is
 * kept in the message log, and its mission completes and pays when its files are all in. Every sample pays a little Insight by how many of its
 * material came before (sampleInsight), a mission's too. The notice is the awards. campaign.ts re-checks the board afterwards, so a result can
 * open the next mission.
 */
export function stepLab(campaign: Campaign): Campaign {
  const isDone = (item: Analysis) => item.depositId !== undefined || item.readyAt <= campaign.absSeconds
  const done = campaign.analyses.filter(isDone)
  if (done.length === 0) return campaign
  let store = campaign.store
  const slots = storeSlots(campaign)
  for (const item of done) {
    const material = sampleMaterial(item)
    // Room was kept for it at the hand-over; the cap only guards odd saves.
    if (material && unitsIn(store) < slots) store = addUnits(store, material)
  }
  let next: Campaign = {
    ...campaign,
    store,
    analyses: campaign.analyses.filter((item) => !isDone(item)),
    analysed: [
      ...campaign.analysed,
      ...done.flatMap((item) => (item.depositId || campaign.analysed.includes(item.sampleId) ? [] : [item.sampleId])),
    ],
  }
  const lines: string[] = []
  const stored: string[] = []
  const science: string[] = []
  const seen: Record<string, number> = {}
  for (const item of done) {
    const deposit = item.depositId ? depositById(item.depositId) : undefined
    const def = item.depositId ? undefined : missionById(missions, item.missionId)
    const material = sampleMaterial(item)
    if ((!deposit && !def?.sample) || !material) continue
    // A mission's sample analysed twice over (an odd save) pays once.
    if (def?.sample && campaign.analysed.includes(def.sample.id)) continue
    const before = seen[material] ?? samplesAnalysed(campaign, material)
    seen[material] = before + 1
    const paid = sampleInsight(before)
    next = { ...next, insight: next.insight + paid }
    // The first two of a material are news; after that it is routine, a passing hint.
    if (before === 0) lines.push(`First ${materialName(material).toLowerCase()} sample. Insight +${paid}.`)
    else if (before === 1) lines.push(`Second ${materialName(material).toLowerCase()} sample. Insight +${paid}.`)
    else if (scienceOnly(material)) science.push(`${materialName(material)}, Insight +${paid}`)
    else stored.push(`${materialName(material)}, Insight +${paid}`)
    if (deposit) {
      if (!next.depositsAnalysed.includes(deposit.id)) next = { ...next, depositsAnalysed: [...next.depositsAnalysed, deposit.id] }
      continue
    }
    if (!def?.sample) continue
    // The result itself is read on the message card; the notice carries only the award.
    const id = `analysis-${def.sample.id}`
    if (!next.messages.some((message) => message.id === id)) {
      next = {
        ...next,
        messages: [...next.messages, { id, text: `Analysis back: ${def.sample.name}. ${def.sample.result}`, at: campaign.absSeconds, read: false }],
      }
    }
    const award = payIfReady(next, def)
    next = award.campaign
    if (award.text) lines.push(award.text)
  }
  if (stored.length || science.length) {
    const hint = [
      stored.length && `In Percy's store: ${stored.join('; ')} (${storeUnits(next)}/${slots}).`,
      science.length && `Analysed: ${science.join('; ')}.`,
    ].filter(Boolean).join(' ')
    next = { ...next, hint, hintId: next.hintId + 1 }
  }
  if (lines.length === 0) return next
  return { ...next, notice: lines.join(' '), logOnly: false, noticeId: next.noticeId + 1 }
}

/** Completes and pays `def` when every shot is in, no file is still sending, and its analysis is back. */
export function completeIfReady(campaign: Campaign, def: MissionDef): Campaign {
  return payIfReady(campaign, def).campaign
}

/** completeIfReady, with the award line ("Black beads complete. Insight +20.") or '' when nothing paid. */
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

/** Game seconds one analysis takes: `missionTuning.analysisRealSeconds` of real time. */
export function analysisGameSeconds(): number {
  return missionTuning.analysisRealSeconds * timeTuning.clockRate
}

/** How far along an analysis is, 0–1. */
export function analysisProgress(item: Analysis, absSeconds: number): number {
  const start = item.startedAt ?? item.readyAt - analysisGameSeconds()
  const span = Math.max(1e-6, item.readyAt - start)
  return Math.min(1, Math.max(0, (absSeconds - start) / span))
}

/** Lab time in Mars hours and minutes, like the clock on the HUD: "2 h", "1.5 h", "6 min". */
export function formatLabTime(seconds: number): string {
  const hours = Math.max(0, seconds) / marsHourSeconds(timeTuning)
  if (hours >= 0.95) {
    const halves = Math.round(hours * 2) / 2
    return `${Number.isInteger(halves) ? halves : halves.toFixed(1)} h`
  }
  return `${Math.max(1, Math.round(hours * 60))} min`
}

/** Board lines for the lab: "Percy: analysing Black beads, 6 min", soonest first. */
export function analysisLines(campaign: Pick<Campaign, 'analyses' | 'absSeconds'>): string[] {
  return [...campaign.analyses]
    .sort((a, b) => a.readyAt - b.readyAt || a.sampleId.localeCompare(b.sampleId))
    .map((item) => `Percy: analysing ${sampleName(item.sampleId)}, ${formatLabTime(item.readyAt - campaign.absSeconds)}`)
}

/** HUD line for the sample box: "Sample box: Impact glass (1/2)", or '' when empty. */
export function sampleBoxLine(campaign: MaterialHistory & Pick<Campaign, 'carried' | 'owned'>): string {
  if (campaign.carried.length === 0) return ''
  const names = campaign.carried.map((item) => {
    if (!item.depositId) return sampleName(item.sampleId)
    return materialFound(campaign, item.sampleId) ? materialName(item.sampleId) : 'Unknown sample'
  })
  return `Sample box: ${names.join(', ')} (${campaign.carried.length}/${carryCapacityFor(campaign.owned)})`
}
