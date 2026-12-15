import { useEffect, useState } from 'react'
import { eraseSave } from '../state/save.ts'
import { keepFlightKeys } from './ui.ts'

const keyboard: ReadonlyArray<[string, string]> = [
  ['W / S', 'Pitch forward / back'],
  ['A / D', 'Roll left / right'],
  ['Q / E', 'Yaw left / right'],
  ['R or Space', 'Power up'],
  ['F or Ctrl', 'Power down'],
  ['C', 'Switch chase / onboard camera'],
  ['P', 'Take a photo (onboard camera only)'],
  ['H', 'Assisted / manual flight'],
  ['Mouse', 'Orbit the camera (click the scene to capture)'],
  ['Backspace', 'Restart from the last save'],
  ['Esc', 'Release the mouse / back / close the menu'],
]

const gamepad: ReadonlyArray<[string, string]> = [
  ['Left stick', 'Pitch and roll'],
  ['Right stick', 'Yaw'],
  ['Triggers', 'Power up / down'],
  ['Y', 'Switch camera'],
  ['X', 'Take a photo (onboard camera only)'],
  ['A', 'Assisted / manual flight'],
  ['B', 'Restart from the last save'],
]

type MenuPage = 'main' | 'controls' | 'restart'

const titles: Record<MenuPage, string> = {
  main: 'Menu',
  controls: 'Controls',
  restart: 'Restart game',
}

/** Corner button that opens the pause menu: controls and a full restart. */
export function Menu() {
  const [page, setPage] = useState<MenuPage | null>(null)
  const close = () => setPage(null)

  useEffect(() => {
    if (!page) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return
      // Esc steps back to the main page first, then closes.
      setPage((current) => (current === 'main' ? null : 'main'))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [page])

  const restart = () => {
    eraseSave()
    window.location.reload()
  }

  return (
    <>
      <button
        type="button"
        className="menu-button panel"
        aria-expanded={page !== null}
        aria-label="Menu"
        onMouseDown={keepFlightKeys}
        onClick={() => setPage((current) => (current ? null : 'main'))}
      >
        <span className="menu-icon" aria-hidden="true" />
        Menu
      </button>
      {page ? (
        <div className="modal-backdrop" onMouseDown={keepFlightKeys} onClick={close}>
          <div
            className={page === 'controls' ? 'modal panel' : 'modal modal-narrow panel'}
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
                <button type="button" onMouseDown={keepFlightKeys} onClick={close}>
                  Resume
                </button>
                <button type="button" className="secondary" onMouseDown={keepFlightKeys} onClick={() => setPage('controls')}>
                  Controls
                </button>
                <button type="button" className="secondary danger" onMouseDown={keepFlightKeys} onClick={() => setPage('restart')}>
                  Restart game
                </button>
                <p className="credit">Helicopter and rover models: NASA/JPL-Caltech</p>
              </nav>
            ) : null}

            {page === 'controls' ? (
              <div className="controls-grid">
                <ControlList title="Keyboard" rows={keyboard} />
                <ControlList title="Gamepad" rows={gamepad} />
              </div>
            ) : null}

            {page === 'restart' ? (
              <div className="menu-list">
                <p className="menu-text">
                  This erases all progress: missions, Insight and the sol count. You start again at the
                  rover on the first mission.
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
