import { musicTuning } from '../config/music.ts'
import { midi } from './score.ts'

/** Recorded piano notes (public/piano, made by scripts/prepare-piano.py). */
export type PianoNote = { midi: number; buffer: AudioBuffer }

/** Whatever loads: a missing note is covered by its neighbour, and with none the music plays without a piano. */
export async function loadPiano(ctx: BaseAudioContext): Promise<PianoNote[]> {
  const loaded = await Promise.allSettled(
    musicTuning.piano.notes.map(async (note): Promise<PianoNote> => {
      const response = await fetch(`${import.meta.env.BASE_URL}piano/${note.replace('#', 's')}.m4a`)
      if (!response.ok) throw new Error(`${note}: ${response.status}`)
      return { midi: midi(note), buffer: await ctx.decodeAudioData(await response.arrayBuffer()) }
    }),
  )
  return loaded.flatMap((each) => (each.status === 'fulfilled' ? [each.value] : []))
}

/** The recording to use for a pitch, and how much to speed it up. */
export function nearestNote<T extends { midi: number }>(notes: readonly T[], hz: number): { note: T; rate: number } | null {
  const pitch = 69 + 12 * Math.log2(hz / 440)
  let best: T | null = null
  for (const note of notes) if (!best || Math.abs(note.midi - pitch) < Math.abs(best.midi - pitch)) best = note
  return best && { note: best, rate: 2 ** ((pitch - best.midi) / 12) }
}
