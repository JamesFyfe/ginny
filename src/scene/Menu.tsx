import { meteoriteTuning } from '../config/meteorite.ts'
import { currentStorm } from '../game/campaign.ts'
import { meteoriteMinStop } from '../game/meteorite.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGallery } from '../state/gallery.ts'
import { eraseSave } from '../state/save.ts'
import { toggleSandbox, useSandbox } from '../state/sandbox.ts'
import { stepBack, useEscapeLayer } from './escape.ts'
import { setFreeFly, useFreeFly } from './freeFly.ts'
import { FlightRecordPage } from './FlightRecordPage.tsx'
import { Gallery } from './Gallery.tsx'
import { MissionJump } from './MissionJump.tsx'
import { NowPlaying } from './NowPlaying.tsx'
import { Settings } from './Settings.tsx'
import { closeMenu, openMenu, requestModeSwitch, requestUnstick, useMenu, type MenuPage } from './menu.ts'
import { useFlightHud } from './hud.ts'
import { toggleMap, useMapView } from './mapView.ts'
import { toggleMissionLog, useMissionLog } from './missionLog.ts'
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
  ['F', "Flying close to Percy's pad, land on it automatically. Any flight control takes over."],
  ['B', 'Hold to lower what hangs on the winch, let go to wind it in (once fitted)'],
  ['J', 'Hold in flight for a burst of power (once fitted). The right mouse button does the same.'],
  ['E', "Open the workshop on Percy's pad with the rotors stopped"],
  ['L', 'Landing light on / off (once fitted)'],
  ['R', "Open Resources: Percy's store and the materials found so far. Time keeps running."],
  ['K', 'Open the mission log: finished missions and what they told us. Time keeps running.'],
  ['X', 'Dismiss the alert'],
  ['H', 'Assisted / manual flight'],
  ['M', 'Open the map. Click a waypoint to remove it. Time keeps running.'],
  ['T', 'In the onboard camera, set a waypoint where it points (up to 3), or remove the one there. A deposit gets its name once Percy has a sample.'],
  ['G', 'Scan for known materials and Percy’s clues (needs a Resource scanner)'],
  ['Wheel or = / -', 'Zoom the onboard camera (4× with the Telephoto lens)'],
  ['N', 'Mute / unmute sound and music'],
  ['U', 'Hide / show the display, for the view'],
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
  ['□', "Scoop or drill a sample. On Percy's pad with the rotors stopped, open the workshop. Flying close to the pad, land on it automatically."],
  ['○', 'Hold to lower what hangs on the winch, let go to wind it in (once fitted). Parked, take the offer to sleep, or wake.'],
  ['Create', 'In the onboard camera, start / stop recording a clip (up to 30 s)'],
  ['R3', 'In the onboard camera, set a waypoint where it points (up to 3), or remove the one there'],
  ['L3', 'Hold in flight for a burst of power (once fitted)'],
  ['D-pad ↑ / ↓', 'Switch missions, or zoom the onboard camera (once fitted)'],
  ['D-pad ←', 'Landing light on / off (once fitted)'],
  ['D-pad →', 'Scan for known materials and Percy’s clues (needs a Resource scanner)'],
  ['Touchpad', 'Open the map. Left stick pans, L2 / R2 zoom, L1 / R1 turn to Resources and the mission log.'],
  ['Options', 'Menu, with the map, Resources, the mission log and the flight mode'],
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
  record: 'Flight record',
  settings: 'Settings',
  controls: 'Controls',
  missions: 'Go to a mission',
  restart: 'Restart game',
}

/**
 * Corner button for the pause menu: resume, the photo gallery, the flight record,
 * controls, settings and a full restart. The game pauses while it is open. Escape steps back a page,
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
  // On to the nearest clear ground, with everything done so far kept.
  const unstick = () => {
    requestUnstick()
    resume()
  }
  useEscapeLayer(page != null, () => (page === 'main' ? close() : setPage('main')))

  const restart = async () => {
    // The pictures first: the page must not go before they have.
    await useGallery.getState().clear().catch(() => undefined)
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
          <NowPlaying />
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
                  // As Escape: from a picture to the gallery, then to the menu.
                  onClick={stepBack}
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
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={unstick}>
                  Unstick Ginny
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('gallery')}>
                  Gallery
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('record')}>
                  Flight record
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('controls')}>
                  Controls
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('settings')}>
                  Settings
                </button>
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
                  Music by <a href="https://www.scottbuckley.com.au" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Scott Buckley</a>, released under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>CC-BY 4.0</a><br />
                  <a href="/stars.txt" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Stars from HYG · CC BY-SA 4.0, constellations from d3-celestial, Milky Way from NASA/Goddard SVS</a><br />
                  Not a NASA product, and not endorsed by NASA.
                </p>
              </nav>
            ) : null}

            {page === 'gallery' ? <Gallery /> : null}

            {page === 'record' ? <FlightRecordPage /> : null}

            {page === 'settings' ? <Settings /> : null}

            {page === 'missions' ? <MissionJump onPick={resume} /> : null}

            {page === 'controls' ? (
              <ControlsPage />
            ) : null}

            {page === 'restart' ? (
              <div className="menu-list">
                <p className="menu-text">
                  Restart beside Percy? This clears missions, Insight and the sol count, and deletes every photo and clip in the gallery.
                </p>
                <button type="button" className="danger" onMouseDown={keepFlightKeys} onClick={() => void restart()}>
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
          <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={pick(() => useMissionLog.getState().open || toggleMissionLog())}>
            Mission log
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
          <div key={action} className="control-row">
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
