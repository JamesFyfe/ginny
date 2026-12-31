/**
 * Field notes (src/content/fieldNotes.json): a labelled drawing, where the same thing is found on
 * Earth and which Mars mission met it before. A material's note shows in Resources, and in
 * the debrief and mission log of the mission that taught it. Every other note belongs to its mission.
 */
import notesJson from '../content/fieldNotes.json'

/** A note written on the drawing, with a line to what it names. On the drawing's 160 × 100 grid. */
export type DrawingLabel = { text: string; at: [number, number]; to: [number, number] }

export type FieldNote = {
  id: string
  /** The mission it is shown with. */
  mission: string
  /** Where something like it is found on Earth. */
  earth: string
  /** What an earlier Mars mission found, when there is a good match. */
  mars?: string
  labels: DrawingLabel[]
  /** Set for a material, which has its own name and description (materials.json). */
  material?: string
  name?: string
  /** What the drawing shows, when the mission's own text does not say. */
  what?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPoint(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((each) => typeof each === 'number')
}

export function parseFieldNotes(raw: unknown): FieldNote[] {
  if (!Array.isArray(raw)) throw new Error('fieldNotes must be an array')
  const seen = new Set<string>()
  return raw.map((entry, index) => {
    const where = `fieldNotes[${index}]`
    if (!isRecord(entry)) throw new Error(`${where} must be an object`)
    const text = (key: string) => {
      const value = entry[key]
      if (typeof value !== 'string' || value.length === 0) throw new Error(`${where}: "${key}" must be a non-empty string`)
      return value
    }
    const optional = (key: string) => (entry[key] === undefined ? {} : { [key]: text(key) })
    const id = text('id')
    if (seen.has(id)) throw new Error(`fieldNotes: duplicate id "${id}"`)
    seen.add(id)
    if (!Array.isArray(entry.labels)) throw new Error(`${where}: "labels" must be an array`)
    const labels = entry.labels.map((label: unknown): DrawingLabel => {
      if (!isRecord(label) || typeof label.text !== 'string' || !isPoint(label.at) || !isPoint(label.to)) {
        throw new Error(`${where}: a label needs "text", "at" and "to"`)
      }
      return { text: label.text, at: label.at, to: label.to }
    })
    return {
      id,
      mission: text('mission'),
      earth: text('earth'),
      labels,
      ...optional('mars'),
      ...(entry.material === undefined ? { name: text('name'), ...optional('what') } : { material: text('material') }),
    }
  })
}

export const fieldNotes: readonly FieldNote[] = Object.freeze(parseFieldNotes(notesJson))

export function materialNote(material: string): FieldNote | undefined {
  return fieldNotes.find((note) => note.material === material)
}

/** The note a finished mission shows: its own, else its material's. */
export function missionNote(mission: string): FieldNote | undefined {
  const own = fieldNotes.filter((note) => note.mission === mission)
  return own.find((note) => note.material === undefined) ?? own[0]
}
