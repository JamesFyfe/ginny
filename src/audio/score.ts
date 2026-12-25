import { musicTuning, score, type Mood, type MoodScore } from '../config/music.ts'
import type { MapLayout } from '../config/map.ts'
import { compileMap, inCanyon, tubeDatum, tubeFloorAt } from '../game/map.ts'
import { clamp } from '../game/vec.ts'

/**
 * Which music plays, and its notes. Pure, so it can be tested; music.ts turns the
 * notes into Web Audio.
 */

export type NoteEvent = {
  voice: 'pad' | 'bass' | 'keys' | 'pluck'
  hz: number
  /** Seconds from the start of the chord. */
  at: number
  seconds: number
  /** 0..1, before the voice's own gain. */
  level: number
  /** Pad low-pass, Hz. */
  brightness: number
}

const steps: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }

/** MIDI number of a note name such as "F#4". */
export function midi(note: string): number {
  const match = /^([A-G]#?)(\d)$/.exec(note)
  if (!match) throw new Error(`Bad note: ${note}`)
  return steps[match[1]] + 12 * (Number(match[2]) + 1)
}

export function noteHz(note: string | number): number {
  return 440 * 2 ** (((typeof note === 'number' ? note : midi(note)) - 69) / 12)
}

/** The mood of a place. `ground` is the terrain height under the craft, `sun` the sun's elevation, radians. */
export function moodAt(at: { x: number; y: number; z: number }, ground: number, sun: number, layout: MapLayout): Mood {
  const { tube } = compileMap(layout)
  const roof = tubeDatum(at.z, tube) + tube.ceiling - tube.floor
  if (at.y < roof && tubeFloorAt(at.x, at.z, tube)) return 'tube'
  if (inCanyon(at, layout)) return 'canyon'
  if (at.x > musicTuning.volcanoFrom) return 'volcano'
  if (sun < musicTuning.nightBelow) return 'night'
  return ground > musicTuning.plateauAbove ? 'ember' : 'lake'
}

/** How much of the moving layer is heard, 0..1, from airspeed, m/s. */
export function motionLevel(speed: number, airborne: boolean): number {
  if (!airborne) return 0
  const { from, to } = musicTuning.motion
  return clamp((speed - from) / (to - from), 0, 1)
}

/** The ending cuts straight to its music; everywhere else waits for the chord to finish. */
export function isCue(mood: Mood | null): boolean {
  return mood === 'carried' || mood === 'city'
}

export type Composer = {
  /** The next chord's notes and length, or a silence with no notes. */
  next(mood: Mood): { events: NoteEvent[]; seconds: number }
  /** Start a new piece at the next call. */
  restart(): void
}

/** Works through a mood's sections a chord at a time, in pieces with rests between them. */
export function createComposer(random: () => number = Math.random): Composer {
  let current: Mood | null = null
  let section = 0
  let chord = 0
  let left = 0
  let melody = -1
  let lastMelody = -1
  /** Seconds of music since the last rest, through any change of mood. */
  let sounded = 0

  const between = ({ min, max }: { min: number; max: number }) => min + random() * (max - min)

  const openSection = (part: MoodScore, first: boolean) => {
    chord = 0
    const { melodies } = part.sections[section]
    const plays = melodies.length > 0 && (first || random() < part.melodyChance)
    melody = plays ? Math.min(melodies.length - 1, Math.floor(random() * melodies.length)) : -1
    // Not the same tune twice running, where there is a choice.
    if (plays && melodies.length > 1 && section * 10 + melody === lastMelody) melody = (melody + 1) % melodies.length
    if (plays) lastMelody = section * 10 + melody
  }

  const openPiece = (mood: Mood) => {
    // A change of mood part-way plays out what was left of the piece, so moving about cannot put off the rest.
    left = current ? Math.max(1, left - 1) : Math.round(between(musicTuning.sectionsPerPiece))
    current = mood
    section = 0
    openSection(score[mood], true)
  }

  return {
    restart() {
      current = null
      sounded = 0
    },
    next(mood) {
      if (mood !== current) openPiece(mood)
      const part = score[mood]
      if (chord >= part.sections[section].chords.length) {
        left--
        // The ending's music does not stop until the player leaves it.
        if (left <= 0 && !isCue(mood)) {
          current = null
          const rest = sounded * between(musicTuning.restShare)
          sounded = 0
          return { events: [], seconds: rest }
        }
        section = (section + 1) % part.sections.length
        openSection(part, false)
      }
      const { chords, melodies } = part.sections[section]
      const from = chords.slice(0, chord).reduce((sum, each) => sum + each.beats, 0)
      const played = chords[chord++]
      const beat = 60 / part.bpm
      const seconds = played.beats * beat
      const events: NoteEvent[] = []
      const add = (voice: NoteEvent['voice'], hz: number, at: number, length: number, level: number) => {
        if (level > 0) events.push({ voice, hz, at, seconds: length, level, brightness: part.padHz })
      }

      for (const note of played.pad) add('pad', noteHz(note), 0, seconds, part.pad)
      add('bass', noteHz(played.bass), 0, seconds, part.bass)

      for (const [start, note, beats] of melody >= 0 ? melodies[melody] : []) {
        if (start < from || start >= from + played.beats) continue
        // A hand on the keys: a touch late now and then, and never quite as hard twice.
        add('keys', noteHz(note), (start - from) * beat + random() * 0.025, beats * beat, part.keys * (0.8 + 0.2 * random()))
      }

      const ladder = [...played.pad.map(midi), ...played.pad.map((note) => midi(note) + 12)]
      for (let i = 0; i < played.beats * 2; i++) {
        const step = musicTuning.pluckPattern[i % musicTuning.pluckPattern.length]
        if (step == null) continue
        add('pluck', noteHz(ladder[step] + 12), (i * beat) / 2, beat / 2, part.pluck * (i % 4 === 0 ? 1 : 0.75))
      }
      sounded += seconds
      return { events, seconds }
    },
  }
}
