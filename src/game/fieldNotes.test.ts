import { describe, expect, it } from 'vitest'
import { createCampaign } from './campaign.ts'
import { fieldNotes, materialNote, missionNote, parseFieldNotes } from './fieldNotes.ts'
import { materials } from './materials.ts'
import { missionById, missions } from './mission.ts'
import { loggedMissions } from './missionLog.ts'

describe('field notes', () => {
  it('has one for every material, and names only real missions', () => {
    expect(fieldNotes.flatMap((note) => note.material ?? []).sort()).toEqual(materials.map((def) => def.id).sort())
    for (const note of fieldNotes) expect(missionById(missions, note.mission), note.id).toBeDefined()
  })

  it('shows every note somewhere: with its mission, or with its material in Resources', () => {
    for (const note of fieldNotes) {
      expect(note.material ? materialNote(note.material) : missionNote(note.mission), note.id).toBe(note)
    }
  })

  it("puts a mission's own drawing before its material's", () => {
    expect(missionNote('the-oldest-mud')?.id).toBe('lake-layers')
    expect(missionNote('black-sand')?.id).toBe('basalt-sand')
    expect(missionNote('check-on-percy')).toBeUndefined()
  })

  it('never lets the hot springs name the sulfur nobody has sampled', () => {
    expect(missionNote('the-hot-springs')?.id).toBe('wrinkled-layers')
  })

  it('refuses a note with something missing', () => {
    expect(() => parseFieldNotes([{ id: 'x' }])).toThrow('"labels"')
    expect(() => parseFieldNotes([{ ...fieldNotes[0], earth: '' }])).toThrow('"earth"')
    expect(() => parseFieldNotes([{ ...fieldNotes[0], mars: '' }])).toThrow('"mars"')
    expect(() => parseFieldNotes([fieldNotes[0], fieldNotes[0]])).toThrow('duplicate')
  })
})

describe('mission log', () => {
  it('lists finished and expired missions, the latest first', () => {
    const state = (id: string, status: 'complete' | 'expired' | 'active', availableAt: number) => ({ id, status, taken: [], availableAt })
    const campaign = {
      ...createCampaign(),
      missions: [state('check-on-percy', 'complete', 0), state('first-hop', 'complete', 0), state('land-on-the-hill', 'active', 50), state('dust-devil', 'expired', 90)],
    }
    expect(loggedMissions(campaign).map(({ def }) => def.id)).toEqual(['dust-devil', 'first-hop', 'check-on-percy'])
  })
})
