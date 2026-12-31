import { useSoundSettings } from '../audio/settings.ts'
import { useNowPlaying } from '../audio/songs.ts'

/** In the corner behind the pause menu: the song under way and who made it. Nothing in a silence or with the music off. */
export function NowPlaying() {
  const song = useNowPlaying((state) => state.song)
  const heard = useSoundSettings((state) => !state.muted && state.volume > 0 && state.music > 0)
  if (!song || !heard) return null
  return (
    <div className="now-playing panel" aria-label="Music playing">
      <span aria-hidden="true">♪</span>
      <div>
        <strong>{song.title}</strong>
        <small>{song.artist}</small>
      </div>
    </div>
  )
}
