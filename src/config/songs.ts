/**
 * The game's music: recordings by Scott Buckley (www.scottbuckley.com.au), released under
 * CC-BY 4.0, which asks for the credit in the menu and on the end card. src/audio/songs.ts plays them.
 */

export type Song = {
  title: string
  artist: string
  /** In public/music. */
  file: string
}

const artist = 'Scott Buckley'

export const songs = {
  filaments: { title: 'Filaments', artist, file: 'filaments.m4a' },
  aurora: { title: 'Aurora', artist, file: 'aurora.m4a' },
  meanwhile: { title: 'Meanwhile', artist, file: 'meanwhile.m4a' },
  undertow: { title: 'Undertow', artist, file: 'undertow.m4a' },
  theLongDark: { title: 'The Long Dark', artist, file: 'the-long-dark.m4a' },
} as const satisfies Record<string, Song>

export const songTuning = {
  /** Default music volume, 0..1, under the master volume. The menu slider changes it. */
  volume: 0.6,
  /** Brings the recordings, which are mastered loud, down to sit under the rotor and the wind. */
  gain: 0.25,
  /** The silence after a song, as a share of how long it lasted: around 2, so music plays a third of the time. */
  silence: { min: 1.6, max: 2.4 },
  /** Seconds before the first song. */
  startDelay: 2.5,
  /** Seconds before trying another song when one will not load. */
  retry: 30,
  /** Level while the menu is open, and its low-pass, Hz. */
  paused: { level: 0.55, hz: 800 },
  /** Level after a crash, until the restart. */
  crashed: 0.25,
  /** Low-pass while playing normally, Hz: all of it gets through. */
  openHz: 20000,
  /** Fade time constant, seconds. */
  fade: 0.7,
  /** What plays from the light that lifts Ginny to the end card. */
  ending: songs.aurora as Song,
} as const
