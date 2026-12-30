/**
 * The field journal (src/content/journal.json): a page for every material and every
 * discovery, in Resources. A page is never lost once it is there: a discovery's opens when
 * its mission is complete, a material's when Percy has named the material.
 */
import journalJson from '../content/journal.json'
import type { Campaign } from './campaign.ts'
import { materialFound } from './lab.ts'
import { materialById, type MaterialDef } from './materials.ts'
import { missionById, missions } from './mission.ts'
import { materialIdentified } from './waypoints.ts'

/** A note written on the drawing, with a line to what it names. On the drawing's 160 × 100 grid. */
export type JournalLabel = { text: string; at: [number, number]; to: [number, number] }

export type JournalEntry = {
  id: string
  /** The heading it is under. Entries of a chapter are together in the file. */
  chapter: string
  /** The mission that made the discovery. A material can be found before it, so its page shows `finding` only after. */
  mission: string
  finding: string
  /** Where something like it is found at home. */
  earth: string
  labels: JournalLabel[]
} & ({ material: string; /** The mission itself names the material, with no sample: its page opens then too. */ namedByMission?: boolean } | { material?: undefined; name: string; what: string })

export type JournalPage = {
  id: string
  chapter: string
  name: string
  what: string
  earth: string
  labels: JournalLabel[]
  /** What Ginny and Percy learned, and the mission's title. */
  finding?: string
  mission?: string
  material?: MaterialDef
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPoint(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((each) => typeof each === 'number')
}

export function parseJournal(raw: unknown): JournalEntry[] {
  if (!Array.isArray(raw)) throw new Error('journal must be an array')
  const seen = new Set<string>()
  return raw.map((entry, index) => {
    if (!isRecord(entry)) throw new Error(`journal[${index}] must be an object`)
    const text = (key: string) => {
      const value = entry[key]
      if (typeof value !== 'string' || value.length === 0) throw new Error(`journal[${index}]: "${key}" must be a non-empty string`)
      return value
    }
    const id = text('id')
    if (seen.has(id)) throw new Error(`journal: duplicate id "${id}"`)
    seen.add(id)
    if (!Array.isArray(entry.labels)) throw new Error(`journal[${index}]: "labels" must be an array`)
    const labels = entry.labels.map((label: unknown): JournalLabel => {
      if (!isRecord(label) || typeof label.text !== 'string' || !isPoint(label.at) || !isPoint(label.to)) {
        throw new Error(`journal[${index}]: a label needs "text", "at" and "to"`)
      }
      return { text: label.text, at: label.at, to: label.to }
    })
    const shared = { id, chapter: text('chapter'), mission: text('mission'), finding: text('finding'), earth: text('earth'), labels }
    return entry.material === undefined ? { ...shared, name: text('name'), what: text('what') } : {
          ...shared,
          material: text('material'),
          ...(entry.namedByMission === true ? { namedByMission: true } : {}),
        }
  })
}

export const journal: readonly JournalEntry[] = Object.freeze(parseJournal(journalJson))

export type JournalHistory = Parameters<typeof materialFound>[0] & Pick<Campaign, 'missions' | 'identified'>

/** The pages written so far, in the journal's order. */
export function journalPages(campaign: JournalHistory, entries: readonly JournalEntry[] = journal): JournalPage[] {
  const complete = new Set(campaign.missions.filter((state) => state.status === 'complete').map((state) => state.id))
  return entries.flatMap((entry): JournalPage[] => {
    const { id, chapter, earth, labels } = entry
    const learned = complete.has(entry.mission) ? { finding: entry.finding, mission: missionById(missions, entry.mission)?.title } : {}
    if (entry.material === undefined) {
      return complete.has(entry.mission) ? [{ id, chapter, earth, labels, name: entry.name, what: entry.what, ...learned }] : []
    }
    const material = materialById(entry.material)
    if (!material) return []
    const named = entry.namedByMission === true && complete.has(entry.mission)
    if (!named && !materialIdentified(campaign, material.id, materialFound(campaign, material.id))) return []
    return [{ id, chapter, earth, labels, name: material.name, what: material.what, material, ...learned }]
  })
}

/** How many pages the player can expect. Leaves out a one-off material until it is found: the count must not hint at it. */
export function journalLength(pages: readonly JournalPage[], entries: readonly JournalEntry[] = journal): number {
  return entries.filter((entry) => {
    if (entry.material === undefined) return true
    const material = materialById(entry.material)
    return material != null && (!material.only || pages.some((page) => page.id === entry.id))
  }).length
}
