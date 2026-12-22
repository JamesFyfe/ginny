import { setVolume, toggleMute, useSoundSettings } from '../audio/settings.ts'
import { graphicsQualities, qualityPresets } from '../config/graphics.ts'
import { setGraphicsQuality, useGraphics } from '../state/graphics.ts'
import { eraseSave } from '../state/save.ts'
import { toggleSandbox, useSandbox } from '../state/sandbox.ts'
import { useEscapeLayer } from './escape.ts'
import { setFreeFly, useFreeFly } from './freeFly.ts'
import { Gallery } from './Gallery.tsx'
import { UpdateLog } from './Updates.tsx'
import { closeMenu, openMenu, requestReset, useMenu, type MenuPage } from './menu.ts'
import { captureMouse } from './pointer.ts'
import { keepFlightKeys } from './ui.ts'

const keyboard: ReadonlyArray<[string, string]> = [
  ['W / S', 'Pitch forward / back'],
  ['Q / E', 'Yaw left / right'],
  ['A / D', 'Roll left / right'],
  ['Space', 'Power up'],
  ['Left Shift', 'Power down'],
  ['C', 'Switch chase / onboard camera'],
  ['P', 'Take a photo with the onboard camera (saved to the gallery)'],
  ['F', 'Scoop or drill while landed or hovering low. Percy takes samples automatically when you stop the rotors on its pad.'],
  ['E', "Open the workshop on Percy's pad with the rotors stopped"],
  ['L', 'Landing light on / off (once fitted)'],
  ['R', "Resources: Percy's store and every material (the clock keeps running)"],
  ['X', 'Dismiss the oldest update (all of them are kept in Menu · Log)'],
  ['H', 'Assisted / manual flight'],
  ['M', 'Map: explored ground, Percy, the mission and waypoints (click a waypoint to remove it; the clock keeps running)'],
  ['T', 'Onboard camera: tag the deposit in the middle of the picture (identifies it, sets a waypoint; 3 at most)'],
  ['G', 'Resource scanner, once fitted: a pulse that circles known deposits in range for a while'],
  ['Wheel or = / -', 'Zoom the onboard camera (2×, 3× with the Telephoto element, 4× with Camera II)'],
  ['N', 'Mute / unmute sound'],
  ['V', 'Sandbox: free fly camera on / off (WASD, Space/E up, Q down, Shift faster, wheel sets speed)'],
  ['Click the view', 'Capture the mouse and fly'],
  ['Mouse', 'Orbit the chase camera / tilt the onboard camera'],
  ['↑ / ↓', 'Step the mission board up or down'],
  ['Backspace', 'Restart from before the last flight'],
  ['Esc', 'Free the mouse for the panels · again for the menu · closes windows'],
]

const gamepad: ReadonlyArray<[string, string]> = [
  ['Left stick', 'Pitch and roll'],
  ['Right stick', 'Yaw'],
  ['Triggers', 'Power up / down'],
  ['Y', 'Switch camera'],
  ['X', "Take a photo onboard. In chase view, sample the ground or open the workshop on Percy's pad with the rotors stopped."],
  ['A', 'Assisted / manual flight'],
  ['D-pad up / down', 'Step the mission board up or down'],
  ['B', 'Restart from before the last flight'],
]

const titles: Record<MenuPage, string> = {
  main: 'Paused',
  gallery: 'Gallery',
  log: 'Log',
  controls: 'Controls',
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
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={resetToSpawn}>
                  Reset to last spawn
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
                <FreeFlyToggle onPick={resume} />
                <button type="button" className="secondary danger" onMouseDown={keepFlightKeys} onClick={() => setPage('restart')}>
                  Restart game
                </button>
                <p className="credit">Helicopter and rover models: NASA/JPL-Caltech</p>
              </nav>
            ) : null}

            {page === 'gallery' ? <Gallery /> : null}

            {page === 'log' ? <UpdateLog /> : null}

            {page === 'controls' ? (
              <div className="controls-grid">
                <ControlList title="Keyboard" rows={keyboard} />
                <ControlList title="Gamepad" rows={gamepad} />
              </div>
            ) : null}

            {page === 'restart' ? (
              <div className="menu-list">
                <p className="menu-text">
                  This erases all progress: missions, Insight and the sol count. You start again on the
                  ground beside Percy, on the first mission. Your photo gallery is kept.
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

/** Sandbox: unlimited battery, no damage, and a Skip button on each mission. */
function SandboxToggle() {
  const on = useSandbox((state) => state.on)
  return (
    <button type="button" className="secondary" aria-pressed={on} onMouseDown={keepFlightKeys} onClick={toggleSandbox}>
      {on ? 'Sandbox mode: on' : 'Sandbox mode: off'}
      <small className="menu-sub"> · unlimited battery, no crashes, skip missions</small>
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
  const muted = useSoundSettings((state) => state.muted)
  const pct = Math.round(volume * 100)
  return (
    <div className="sound-controls">
      <label className="sound-slider">
        <span className="sound-slider-head">
          <span>Sound</span>
          <span className="sound-level">{muted ? 'Muted' : `${pct}%`}</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={muted ? 0 : pct}
          aria-label="Sound volume"
          onChange={(event) => setVolume(Number(event.currentTarget.value) / 100)}
          // Keys fly the craft; give focus back once the slider is let go.
          onPointerUp={(event) => event.currentTarget.blur()}
        />
      </label>
      <button type="button" className="secondary sound-mute" aria-pressed={muted} onMouseDown={keepFlightKeys} onClick={toggleMute}>
        {muted ? 'Unmute' : 'Mute'}
      </button>
    </div>
  )
}
