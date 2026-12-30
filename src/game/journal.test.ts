import { describe, expect, it } from 'vitest'
import { createCampaign, type Campaign } from './campaign.ts'
import { journal, journalLength, journalPages, parseJournal } from './journal.ts'
import { materials } from './materials.ts'
import { missionById, missions } from './mission.ts'

const after = (...ids: string[]): Campaign => {
  const campaign = createCampaign()
  return {
    ...campaign,
    missions: missions.map((def) => ({ ...(campaign.missions.find((state) => state.id === def.id) ?? { id: def.id, taken: [] }), status: ids.includes(def.id) ? 'complete' : 'active' })) as Campaign['missions'],
    analysed: ids.flatMap((id) => missionById(missions, id)?.sample?.id ?? []),
  }
}
const names = (campaign: Campaign) => journalPages(campaign).map((page) => page.id)

describe('field journal', () => {
  it('has a page for every material, and names only real missions', () => {
    expect(journal.flatMap((entry) => entry.material ?? []).sort()).toEqual(materials.map((def) => def.id).sort())
    for (const entry of journal) expect(missionById(missions, entry.mission), entry.id).toBeDefined()
  })

  it('keeps each chapter together', () => {
    const chapters = journal.map((entry) => entry.chapter).filter((chapter, index, all) => chapter !== all[index - 1])
    expect(new Set(chapters).size).toBe(chapters.length)
  })

  it('starts empty, and opens a discovery when its mission is complete', () => {
    expect(names(createCampaign())).toEqual([])
    expect(names(after('ventifacts'))).toEqual(['dust-devil-tracks'])
    const boulder = after('float-rock')
    expect(names(boulder)).not.toContain('meteoric-iron')
    expect(names(after('sinter-texture'))).not.toContain('sulfur')
    expect(names({ ...boulder, depositsAnalysed: ['float-iron'] })).toContain('meteoric-iron')
    expect(names(after('dim-eye'))).toEqual(['ice', 'perchlorate-salts'])
  })

  it('shows what a mission taught about a material only once it is complete', () => {
    const found = { ...createCampaign(), store: { clay: 1 } }
    expect(journalPages(found)).toMatchObject([{ id: 'clay' }])
    expect(journalPages(found)[0].finding).toBeUndefined()
    expect(journalPages(after('quarry-floor')).find((page) => page.id === 'clay')?.finding).toBeTruthy()
  })

  it('keeps a material\'s page after the workshop has used it up', () => {
    expect(names({ ...after('basalt-sand'), store: {} })).toContain('basalt-sand')
  })

  it('has pages for the discoveries the workshop has no use for', () => {
    expect(names(after('rounded-pebbles', 'gypsum-veins'))).toEqual(['river-pebbles', 'gypsum'])
  })

  it('counts a one-off material only once it is found', () => {
    expect(journalLength([])).toBe(journal.length - 1)
    expect(journalLength(journalPages(after('meteorite')))).toBe(journal.length)
  })

  it('never uses pronouns for Ginny or Percy', () => {
    for (const entry of journal) expect(entry.finding, entry.id).not.toMatch(/\b(she|he|her|his|him|hers)\b/i)
  })

  it('refuses a page with something missing', () => {
    expect(() => parseJournal([{ id: 'x' }])).toThrow('"labels"')
    expect(() => parseJournal([{ ...journal[0], earth: '' }])).toThrow('"earth"')
    expect(() => parseJournal([journal[0], journal[0]])).toThrow('duplicate')
  })
})
