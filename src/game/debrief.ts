/**
 * Mission context and the debrief window (docs/missions.md, docs/story.md).
 * Each mission has a `why` (the science team's reason for picking it, shown at
 * the top of the briefing) and a `learned` (what it told us, shown in the
 * debrief) in src/content/missionStory.json.
 *
 * When a chain or urgent mission completes, a debrief is queued on the campaign:
 * Insight and materials gained, the battery Ginny spent while it was open, what
 * Percy found in the sample, any science-team message that came with it and the upgrades it opened. The award line goes
 * to the log (read), so the corner toasts do not repeat what the window says.
 */
import storyJson from '../content/missionStory.json'
import { storeTuning } from '../config/deposits.ts'
import type { Campaign } from './campaign.ts'
import { completionText } from './insight.ts'
import type { MaterialCounts } from './materials.ts'
import { missionById, missions, type MissionState } from './mission.ts'
import { fullBattery } from './power.ts'
import { messageDefs } from './story.ts'
import { newlyOffered, powerFor } from './upgrades.ts'

export type MissionStory = { why: string; learned: string }

/** A finished mission waiting in the debrief window. Saved. */
export type Debrief = {
  missionId: string
  /** Campaign seconds it completed. */
  at: number
  insight: number
  /** Units added to Percy's store with it (a sample mission's material). */
  materials: MaterialCounts
  /** Energy Ginny's battery spent while the mission was on the board, Wh. */
  spentWh: number
  /** Her full pack at completion, Wh, for the percentage. */
  packWh: number
  /** What Percy found in the sample, for sample missions. */
  analysis?: string
  /** Science-team messages that came with it, oldest first. */
  team: string[]
  /** Upgrades the workshop offers from now on because of it, by id. Absent when there are none. */
  upgrades?: string[]
}

export function parseMissionStory(raw: unknown): Record<string, MissionStory> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('missionStory must be an object')
  const out: Record<string, MissionStory> = {}
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    const { why, learned } = (entry ?? {}) as Record<string, unknown>
    if (typeof why !== 'string' || !why) throw new Error(`missionStory.${id}: "why" must be a non-empty string`)
    if (typeof learned !== 'string' || !learned) throw new Error(`missionStory.${id}: "learned" must be a non-empty string`)
    out[id] = { why, learned }
  }
  return out
}

const stories = parseMissionStory(storyJson)

/** The why and learned lines for mission `id`, or null when it has none. */
export function missionStory(id: string): MissionStory | null {
  return stories[id] ?? null
}

const openStatuses = new Set<MissionState['status']>(['available', 'active', 'captured'])

/**
 * Adds `drainWh` (what Ginny's battery just lost) to every mission on the board,
 * and forgets missions that are no longer open (completed ones are read first by
 * fileDebriefs).
 */
export function spendBattery(campaign: Campaign, drainWh: number): Campaign {
  const open = campaign.missions.filter((state) => openStatuses.has(state.status))
  const before = campaign.missionSpend
  const spend: Record<string, number> = {}
  for (const state of open) spend[state.id] = (before[state.id] ?? 0) + Math.max(0, drainWh)
  const same =
    Object.keys(spend).length === Object.keys(before).length && Object.entries(spend).every(([id, wh]) => before[id] === wh)
  return same ? campaign : { ...campaign, missionSpend: spend }
}

/** Science-team message ids that belong in mission `id`'s debrief: its analysis and story messages. */
function debriefMessageIds(id: string): string[] {
  const def = missionById(missions, id)
  const sampleId = def?.sample?.id
  const story = messageDefs
    .filter((msg) => (msg.on.kind === 'mission-complete' && msg.on.id === id) || (msg.on.kind === 'analysis-done' && msg.on.sampleId === sampleId))
    .map((msg) => msg.id)
  return sampleId ? [`analysis-${sampleId}`, ...story] : story
}

/** True for a message the debrief window shows (a mission's analysis or its story message), not the corner toasts. */
export function waitsForDebrief(messageId: string): boolean {
  if (messageId.startsWith('analysis-')) return true
  const def = messageDefs.find((msg) => msg.id === messageId)
  return def != null && (def.on.kind === 'mission-complete' || def.on.kind === 'analysis-done')
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Queues a debrief for every mission that completed between `before` and `after`
 * (not the ending, which plays instead). Its award leaves the notice and goes to
 * the log already read; its messages are marked read, since the window shows them.
 */
export function fileDebriefs(before: Campaign, after: Campaign): Campaign {
  if (after === before) return after
  const fresh = after.missions.filter(
    (state) => state.status === 'complete' && before.missions.find((item) => item.id === state.id)?.status !== 'complete',
  )
  if (fresh.length === 0) return after
  let { notice, log, messages } = after
  const debriefs = [...after.debriefs]
  const packWh = fullBattery(powerFor(after))
  // Told once, in the first of the windows, when several missions finish together.
  let offers = newlyOffered(before, after).map((def) => def.id)
  for (const state of fresh) {
    const def = missionById(missions, state.id)
    if (!def || def.ending) continue
    const ids = debriefMessageIds(def.id)
    const team = ids
      .filter((id) => !id.startsWith('analysis-'))
      .flatMap((id) => messages.filter((msg) => msg.id === id).map((msg) => msg.text))
    messages = messages.map((msg) => (ids.includes(msg.id) && !msg.read ? { ...msg, read: true } : msg))
    const materials: MaterialCounts = def.sample ? { [def.sample.material]: storeTuning.unitsPerSample } : {}
    debriefs.push({
      missionId: def.id,
      at: after.absSeconds,
      insight: def.insight,
      materials,
      spentWh: before.missionSpend[def.id] ?? after.missionSpend[def.id] ?? 0,
      packWh,
      ...(def.sample ? { analysis: def.sample.result } : {}),
      team,
      ...(offers.length > 0 ? { upgrades: offers } : {}),
    })
    offers = []
    if (after.noticeId !== before.noticeId) {
      const award = new RegExp(`${escapeRegExp(def.title)} complete( \\(playtest\\))?\\.( Insight \\+\\d+\\.)?`, 'g')
      notice = notice.replace(award, '').replace(/\s+/g, ' ').trim()
    }
    const last = log[log.length - 1]
    log = [...log, { id: (last?.id ?? 0) + 1, text: completionText(def.title, def.insight), at: after.absSeconds, read: true }]
  }
  const missionSpend = { ...after.missionSpend }
  for (const state of fresh) delete missionSpend[state.id]
  return { ...after, notice, log, messages, debriefs, missionSpend }
}

/** The debrief window was closed: the next one, if any, shows. */
export function closeDebrief(campaign: Campaign): Campaign {
  if (campaign.debriefs.length === 0) return campaign
  return { ...campaign, debriefs: campaign.debriefs.slice(1) }
}

/** Battery used for the window: "12 Wh" (one decimal under 10) and "18% of the pack". */
export function spendText(debrief: Pick<Debrief, 'spentWh' | 'packWh'>): { wh: string; pack: string } {
  const wh = Math.max(0, debrief.spentWh)
  const pct = debrief.packWh > 0 ? Math.round((wh / debrief.packWh) * 100) : 0
  return { wh: `${wh < 10 ? wh.toFixed(1) : Math.round(wh)} Wh`, pack: `${pct}% of the pack` }
}
