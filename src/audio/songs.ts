import { create } from 'zustand'
import { songTuning, type Song } from '../config/songs.ts'
import { createPlaylist, type Playlist } from './playlist.ts'

/** The song under way, for the menu's card. It stays while the song is held, and is null in the silences between. */
export const useNowPlaying = create<{ song: Song | null }>(() => ({ song: null }))

export type SongScene = {
  /** false fades the music out and holds the song where it is; true picks it up again. */
  on: boolean
  /** Overall level, 0..1. */
  level: number
  /** Muffled behind the pause menu. */
  muffled: boolean
  /** Play this song now, from the start, whatever was due. */
  cue?: Song
}

export const noSongs: SongScene = { on: false, level: 0, muffled: false }

export type SongPlayer = {
  setScene(scene: SongScene): void
  setVolume(volume: number): void
  /** Call from a click or key press: some browsers only let a song start from one. */
  wake(): void
  /** Start and hold songs as they fall due. Call it a few times a second. */
  pump(): void
}

/**
 * Plays the songs one at a time with long silences between. They are streamed, since a few
 * minutes of decoded sound takes a hundred megabytes. Time is the audio clock, which stands
 * still while the tab is hidden.
 */
export function createSongs(ctx: AudioContext, output: AudioNode, volume: number, playlist: Playlist = createPlaylist()): SongPlayer {
  const t = songTuning
  const element = new Audio()
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = t.openHz
  const level = ctx.createGain()
  level.gain.value = 0
  const volumeGain = ctx.createGain()
  volumeGain.gain.value = volume * t.gain
  ctx.createMediaElementSource(element).connect(tone).connect(level).connect(volumeGain).connect(output)

  let scene = noSongs
  let song: Song | null = null
  /** When the next song is due; null until the music is first wanted. */
  let dueAt: number | null = null
  /** When the fade-out is over and the song can be held. */
  let silentAt = 0
  /** The browser wants a click or key press first. */
  let blocked = false

  const ease = (param: AudioParam, value: number, seconds: number) => param.setTargetAtTime(value, ctx.currentTime, seconds)

  const start = (next: Song) => {
    song = next
    element.src = `${import.meta.env.BASE_URL}music/${next.file}`
    resume()
  }
  const resume = () => {
    if (!song || !scene.on || blocked || !element.paused || ctx.state !== 'running') return
    element.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') blocked = true
    })
  }
  const finish = (silence: number) => {
    song = null
    dueAt = ctx.currentTime + silence
    useNowPlaying.setState({ song: null })
  }

  element.addEventListener('playing', () => useNowPlaying.setState({ song }))
  element.addEventListener('ended', () => finish(playlist.silenceAfter(element.duration)))
  element.addEventListener('error', () => finish(t.retry))
  // The element would play on, unheard, while the tab is hidden. pump picks it up again.
  ctx.addEventListener('statechange', () => {
    if (ctx.state !== 'running') element.pause()
  })

  return {
    setScene(next) {
      const before = scene
      scene = next
      const audible = next.on ? next.level : 0
      // Only on a change: Soundscape sets the scene every frame.
      if (audible !== (before.on ? before.level : 0)) ease(level.gain, audible, t.fade)
      if (next.muffled !== before.muffled) ease(tone.frequency, next.muffled ? t.paused.hz : t.openHz, 0.25)
      if (before.on && !next.on) silentAt = ctx.currentTime + t.fade * 5
      if (next.on) dueAt ??= ctx.currentTime + t.startDelay
      if (next.cue && next.cue !== before.cue) start(next.cue)
    },
    setVolume(value) {
      ease(volumeGain.gain, value * t.gain, 0.03)
    },
    wake() {
      blocked = false
      resume()
    },
    pump() {
      if (!scene.on) {
        if (!element.paused && ctx.currentTime >= silentAt) element.pause()
      } else if (song) resume()
      else if (dueAt !== null && ctx.currentTime >= dueAt) start(playlist.next())
    },
  }
}
