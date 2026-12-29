import { useEffect, useState } from 'react'
import { setMusicVolume, setVolume, toggleMute, useSoundSettings } from '../audio/settings.ts'
import { graphicsQualities, qualityPresets } from '../config/graphics.ts'
import { lookSpeedRange } from '../config/preferences.ts'
import { setGraphicsQuality, useGraphics } from '../state/graphics.ts'
import { usePreferences, type Preferences } from '../state/preferences.ts'
import { rumble } from './rumble.ts'
import { keepFlightKeys } from './ui.ts'

/** Menu page: sound, picture and controls. All of it is kept in the browser, apart from the save. */
export function Settings() {
  return (
    <div className="menu-list">
      <h3 className="label">Sound</h3>
      <SoundControls />
      <h3 className="label">Picture</h3>
      <GraphicsControls />
      <FullscreenToggle />
      <Toggle name="frameRate" label="Show frame rate" />
      <h3 className="label">Looking around</h3>
      <LookSpeed />
      <Toggle name="invertLook" label="Invert up and down" />
      <h3 className="label">Gamepad</h3>
      <Toggle name="vibration" label="Vibration" onOn={() => rumble('landing')} />
    </div>
  )
}

function Switch({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="secondary setting-switch" onMouseDown={keepFlightKeys} onClick={onClick}>
      <span>{label}</span>
      <i aria-hidden="true" />
    </button>
  )
}

function Toggle({ name, label, onOn }: { name: 'invertLook' | 'vibration' | 'frameRate'; label: string; onOn?: () => void }) {
  const on = usePreferences((state) => state[name])
  const flip = () => {
    usePreferences.setState({ [name]: !on } as Partial<Preferences>)
    if (!on) onOn?.()
  }
  return <Switch label={label} on={on} onClick={flip} />
}

/** Nothing where the browser has no fullscreen for a page (an iPhone). */
function FullscreenToggle() {
  const [on, setOn] = useState(() => document.fullscreenElement != null)
  useEffect(() => {
    const onChange = () => setOn(document.fullscreenElement != null)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  if (!document.fullscreenEnabled) return null
  const flip = () => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
  return <Switch label="Fullscreen" on={on} onClick={flip} />
}

/** Lighting and image quality against frame rate. */
function GraphicsControls() {
  const quality = useGraphics((state) => state.quality)
  return (
    <div className="graphics-controls" role="group" aria-label="Graphics quality">
      <span className="graphics-head">
        <span>Graphics</span>
        <span className="graphics-note">{qualityPresets[quality].summary}</span>
      </span>
      <span className="graphics-options">
        {graphicsQualities.map((each) => (
          <button
            key={each}
            type="button"
            className="secondary"
            aria-pressed={quality === each}
            onMouseDown={keepFlightKeys}
            onClick={() => setGraphicsQuality(each)}
          >
            {qualityPresets[each].label}
          </button>
        ))}
      </span>
    </div>
  )
}

function SoundControls() {
  const volume = useSoundSettings((state) => state.volume)
  const music = useSoundSettings((state) => state.music)
  const muted = useSoundSettings((state) => state.muted)
  const level = (value: number) => (muted ? 'Muted' : percent(value))
  return (
    <>
      <div className="sound-controls">
        <Slider name="Sound" label="Sound volume" shown={level(volume)} value={muted ? 0 : volume} min={0} max={1} step={0.05} onChange={setVolume} />
        <button type="button" className="secondary sound-mute" aria-pressed={muted} onMouseDown={keepFlightKeys} onClick={toggleMute}>
          {muted ? 'Unmute' : 'Mute'}
        </button>
      </div>
      <div className="sound-controls">
        <Slider name="Music" label="Music volume" shown={level(music)} value={muted ? 0 : music} min={0} max={1} step={0.05} onChange={setMusicVolume} />
      </div>
    </>
  )
}

function LookSpeed() {
  const speed = usePreferences((state) => state.lookSpeed)
  return (
    <div className="sound-controls">
      <Slider name="Camera speed" label="Camera speed" shown={percent(speed)} value={speed} {...lookSpeedRange} onChange={(lookSpeed) => usePreferences.setState({ lookSpeed })} />
    </div>
  )
}

const percent = (share: number) => `${Math.round(share * 100)}%`

/** Works in whole percent, so steps land on round numbers. */
function Slider({ name, label, shown, value, min, max, step, onChange }: { name: string; label: string; shown: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return (
    <label className="sound-slider">
      <span className="sound-slider-head">
        <span>{name}</span>
        <span className="sound-level">{shown}</span>
      </span>
      <input
        type="range"
        min={Math.round(min * 100)}
        max={Math.round(max * 100)}
        step={Math.round(step * 100)}
        value={Math.round(value * 100)}
        aria-label={label}
        aria-valuetext={shown}
        onChange={(event) => onChange(Number(event.currentTarget.value) / 100)}
        // Keys fly the craft; give focus back once the slider is let go.
        onPointerUp={(event) => event.currentTarget.blur()}
      />
    </label>
  )
}
