import { songs, songTuning, type Song } from '../config/songs.ts'

export type Playlist = {
  /** Every song once, in a new order each time round, and never the same one twice running. */
  next(): Song
  /** How long to stay silent after a song that lasted `seconds`. */
  silenceAfter(seconds: number): number
}

export function createPlaylist(random: () => number = Math.random): Playlist {
  let left: Song[] = []
  let last: Song | null = null
  return {
    next() {
      if (!left.length) left = Object.values(songs)
      const choices = left.filter((song) => song !== last)
      const song = choices[Math.floor(random() * choices.length)]
      left = left.filter((each) => each !== song)
      last = song
      return song
    },
    silenceAfter(seconds) {
      const { min, max } = songTuning.silence
      return seconds * (min + (max - min) * random())
    },
  }
}
