/**
 * Materials come from mission samples, deposits and Percy's own finds.
 * Only workshop materials count as units that upgrades can use.
 */
import materialsJson from '../content/materials.json'

export type MaterialDef = {
  id: string
  name: string
  /** What it is, one sentence. */
  what: string
  /** Workshop use or scientific value. */
  use: string
  /** A discovery that never takes space in Percy's store. */
  scienceOnly?: boolean
  /** How it forms on Mars, short and accurate. */
  forms: string
  /** Where it is found on the map, as area hints. */
  where: string
  /** The hint shown on its silhouette before it is found. */
  hint: string
  /** Colour for the resource picture and deposit scatter. */
  colour: string
  /**
   * Colour the Resource scanner marks it in, in flight and on the map: bright, and
   * far from every other material's, since the real colours of dark sands are nearly the same.
   */
  scanColour: string
  /** Appearance of the resource on the ground. */
  look: string
  /** The only unit of it in the game: Percy keeps it safe, and the material guide says nothing of it until it is found. */
  only?: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseMaterials(raw: unknown): MaterialDef[] {
  if (!Array.isArray(raw)) throw new Error('materials must be an array')
  const seen = new Set<string>()
  return raw.map((entry, index) => {
    const label = `materials[${index}]`
    if (!isRecord(entry)) throw new Error(`${label} must be an object`)
    const text = (key: string) => {
      const value = entry[key]
      if (typeof value !== 'string' || value.length === 0) throw new Error(`${label}: "${key}" must be a non-empty string`)
      return value
    }
    if (entry.scienceOnly !== undefined && typeof entry.scienceOnly !== 'boolean') {
      throw new Error(`${label}: "scienceOnly" must be a boolean`)
    }
    const def: MaterialDef = {
      id: text('id'),
      name: text('name'),
      what: text('what'),
      use: text('use'),
      ...(entry.scienceOnly === true ? { scienceOnly: true } : {}),
      forms: text('forms'),
      where: text('where'),
      hint: text('hint'),
      colour: text('colour'),
      scanColour: text('scanColour'),
      look: text('look'),
      ...(entry.only === true ? { only: true } : {}),
    }
    if (seen.has(def.id)) throw new Error(`materials: duplicate id "${def.id}"`)
    seen.add(def.id)
    return def
  })
}

export const materials: readonly MaterialDef[] = Object.freeze(parseMaterials(materialsJson))

export const materialIds: readonly string[] = materials.map((def) => def.id)

export function materialById(id: string): MaterialDef | undefined {
  return materials.find((def) => def.id === id)
}

export function scienceOnly(id: string | undefined): boolean {
  return id !== undefined && materialById(id)?.scienceOnly === true
}

/** Remove units that older saves awarded for scientific discoveries. */
export function workshopCounts(counts: MaterialCounts = {}): MaterialCounts {
  return Object.fromEntries(Object.entries(counts).filter(([id]) => !scienceOnly(id)))
}

/** The name the workshop shows for a material id, or the id itself if it is not known. */
export function materialName(id: string): string {
  return materialById(id)?.name ?? id
}

/** The colour the scanner marks a material in. */
export function materialScanColour(id: string): string {
  return materialById(id)?.scanColour ?? '#ffffff'
}

/** Units of each material: Percy's store, or what an upgrade needs. */
export type MaterialCounts = Record<string, number>

/** Units in a store, all materials together. */
export function unitsIn(counts: MaterialCounts | undefined): number {
  let total = 0
  for (const value of Object.values(counts ?? {})) total += value
  return total
}

/** "2 Hematite spherules and 1 Clay". */
export function formatCounts(counts: MaterialCounts): string {
  const parts = Object.entries(counts).map(([id, count]) => `${count} ${materialName(id)}`)
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}
