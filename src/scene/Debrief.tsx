import { useEffect, useRef } from 'react'
import { spendText, type Debrief } from '../game/debrief.ts'
import { missionNote } from '../game/fieldNotes.ts'
import { rotorsTurning } from '../game/flight.ts'
import { materialById } from '../game/materials.ts'
import { missionById, missions } from '../game/mission.ts'
import { upgradeById } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { useEscapeLayer } from './escape.ts'
import { FieldPlate, NoteFacts } from './FieldNote.tsx'
import { useFlightHud } from './hud.ts'
import { flyInsight } from './insightFlight.ts'
import { Key } from './Key.tsx'
import { useMapView } from './mapView.ts'
import { useMenu } from './menu.ts'
import { useMissionLog } from './missionLog.ts'
import { useControlText } from './pad.ts'
import { captureMouse, releaseMouse, usePointer } from './pointer.ts'
import { MaterialArt } from './Resources.tsx'
import { useResources } from './resources.ts'
import { keepFlightKeys } from './ui.ts'
import { UpgradeArt } from './UpgradeArt.tsx'
import { useWorkshop } from './workshop.ts'

/**
 * The debrief window (docs/missions.md): a finished mission's Insight, materials,
 * battery used, Percy's analysis, what it told us with a drawing (src/game/fieldNotes.ts), any science-team message and the
 * upgrades it opened in the workshop.
 * It waits for Ginny to be on the ground with the rotors stopped, queues several completions, and closes
 * with its button, Enter or Escape. The clock keeps running. The cursor is free while
 * it is up, unless a gamepad is in use; closing the last one goes back to flying, unless another window is open.
 * Closing sends the Insight flying to the counter.
 */
export function DebriefWindow() {
  const debrief = useCampaign((state) => state.live.debriefs[0] ?? null)
  const queued = useCampaign((state) => state.live.debriefs.length)
  const airborne = useFlightHud((state) => state.airborne && !state.crashed)
  const crashed = useFlightHud((state) => state.crashed)
  const spinning = useFlightHud((state) => rotorsTurning(state.rotor))
  const menuOpen = useMenu((state) => state.page != null)
  const insightRef = useRef<HTMLElement>(null)
  const open = debrief != null && !airborne && !spinning && !crashed && !menuOpen

  const close = () => {
    const current = useCampaign.getState().live.debriefs[0]
    if (!current) return
    const box = insightRef.current?.getBoundingClientRect()
    useCampaign.getState().closeDebrief()
    flyInsight(current.insight, box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : undefined)
    if (useCampaign.getState().live.debriefs.length === 0 && !windowNeedsCursor()) captureMouse()
  }
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  useEscapeLayer(open, close)

  // The cursor for its buttons, for as long as it is up (a click on the view behind would take it back).
  const locked = usePointer((state) => state.locked)
  useEffect(() => {
    if (open && locked) releaseMouse()
  }, [open, locked])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.code !== 'Enter' && event.code !== 'NumpadEnter') || event.repeat) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      event.preventDefault()
      closeRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!debrief || menuOpen || crashed) return null
  const def = missionById(missions, debrief.missionId)
  const title = def?.title ?? 'Mission'
  const result = [debrief.analysis, def?.learned].filter(Boolean).join(' ')
  const note = missionNote(debrief.missionId)
  // In the air the window would cover the view, and at touchdown it would interrupt the landing: a small note waits until the rotors stop.
  if (airborne || spinning) {
    return (
      <div className="debrief-waiting panel" role="status">
        <span className="label">Mission complete</span> {title}
        {queued > 1 ? ` and ${queued - 1} more` : ''} · {airborne ? 'debrief when you land' : 'debrief when the rotors stop'}
      </div>
    )
  }
  return (
    <div className="debrief-backdrop">
      <section className={note ? 'debrief drawn modal panel' : 'debrief modal panel'} role="dialog" aria-modal="true" aria-label={`${title} complete`} key={`${debrief.missionId}-${debrief.at}`}>
        <header className="modal-head">
          <div>
            <span className="label debrief-label">Mission complete</span>
            <h2>{title}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onMouseDown={keepFlightKeys} onClick={close}>
            ×
          </button>
        </header>
        <Gains debrief={debrief} insightRef={insightRef} />
        <div className={note ? 'debrief-findings' : undefined}>
          {note ? <FieldPlate note={note} name={title} /> : null}
          <div>
            {result ? (
              <div className="debrief-section">
                {debrief.analysis ? <h3 className="label">Percy's analysis</h3> : null}
                <p>{result}</p>
              </div>
            ) : null}
            {note ? (
              <dl className="workshop-facts">
                <NoteFacts note={note} />
              </dl>
            ) : null}
          </div>
        </div>
        {debrief.team.map((text, index) => (
          <section key={index} className="debrief-section debrief-team">
            <h3 className="label">Science team</h3>
            <p>{text}</p>
          </section>
        ))}
        <NewUpgrades ids={debrief.upgrades ?? []} />
        <footer className="debrief-foot">
          <span className="hud-meta">{queued > 1 ? `${queued - 1} more waiting` : ''}</span>
          <button type="button" className="debrief-close" onMouseDown={keepFlightKeys} onClick={close}>
            {queued > 1 ? 'Next' : 'Continue'} <Key k="Enter" />
          </button>
        </footer>
      </section>
    </div>
  )
}

/** A window under the debrief still wants the mouse, or a gamepad is flying and never had it. */
function windowNeedsCursor(): boolean {
  return useWorkshop.getState().open || useMapView.getState().open || useResources.getState().open || useMissionLog.getState().open || usePointer.getState().pad
}

function Gains({ debrief, insightRef }: { debrief: Debrief; insightRef: React.RefObject<HTMLElement | null> }) {
  const spend = spendText(debrief)
  const materials = Object.entries(debrief.materials).flatMap(([id, count]) => {
    const def = materialById(id)
    return def && count > 0 ? [{ def, count }] : []
  })
  return (
    <div className="debrief-gains">
      {debrief.insight > 0 ? (
        <div className="debrief-gain">
          <span className="label">Insight</span>
          <strong ref={insightRef} className="debrief-insight">
            +{debrief.insight}
          </strong>
        </div>
      ) : null}
      {materials.map(({ def, count }) => (
        <div key={def.id} className="debrief-gain debrief-material">
          <MaterialArt def={def} found />
          <span>
            <span className="label">Resources</span>
            <strong>
              {def.name} ×{count}
            </strong>
          </span>
        </div>
      ))}
      <div className="debrief-gain">
        <span className="label">Battery used</span>
        <strong>{spend.wh}</strong>
        <small>{spend.pack}</small>
      </div>
    </div>
  )
}

/** What the workshop offers from now on because of the mission. */
function NewUpgrades({ ids }: { ids: readonly string[] }) {
  const words = useControlText()
  const defs = ids.flatMap((id) => upgradeById(id) ?? [])
  if (defs.length === 0) return null
  return (
    <section className="debrief-section">
      <h3 className="label">New in the workshop</h3>
      <ul className="debrief-upgrades">
        {defs.map((def) => (
          <li key={def.id}>
            <UpgradeArt id={def.id} part={def.part} />
            <span>
              <strong>{def.name}</strong>
              <small>{words(def.description)}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
