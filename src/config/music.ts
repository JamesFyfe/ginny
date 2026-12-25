/**
 * The score and its levels. Synthesized like the rest of the sound (src/config/sound.ts),
 * apart from the piano, which is recorded. src/audio/score.ts arranges it, src/audio/music.ts plays it.
 *
 * It plays in pieces with real silences between them, never as a constant bed. Before the
 * ending it only quotes the opening of the theme (a rising fourth, then two steps); the city
 * is the first place the whole theme is heard (docs/story.md "Music").
 */

export type Mood =
  | 'lake'
  | 'canyon'
  | 'ember'
  | 'tube'
  | 'volcano'
  | 'night'
  /** The ending only: the light that lifts Ginny, then the city. */
  | 'carried'
  | 'city'

export type Chord = { bass: string; pad: readonly string[]; beats: number }
/** Start beat within the section, note, length in beats. */
export type MelodyNote = readonly [beat: number, note: string, beats: number]
export type Section = { chords: readonly Chord[]; melodies: readonly (readonly MelodyNote[])[] }
export type MoodScore = {
  bpm: number
  /** Pad low-pass, Hz: how bright the mood is. */
  padHz: number
  /** Level of each voice, 0..1. The pluck is also scaled by airspeed. */
  pad: number
  bass: number
  keys: number
  pluck: number
  /** Chance that a section after the first carries a melody. */
  melodyChance: number
  /** Played in turn. */
  sections: readonly Section[]
}

const chord = (bass: string, pad: string, beats = 8): Chord => ({ bass, pad: pad.split(' '), beats })

export const score: Record<Mood, MoodScore> = {
  /** Lake floor and shore: open, warm, a little lonely. D major. */
  lake: {
    bpm: 62,
    padHz: 900,
    pad: 0.8,
    bass: 0.7,
    keys: 1,
    pluck: 0.8,
    melodyChance: 0.6,
    sections: [
      {
        chords: [chord('D2', 'A3 D4 E4 F#4'), chord('G2', 'B3 D4 F#4 A4'), chord('E2', 'G3 B3 D4 F#4'), chord('A2', 'A3 D4 E4')],
        melodies: [
          [[0, 'A4', 2], [2, 'D5', 1], [3, 'E5', 1], [4, 'F#5', 4], [16, 'B4', 2], [18, 'D5', 2], [20, 'B4', 4]],
          [[4, 'D5', 2], [6, 'E5', 2], [12, 'A5', 4], [24, 'E5', 2], [26, 'D5', 2], [28, 'A4', 4]],
        ],
      },
      {
        chords: [chord('B2', 'A3 D4 F#4'), chord('F#2', 'A3 C#4 E4'), chord('G2', 'B3 D4 A4'), chord('A2', 'A3 D4 E4')],
        melodies: [
          [[0, 'F#5', 3], [3, 'E5', 1], [4, 'D5', 4], [8, 'C#5', 2], [10, 'E5', 2], [12, 'A4', 4], [16, 'B4', 2], [18, 'D5', 2], [20, 'A4', 4]],
          [[2, 'B4', 2], [4, 'D5', 4], [18, 'A4', 2], [20, 'B4', 4], [26, 'E5', 6]],
        ],
      },
    ],
  },

  /** Between the walls of the canyon: slow, deep, old. B minor. */
  canyon: {
    bpm: 54,
    padHz: 650,
    pad: 0.9,
    bass: 0.9,
    keys: 0.9,
    pluck: 0.5,
    melodyChance: 0.55,
    sections: [
      {
        chords: [chord('B1', 'F#3 B3 C#4 F#4'), chord('G2', 'G3 B3 D4 F#4'), chord('E2', 'G3 B3 D4 F#4'), chord('F#2', 'A3 C#4 E4')],
        melodies: [
          [[0, 'F#4', 3], [3, 'B4', 1], [4, 'C#5', 4], [8, 'D5', 2], [10, 'B4', 6], [16, 'B4', 3], [19, 'D5', 1], [20, 'F#5', 4], [24, 'E5', 2], [26, 'C#5', 6]],
          [[4, 'B4', 4], [12, 'D5', 4], [24, 'C#5', 3], [27, 'A4', 5]],
        ],
      },
      {
        chords: [chord('F#2', 'A3 D4 E4'), chord('G2', 'B3 D4 A4'), chord('A2', 'A3 C#4 E4'), chord('B1', 'F#3 B3 D4')],
        melodies: [
          [[2, 'D5', 2], [4, 'A4', 4], [10, 'B4', 2], [12, 'D5', 4], [16, 'E5', 3], [19, 'C#5', 1], [20, 'A4', 4], [24, 'B4', 8]],
        ],
      },
    ],
  },

  /** The plateau and the hot springs: brighter and stranger. G lydian. */
  ember: {
    bpm: 60,
    padHz: 1000,
    pad: 0.75,
    bass: 0.7,
    keys: 1,
    pluck: 0.9,
    melodyChance: 0.6,
    sections: [
      {
        chords: [chord('G2', 'B3 D4 F#4 A4'), chord('G2', 'A3 C#4 E4'), chord('B2', 'A3 D4 F#4'), chord('F#2', 'A3 C#4 E4')],
        melodies: [
          [[0, 'D5', 2], [2, 'F#5', 2], [4, 'A5', 4], [8, 'C#5', 4], [12, 'E5', 4], [16, 'D5', 3], [19, 'C#5', 1], [20, 'B4', 4], [24, 'A4', 2], [26, 'C#5', 2], [28, 'E5', 4]],
          [[4, 'B4', 2], [6, 'D5', 2], [8, 'C#5', 6], [20, 'F#5', 4], [28, 'E5', 4]],
        ],
      },
      {
        chords: [chord('E2', 'G3 B3 D4 F#4'), chord('G2', 'B3 D4 A4'), chord('D2', 'A3 D4 F#4'), chord('A2', 'A3 C#4 E4')],
        melodies: [
          [[0, 'B4', 2], [2, 'E5', 2], [4, 'D5', 4], [12, 'B4', 4], [16, 'F#5', 3], [19, 'E5', 1], [20, 'D5', 4], [26, 'C#5', 2], [28, 'E5', 4]],
        ],
      },
    ],
  },

  /** The lava tube: dark, close, mostly echo. D minor, and no pulse at all. */
  tube: {
    bpm: 48,
    padHz: 480,
    pad: 0.85,
    bass: 1,
    keys: 0.8,
    pluck: 0,
    melodyChance: 0.7,
    sections: [
      {
        chords: [chord('D2', 'A3 D4 E4'), chord('A#1', 'F3 A3 D4'), chord('G2', 'G3 A#3 D4'), chord('A2', 'A3 D4 E4')],
        melodies: [
          [[4, 'A4', 4], [12, 'F4', 4], [20, 'D5', 4], [28, 'E4', 4]],
          [[2, 'E5', 6], [18, 'D5', 2], [20, 'A#4', 4]],
          [[6, 'D5', 2], [14, 'A4', 2], [26, 'E5', 6]],
        ],
      },
    ],
  },

  /** Foothills and the climb: the theme's opening turned minor, and rising. E minor. */
  volcano: {
    bpm: 70,
    padHz: 850,
    pad: 0.85,
    bass: 0.95,
    keys: 1,
    pluck: 1,
    melodyChance: 0.65,
    sections: [
      {
        chords: [chord('E2', 'G3 B3 D4 E4'), chord('C2', 'G3 B3 E4'), chord('G2', 'B3 D4 A4'), chord('D2', 'A3 D4 F#4')],
        melodies: [
          [[0, 'B4', 2], [2, 'E5', 1], [3, 'F#5', 1], [4, 'G5', 4], [8, 'E5', 6], [16, 'D5', 2], [18, 'B4', 2], [20, 'D5', 4], [24, 'F#5', 3], [27, 'E5', 1], [28, 'D5', 4]],
          [[4, 'E5', 4], [12, 'G5', 4], [20, 'A4', 2], [22, 'B4', 2], [24, 'D5', 8]],
        ],
      },
      {
        chords: [chord('A2', 'C4 E4 G4'), chord('G2', 'B3 E4 G4'), chord('C2', 'G3 C4 E4'), chord('B1', 'F#3 B3 E4')],
        melodies: [
          [[0, 'E5', 2], [2, 'A5', 2], [4, 'G5', 4], [8, 'E5', 3], [11, 'D5', 1], [12, 'B4', 4], [16, 'C5', 2], [18, 'E5', 2], [20, 'G5', 4], [24, 'F#5', 4], [28, 'B4', 4]],
        ],
      },
    ],
  },

  /** After sunset on open ground: a few high notes under the stars. D with a borrowed minor. */
  night: {
    bpm: 50,
    padHz: 520,
    pad: 0.75,
    bass: 0.6,
    keys: 0.8,
    pluck: 0.35,
    melodyChance: 0.75,
    sections: [
      {
        chords: [chord('D2', 'F#3 A3 E4'), chord('G2', 'G3 A#3 D4'), chord('D2', 'F#3 A3 D4'), chord('B1', 'F#3 A3 D4')],
        melodies: [
          [[4, 'F#5', 2], [6, 'E5', 2], [12, 'D5', 4], [20, 'A5', 4], [28, 'F#5', 4]],
          [[2, 'A5', 6], [10, 'A#4', 2], [12, 'D5', 4], [22, 'E5', 2], [24, 'D5', 8]],
        ],
      },
    ],
  },

  /** One held chord while something carries Ginny. It resolves onto the city. */
  carried: {
    bpm: 66,
    padHz: 700,
    pad: 0.7,
    bass: 0.5,
    keys: 0,
    pluck: 0,
    melodyChance: 0,
    sections: [{ chords: [chord('A1', 'A3 D4 E4', 16)], melodies: [] }],
  },

  /** The city: the whole theme at last. */
  city: {
    bpm: 66,
    padHz: 1500,
    pad: 1,
    bass: 1,
    keys: 1.2,
    pluck: 0.9,
    melodyChance: 1,
    sections: [
      {
        chords: [chord('D2', 'A3 D4 E4 F#4'), chord('B1', 'A3 B3 D4 F#4'), chord('G2', 'G3 B3 D4 F#4'), chord('A2', 'A3 B3 D4 E4')],
        melodies: [
          [[0, 'A4', 2], [2, 'D5', 1], [3, 'E5', 1], [4, 'F#5', 4], [8, 'E5', 1], [9, 'D5', 3], [12, 'B4', 4], [16, 'B4', 1], [17, 'D5', 1], [18, 'A5', 4], [22, 'F#5', 2], [24, 'E5', 8]],
        ],
      },
      {
        chords: [chord('E2', 'G3 B3 D4 E4'), chord('F#2', 'A3 C#4 E4'), chord('G2', 'B3 D4 F#4 A4'), chord('A2', 'A3 C#4 E4')],
        melodies: [
          [[0, 'G5', 3], [3, 'F#5', 1], [4, 'E5', 4], [8, 'A5', 3], [11, 'E5', 1], [12, 'C#5', 4], [16, 'D5', 2], [18, 'F#5', 2], [20, 'B5', 4], [24, 'A5', 4], [28, 'E5', 4]],
        ],
      },
    ],
  },
}

export const musicTuning = {
  /** Default music volume, 0..1, under the master volume. The menu slider changes it. */
  volume: 0.6,
  /** Sections in a piece. A section is about half a minute. */
  sectionsPerPiece: { min: 3, max: 5 },
  /** The silence after a piece, as a share of how long the music just played: around 1, it plays half the time. */
  restShare: { min: 0.7, max: 1.3 },
  /** Seconds before the first piece, and after waking. */
  startDelay: 2.5,
  /** An area must hold this long before the music follows, so skimming a rim does not flip it. */
  moodDwell: 5,
  /** Eighth-note pluck pattern: steps up the chord, null for a rest. */
  pluckPattern: [0, null, 2, 1, null, 3, 2, null, 4, null, 2, 3, null, 1, 2, null] as readonly (number | null)[],
  /** The pluck comes in with airspeed: silent at `from`, full at `to`, m/s. */
  motion: { from: 3, to: 13 },

  /** Where each mood starts. East of this is the foothills and volcano, world x. */
  volcanoFrom: 3250,
  /** Ground above this is the plateau, metres. */
  plateauAbove: 120,
  /** Sun elevation under which open ground gets the night mood, radians. */
  nightBelow: -0.08,

  /** Level while the menu is open, and its low-pass, Hz. */
  paused: { level: 0.55, hz: 800 },
  /** Level after a crash, until the restart. */
  crashed: 0.25,
  /** Low-pass while playing normally, Hz. */
  openHz: 12000,
  /** Fade time constants, seconds. */
  fade: { level: 0.7, motion: 1.2 },

  /** Voice levels before the mood's own. */
  gain: { pad: 0.026, bass: 0.075, keys: 0.4, pluck: 0.035 },
  /** Share of each voice sent to the reverb. */
  reverb: { seconds: 4.5, pad: 0.5, keys: 0.35, pluck: 0.6 },
  /** The piano that carries the melodies: real recordings, softly played (public/piano). */
  piano: {
    /** Recorded notes. The others are the nearest one, shifted a semitone or so. */
    notes: ['E4', 'F#4', 'G#4', 'A#4', 'C5', 'D5', 'E5', 'F#5', 'G#5', 'A#5'],
    /** Low-pass, Hz: lower is softer and more muffled. */
    softHz: 900,
    /** Seconds a short note rings on, as if held by the pedal. */
    hold: 2.2,
    /** How gently it stops after that, seconds. */
    release: 0.7,
  },
  /** Pads and bass fall to this share of their peak by the end of a chord. */
  sink: 0.3,
  padAttack: 2.2,
  padRelease: 1.3,
} as const
