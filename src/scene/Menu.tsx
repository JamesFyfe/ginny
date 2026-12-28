import { setMusicVolume, setVolume, toggleMute, useSoundSettings } from '../audio/settings.ts'
import { graphicsQualities, qualityPresets } from '../config/graphics.ts'
import { setGraphicsQuality, useGraphics } from '../state/graphics.ts'
import { meteoriteTuning } from '../config/meteorite.ts'
import { currentStorm } from '../game/campaign.ts'
import { meteoriteMinStop } from '../game/meteorite.ts'
import { useCampaign } from '../state/campaign.ts'
import { eraseSave } from '../state/save.ts'
import { toggleSandbox, useSandbox } from '../state/sandbox.ts'
import { useEscapeLayer } from './escape.ts'
import { setFreeFly, useFreeFly } from './freeFly.ts'
import { Gallery } from './Gallery.tsx'
import { MissionJump } from './MissionJump.tsx'
import { UpdateLog } from './Updates.tsx'
import { closeMenu, openMenu, requestModeSwitch, requestReset, requestUnstick, useMenu, type MenuPage } from './menu.ts'
import { useFlightHud } from './hud.ts'
import { toggleMap, useMapView } from './mapView.ts'
import { useKeyName, usePadInUse } from './pad.ts'
import { captureMouse } from './pointer.ts'
import { toggleResources, useResources } from './resources.ts'
import { keepFlightKeys } from './ui.ts'
import { useWorkshop } from './workshop.ts'
import { toggleWinchTrial, useWinchTrial } from './winch.ts'

const keyboard: ReadonlyArray<[string, string]> = [
  ['W / S', 'Pitch forward / back'],
  ['Q / E', 'Yaw left / right'],
  ['A / D', 'Roll left / right'],
  ['Space', 'Power up'],
  ['Left Shift', 'Descend; hold to cut the rotors'],
  ['C', 'Switch chase / onboard camera'],
  ['P', 'Take an onboard photo or an instrument reading'],
  ['V', 'In the onboard camera, start / stop recording a clip (up to 30 s)'],
  ['F', 'Scoop while landed, or drill while landed or hovering low'],
  ['B', 'Hold to lower what hangs on the winch, let go to wind it in (once fitted)'],
  ['J or right mouse button', 'Hold in flight for a burst of power (once fitted)'],
  ['E', "Open the workshop on Percy's pad with the rotors stopped"],
  ['L', 'Landing light on / off (once fitted)'],
  ['R', "Open Percy's store and material guide. Time keeps running."],
  ['X', 'Dismiss the alert. See Menu · Log for all updates.'],
  ['H', 'Assisted / manual flight'],
  ['M', 'Open the map. Click a waypoint to remove it. Time keeps running.'],
  ['T', 'In the onboard camera, set a waypoint where it points (up to 3), or remove the one there. A deposit gets its name once Percy has a sample.'],
  ['G', 'Scan for known materials and Percy’s clues (needs a Resource scanner)'],
  ['Wheel or = / -', 'Zoom the onboard camera (4× with the Telephoto lens, 8× with the Long lens)'],
  ['N', 'Mute / unmute sound and music'],
  ['V', 'Sandbox, from the chase camera: free fly camera on / off (WASD, Space/E up, Q down, Shift faster, wheel sets speed)'],
  ['Click the view', 'Capture the mouse and fly'],
  ['Mouse', 'Orbit the chase camera / tilt the onboard camera'],
  ['↑ / ↓', 'Switch missions'],
  ['Backspace', 'Restart from before the last flight'],
  ['Esc', 'Close a window or release the mouse. Press again for the menu.'],
]

const gamepad: ReadonlyArray<[string, string]> = [
  ['Left stick', 'Pitch and roll'],
  ['Right stick', 'Orbit the chase camera / aim the onboard camera'],
  ['L1 / R1', 'Yaw left / right'],
  ['R2', 'Power up'],
  ['L2', 'Descend. A light press lands gently; nothing slows a fast descent. Hold fully to cut the rotors.'],
  ['△', 'Switch chase / onboard camera'],
  ['✕', 'Take an onboard photo or an instrument reading'],
  ['□', "Scoop or drill a sample. On Percy's pad with the rotors stopped, open the workshop."],
  ['○', 'Hold to lower what hangs on the winch, let go to wind it in (once fitted). Parked, take the offer to sleep, or wake.'],
  ['Create', 'In the onboard camera, start / stop recording a clip (up to 30 s)'],
  ['R3', 'In the onboard camera, set a waypoint where it points (up to 3), or remove the one there'],
  ['L3', 'Hold in flight for a burst of power (once fitted)'],
  ['D-pad ↑ / ↓', 'Switch missions, or zoom the onboard camera (once fitted)'],
  ['D-pad ←', 'Landing light on / off (once fitted)'],
  ['D-pad →', 'Scan for known materials and Percy’s clues (needs a Resource scanner)'],
  ['Touchpad', 'Open the map. Left stick pans, L2 / R2 zoom, R1 turns to Resources.'],
  ['Options', 'Menu, with the map, Resources, the flight mode and the last spawn'],
  ['In a window', 'D-pad or left stick to move, ✕ to choose, ○ to go back, right stick to scroll'],
]

/** The same buttons by their Xbox names. */
const xboxNames: Readonly<Record<string, string>> = {
  'L1 / R1': 'LB / RB',
  R2: 'RT',
  L2: 'LT',
  '△': 'Y',
  '✕': 'A',
  '□': 'X',
  '○': 'B',
  Create: 'View',
  R3: 'Right stick press',
  L3: 'Left stick press',
  Options: 'Menu',
}

const titles: Record<MenuPage, string> = {
  main: 'Paused',
  gallery: 'Gallery',
  log: 'Log',
  controls: 'Controls',
  missions: 'Go to a mission',
  restart: 'Restart game',
}

/**
 * Corner button for the pause menu: resume, the photo gallery, controls, sound
 * and a full restart. The game pauses while it is open. Escape steps back a page,
 * then closes it.
 */
export function Menu() {
  const page = useMenu((state) => state.page)
  const setPage = (next: MenuPage) => useMenu.setState({ page: next })
  const close = () => closeMenu()
  // Resume is a click, so the mouse can be captured straight back for flying.
  const resume = () => {
    closeMenu()
    captureMouse()
  }
  // Back to the last spawn, as Backspace does, then straight back to flying.
  const resetToSpawn = () => {
    requestReset()
    resume()
  }
  // On to the nearest clear ground, with everything done so far kept.
  const unstick = () => {
    requestUnstick()
    resume()
  }
  useEscapeLayer(page != null, () => (page === 'main' ? close() : setPage('main')))

  const restart = () => {
    eraseSave()
    window.location.reload()
  }

  return (
    <>
      <button
        type="button"
        className="menu-button panel quiet"
        aria-expanded={page !== null}
        aria-label="Menu"
        onMouseDown={keepFlightKeys}
        onClick={() => (page ? close() : openMenu())}
      >
        <span className="menu-icon" aria-hidden="true" />
        Menu
      </button>
      {page ? (
        <div className="modal-backdrop quiet" onMouseDown={keepFlightKeys} onClick={close}>
          <div
            className={
              page === 'gallery' ? 'modal modal-wide panel' : page === 'controls' ? 'modal panel' : 'modal modal-narrow panel'
            }
            role="dialog"
            aria-modal="true"
            aria-label={titles[page]}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-head">
              {page !== 'main' ? (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Back"
                  onMouseDown={keepFlightKeys}
                  onClick={() => setPage('main')}
                >
                  ‹
                </button>
              ) : null}
              <h2>{titles[page]}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close"
                onMouseDown={keepFlightKeys}
                onClick={close}
              >
                ×
              </button>
            </header>

            {page === 'main' ? (
              <nav className="menu-list">
                <button type="button" onMouseDown={keepFlightKeys} onClick={resume}>
                  Resume
                </button>
                <PadButtons onPick={resume} />
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={resetToSpawn}>
                  Reset to last spawn
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={unstick}>
                  Unstick Ginny
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('gallery')}>
                  Gallery
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('log')}>
                  Log
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('controls')}>
                  Controls
                </button>
                <SoundControls />
                <GraphicsControls />
                <SandboxToggle />
                <MissionsButton onPick={() => setPage('missions')} />
                <FreeFlyToggle onPick={resume} />
                <StormButton onPick={resume} />
                <MeteoriteButton onPick={resume} />
                <WinchButton onPick={resume} />
                <button type="button" className="secondary danger" onMouseDown={keepFlightKeys} onClick={() => setPage('restart')}>
                  Restart game
                </button>
                <p className="credit">Helicopter and rover models: NASA/JPL-Caltech<br />
                  <a href="/stars.txt" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Stars from HYG · CC BY-SA 4.0, constellations from d3-celestial, Milky Way from NASA/Goddard SVS</a>
                </p>
              </nav>
            ) : null}

            {page === 'gallery' ? <Gallery /> : null}

            {page === 'log' ? <UpdateLog /> : null}

            {page === 'missions' ? <MissionJump onPick={resume} /> : null}

            {page === 'controls' ? (
              <ControlsPage />
            ) : null}

            {page === 'restart' ? (
              <div className="menu-list">
                <p className="menu-text">
                  Restart beside Percy? This clears missions, Insight and the sol count. Your photos are safe.
                </p>
                <button type="button" className="danger" onMouseDown={keepFlightKeys} onClick={restart}>
                  Erase progress and restart
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('main')}>
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  )
}

/** What the keyboard has keys for and a gamepad has no buttons left for. Only while one is in use. */
function PadButtons({ onPick }: { onPick: () => void }) {
  const pad = usePadInUse()
  const manual = useFlightHud((state) => state.controlMode === 'manual')
  const parkedAtWorkshop = useWorkshop((state) => state.open)
  if (!pad) return null
  const pick = (action: () => void) => () => {
    onPick()
    action()
  }
  return (
    <>
      {parkedAtWorkshop ? null : (
        <>
          <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={pick(() => useMapView.getState().open || toggleMap())}>
            Map
          </button>
          <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={pick(() => useResources.getState().open || toggleResources())}>
            Resources
          </button>
        </>
      )}
      <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={pick(requestModeSwitch)}>
        {manual ? 'Flight mode: manual' : 'Flight mode: assisted'}
      </button>
    </>
  )
}

/** The controls, with whatever is in use first. */
function ControlsPage() {
  const pad = usePadInUse()
  const xbox = useKeyName()('P') === 'A'
  const rows = xbox ? gamepad.map(([key, action]): [string, string] => [xboxNames[key] ?? key, xboxAction(action)]).filter(([key]) => key !== 'Touchpad') : gamepad
  const lists = [<ControlList key="keyboard" title="Keyboard" rows={keyboard} />, <ControlList key="gamepad" title="Gamepad" rows={rows} />]
  return <div className="controls-grid">{pad ? lists.reverse() : lists}</div>
}

function xboxAction(action: string): string {
  return action.replace('✕', 'A').replace('○', 'B')
}

function ControlList({ title, rows }: { title: string; rows: ReadonlyArray<[string, string]> }) {
  return (
    <section>
      <h3 className="label">{title}</h3>
      <dl>
        {rows.map(([key, action]) => (
          <div key={key} className="control-row">
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Sandbox: unlimited battery, no damage, free upgrades, a Skip button on each mission and the way to any other. */
function SandboxToggle() {
  const on = useSandbox((state) => state.on)
  return (
    <button type="button" className="secondary" aria-pressed={on} onMouseDown={keepFlightKeys} onClick={toggleSandbox}>
      {on ? 'Sandbox mode: on' : 'Sandbox mode: off'}
      <small className="menu-sub"> · unlimited battery, no crashes, free upgrades, any mission</small>
    </button>
  )
}

/** Sandbox only: the list of missions to jump to. */
function MissionsButton({ onPick }: { onPick: () => void }) {
  const sandbox = useSandbox((state) => state.on)
  if (!sandbox) return null
  return (
    <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={onPick}>
      Go to a mission
      <small className="menu-sub"> · forwards or back, with Percy in place</small>
    </button>
  )
}

/** Sandbox only: a camera that flies anywhere with the fog lifted. Picking it resumes the game. */
function FreeFlyToggle({ onPick }: { onPick: () => void }) {
  const sandbox = useSandbox((state) => state.on)
  const on = useFreeFly((state) => state.on)
  if (!sandbox) return null
  return (
    <button
      type="button"
      className="secondary"
      aria-pressed={on}
      onMouseDown={keepFlightKeys}
      onClick={() => {
        setFreeFly(!on)
        onPick()
      }}
    >
      {on ? 'Free fly camera: on' : 'Free fly camera: off'}
      <small className="menu-sub"> · move the camera anywhere, no fog (V)</small>
    </button>
  )
}

/** Sandbox: hangs a load on Ginny wherever she is, to try the winch, and drops it again. */
function WinchButton({ onPick }: { onPick: () => void }) {
  const sandbox = useSandbox((state) => state.on)
  const on = useWinchTrial((state) => state.on)
  if (!sandbox) return null
  return (
    <button
      type="button"
      className="secondary"
      onMouseDown={keepFlightKeys}
      onClick={() => {
        toggleWinchTrial()
        onPick()
      }}
    >
      {on ? 'Drop the load' : 'Try the winch'}
    </button>
  )
}

/** Sandbox only: calls up a dust storm, which is otherwise rare. Picking it resumes the game. */
function StormButton({ onPick }: { onPick: () => void }) {
  const sandbox = useSandbox((state) => state.on)
  const stormy = useCampaign((state) => currentStorm(state.live) != null)
  if (!sandbox || stormy) return null
  return (
    <button
      type="button"
      className="secondary"
      onMouseDown={keepFlightKeys}
      onClick={() => {
        useCampaign.getState().callStorm()
        onPick()
      }}
    >
      Call a dust storm
    </button>
  )
}

/** Sandbox only: brings the meteorite down, day or night. It falls once a game. Picking it resumes the game. */
function MeteoriteButton({ onPick }: { onPick: () => void }) {
  const sandbox = useSandbox((state) => state.on)
  const due = useCampaign((state) => !state.live.meteorite && !state.live.finds.includes(meteoriteTuning.find) && state.live.rover.stop >= meteoriteMinStop)
  if (!sandbox || !due) return null
  return (
    <button
      type="button"
      className="secondary"
      onMouseDown={keepFlightKeys}
      onClick={() => {
        useCampaign.getState().callMeteorite()
        onPick()
      }}
    >
      Drop the meteorite
    </button>
  )
}

/** Lighting and image quality against frame rate. Kept in the browser like the sound. */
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
  return (
    <>
      <div className="sound-controls">
        <VolumeSlider name="Sound" value={volume} muted={muted} onChange={setVolume} />
        <button type="button" className="secondary sound-mute" aria-pressed={muted} onMouseDown={keepFlightKeys} onClick={toggleMute}>
          {muted ? 'Unmute' : 'Mute'}
        </button>
      </div>
      <div className="sound-controls">
        <VolumeSlider name="Music" value={music} muted={muted} onChange={setMusicVolume} />
      </div>
    </>
  )
}

function VolumeSlider({ name, value, muted, onChange }: { name: string; value: number; muted: boolean; onChange: (value: number) => void }) {
  const pct = Math.round(value * 100)
  return (
    <label className="sound-slider">
      <span className="sound-slider-head">
        <span>{name}</span>
        <span className="sound-level">{muted ? 'Muted' : `${pct}%`}</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={muted ? 0 : pct}
        aria-label={`${name} volume`}
        onChange={(event) => onChange(Number(event.currentTarget.value) / 100)}
        // Keys fly the craft; give focus back once the slider is let go.
        onPointerUp={(event) => event.currentTarget.blur()}
      />
    </label>
  )
}
