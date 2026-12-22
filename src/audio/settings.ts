import { create } from 'zustand'
import { musicTuning } from '../config/music.ts'
import { soundTuning } from '../config/sound.ts'

/** Volume and mute, kept in the browser apart from the game save so a restart keeps them. */
type SoundSettings = {
  volume: number
  /** Music level under the master volume. */
  music: number
  muted: boolean
}

const key = 'ginny-sound'

function load(): SoundSettings {
  const fallback = { volume: soundTuning.volume, music: musicTuning.volume, muted: false }
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<SoundSettings> | null
    if (!raw) return fallback
    return {
      volume: typeof raw.volume === 'number' ? Math.min(1, Math.max(0, raw.volume)) : fallback.volume,
      music: typeof raw.music === 'number' ? Math.min(1, Math.max(0, raw.music)) : fallback.music,
      muted: raw.muted === true,
    }
  } catch {
    return fallback
  }
}

export const useSoundSettings = create<SoundSettings>(() => load())

useSoundSettings.subscribe((state) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify({ volume: state.volume, music: state.music, muted: state.muted }))
  } catch {
    // Private browsing or a full store: the setting just lasts for this visit.
  }
})

export function setVolume(volume: number) {
  useSoundSettings.setState({ volume: Math.min(1, Math.max(0, volume)), muted: false })
}

export function setMusicVolume(music: number) {
  useSoundSettings.setState({ music: Math.min(1, Math.max(0, music)), muted: false })
}

export function toggleMute() {
  useSoundSettings.setState((state) => ({ muted: !state.muted }))
}
