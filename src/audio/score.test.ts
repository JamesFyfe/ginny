import { describe, expect, it } from 'vitest'
import { mapLayout } from '../config/map.ts'
import { musicTuning, score, type Mood } from '../config/music.ts'
import { terrainTuning } from '../config/tuning.ts'
import { terrainHeight } from '../game/terrain.ts'
import { nearestNote } from './piano.ts'
import { createComposer, midi, moodAt, motionLevel, noteHz } from './score.ts'

const moods = Object.keys(score) as Mood[]

/** A repeatable random. */
function seeded(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

describe('the written score', () => {
  it('reads note names', () => {
    expect(midi('A4')).toBe(69)
    expect(noteHz('A4')).toBeCloseTo(440)
    expect(midi('F#5')).toBe(78)
  })

  it('keeps melodies in order, inside their section, and off sour notes', () => {
    for (const mood of moods) {
      for (const { chords, melodies } of score[mood].sections) {
        const starts = chords.map((_, i) => chords.slice(0, i).reduce((sum, c) => sum + c.beats, 0))
        const total = chords.reduce((sum, c) => sum + c.beats, 0)
        for (const melody of melodies) {
          let end = 0
          for (const [start, note, beats] of melody) {
            expect(start, `${mood} ${note} at ${start}`).toBeGreaterThanOrEqual(end)
            end = start + beats
            expect(end).toBeLessThanOrEqual(total)
            if (beats < 2) continue
            // A long note a semitone above a chord note grates.
            const under = chords[starts.findLastIndex((s) => s <= start)]
            const above = under.pad.some((p) => (midi(note) - midi(p) + 120) % 12 === 1)
            expect(above, `${mood} ${note} at beat ${start}`).toBe(false)
          }
        }
      }
    }
  })

  it('has enough pad notes in every chord for the pluck pattern', () => {
    const top = Math.max(...musicTuning.pluckPattern.map((step) => step ?? 0))
    for (const mood of moods) for (const { chords } of score[mood].sections) for (const c of chords) expect(c.pad.length * 2).toBeGreaterThan(top)
  })
})

describe('createComposer', () => {
  it('plays a piece of a few sections, then rests, then plays again', () => {
    const composer = createComposer(seeded(4))
    let seconds = 0
    let step = composer.next('lake')
    while (step.events.length > 0) {
      seconds += step.seconds
      expect(seconds).toBeLessThan(240)
      step = composer.next('lake')
    }
    expect(seconds).toBeGreaterThan(60)
    expect(step.seconds).toBeGreaterThanOrEqual(seconds * musicTuning.restShare.min)
    expect(composer.next('lake').events.length).toBeGreaterThan(0)
  })

  it('plays about half the time, in one place or moving between them', () => {
    for (const places of [['lake'], ['tube'], ['volcano'], ['lake', 'canyon', 'ember']] as Mood[][]) {
      const composer = createComposer(seeded(7))
      let playing = 0
      let total = 0
      for (let i = 0; i < 5000; i++) {
        const { events, seconds } = composer.next(places[Math.floor(i / 10) % places.length])
        total += seconds
        if (events.length > 0) playing += seconds
      }
      expect(playing / total, places.join()).toBeGreaterThan(0.45)
      expect(playing / total, places.join()).toBeLessThan(0.55)
    }
  })

  it('opens every piece with a melody', () => {
    for (let seed = 1; seed < 20; seed++) {
      const composer = createComposer(seeded(seed))
      const first = Array.from({ length: 4 }, () => composer.next('tube').events).flat()
      expect(first.some((note) => note.voice === 'keys')).toBe(true)
      expect(first.some((note) => note.voice === 'pluck')).toBe(false)
    }
  })

  it('never stops for a rest in the city', () => {
    const composer = createComposer(seeded(9))
    for (let i = 0; i < 100; i++) expect(composer.next('city').events.length).toBeGreaterThan(0)
  })
})

describe('moodAt', () => {
  const day = 0.6
  const at = (x: number, z: number, up = 1, sun = day) => {
    const ground = terrainHeight(x, z, terrainTuning)
    return moodAt({ x, y: ground + up, z }, ground, sun, mapLayout)
  }

  it('follows the areas of the map', () => {
    expect(at(0, 0)).toBe('lake')
    expect(at(-944, -1217)).toBe('lake')
    expect(at(835, -1743)).toBe('canyon')
    expect(at(1540, -1770)).toBe('ember')
    expect(at(2200, -1750)).toBe('ember')
    expect(at(3700, -1760)).toBe('volcano')
    expect(at(5000, -1700)).toBe('volcano')
  })

  it('knows inside the tube from above it', () => {
    const { floor } = mapLayout.tube
    expect(moodAt({ x: 3000, y: floor + 2, z: -1155 }, floor, day, mapLayout)).toBe('tube')
    expect(at(2835, -1080, 60)).toBe('ember')
  })

  it('turns to night on open ground only', () => {
    expect(at(0, 0, 1, -0.3)).toBe('night')
    expect(at(2200, -1750, 1, -0.3)).toBe('night')
    expect(at(835, -1743, 1, -0.3)).toBe('canyon')
    expect(at(5000, -1700, 1, -0.3)).toBe('volcano')
  })
})

describe('motionLevel', () => {
  it('is silent parked or hovering and full at speed', () => {
    expect(motionLevel(20, false)).toBe(0)
    expect(motionLevel(1, true)).toBe(0)
    expect(motionLevel(19, true)).toBe(1)
  })
})

describe('the recorded piano', () => {
  const notes = musicTuning.piano.notes.map((note) => ({ midi: midi(note) }))

  it('covers every melody note within a semitone', () => {
    for (const mood of moods) {
      for (const [, note] of score[mood].sections.flatMap((section) => section.melodies.flat())) {
        const hit = nearestNote(notes, noteHz(note))!
        expect(Math.abs(hit.note.midi - midi(note)), note).toBeLessThanOrEqual(1)
        expect(hit.rate).toBeCloseTo(noteHz(note) / noteHz(hit.note.midi), 6)
      }
    }
  })

  it('does without when nothing loaded', () => {
    expect(nearestNote([], 440)).toBeNull()
  })
})
