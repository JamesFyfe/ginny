import type { Mood } from '../src/config/music.ts'
import { createComposer, isCue, type Composer, type NoteEvent } from '../src/audio/score.ts'

/** Whole pieces written ahead by the game's own composer, so they have a length and can be seeked. */

export type Chord = { at: number; seconds: number; events: NoteEvent[] }
export type Piece = { mood: Mood; chords: Chord[]; seconds: number }

/** The last chord dying away, seconds. */
const ring = 6
/** The city never ends in the game. Here it goes through both its sections twice. */
const cityChords = 16

export function writePiece(mood: Mood): Piece {
  const composer = createComposer()
  const most = mood === 'carried' ? 1 : isCue(mood) ? cityChords : Infinity
  const chords: Chord[] = []
  let at = 0
  while (chords.length < most) {
    const { events, seconds } = composer.next(mood)
    // The composer's rest: the piece is over.
    if (!events.length) break
    chords.push({ at, seconds, events })
    at += seconds
  }
  // The light runs straight into the city, as in the ending.
  return { mood, chords, seconds: mood === 'carried' ? at : at + ring }
}

/** Whether the piece has the plucked layer that comes in with airspeed. */
export function hasPluck(piece: Piece): boolean {
  return piece.chords.some((chord) => chord.events.some((note) => note.voice === 'pluck'))
}

/** What is left of a chord `into` seconds in: held notes go on, struck ones already played are dropped. */
function cut(chord: Chord, into: number): Chord {
  const events = chord.events.flatMap((note) => {
    const at = note.at - into
    if (at >= 0) return [{ ...note, at }]
    const held = note.voice === 'pad' || note.voice === 'bass'
    return held ? [{ ...note, at: 0, seconds: note.seconds + at }] : []
  })
  return { at: chord.at + into, seconds: chord.seconds - into, events }
}

/** Hands a written piece to the game's music player from `from` seconds in, then stays silent. */
export function playFrom(piece: Piece, from: number): Composer {
  const left = piece.chords.filter((chord) => chord.at + chord.seconds > from + 0.05)
  if (left.length && left[0].at < from) left[0] = cut(left[0], from - left[0].at)
  return {
    next: () => left.shift() ?? { events: [], seconds: 3600 },
    restart() {},
  }
}
