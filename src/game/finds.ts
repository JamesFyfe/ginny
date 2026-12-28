/**
 * Percy's finds: what a science stop on the drive turns up (docs/percy.md).
 * A find is recorded on the campaign and can open missions (`finds` in
 * missions.json). Which science stop makes which find is `find` on
 * roverScienceStops in src/config/rover.ts; the words are in src/content/finds.json.
 * A find with a `material` puts that material straight into Percy's store for the
 * workshop. A find with `noticed` gives the scanner a lead without a sample.
 */
import findsJson from '../content/finds.json'

export type FindDef = { id: string; text: string; material?: string; noticed?: string }

export function parseFinds(raw: unknown): FindDef[] {
  if (!Array.isArray(raw)) throw new Error('finds must be an array')
  const seen = new Set<string>()
  return raw.map((entry, index) => {
    const label = `finds[${index}]`
    if (typeof entry !== 'object' || entry === null) throw new Error(`${label} must be an object`)
    const { id, text, material, noticed } = entry as Record<string, unknown>
    if (typeof id !== 'string' || !id) throw new Error(`${label}: "id" must be a non-empty string`)
    if (typeof text !== 'string' || !text) throw new Error(`${label}: "text" must be a non-empty string`)
    if (seen.has(id)) throw new Error(`finds: duplicate id "${id}"`)
    if (material !== undefined && (typeof material !== 'string' || !material)) {
      throw new Error(`${label}: "material" must be a non-empty string`)
    }
    if (noticed !== undefined && (typeof noticed !== 'string' || !noticed || material !== undefined)) {
      throw new Error(`${label}: "noticed" must name a material without granting it`)
    }
    seen.add(id)
    if (noticed !== undefined) return { id, text, noticed }
    return material === undefined ? { id, text } : { id, text, material }
  })
}

export const finds: readonly FindDef[] = Object.freeze(parseFinds(findsJson))

export function findById(id: string): FindDef | undefined {
  return finds.find((def) => def.id === id)
}
