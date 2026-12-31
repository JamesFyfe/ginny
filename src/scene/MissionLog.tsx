import { useEffect, useRef } from 'react'
import { missionNote } from '../game/fieldNotes.ts'
import { loggedMissions, type LoggedMission } from '../game/missionLog.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGallery } from '../state/gallery.ts'
import { useEscapeLayer } from './escape.ts'
import { FieldPlate, NoteFacts } from './FieldNote.tsx'
import { useMissionLog } from './missionLog.ts'
import { usePick } from './pick.ts'
import { PickRow } from './PickRow.tsx'
import { captureMouse } from './pointer.ts'
import { WindowHints } from './Resources.tsx'
import { keepFlightKeys } from './ui.ts'
import { useWindowControls } from './windowControls.ts'
import { useWorkshop } from './workshop.ts'

/** The mission log (K, or its button under the board): every finished mission and what it told us. Laid out like Resources. */
export function MissionLogWindow() {
  const open = useMissionLog((state) => state.open)
  const workshop = useWorkshop((state) => state.open)
  const close = () => useMissionLog.setState({ open: false })
  useEscapeLayer(open && !workshop, close)
  useEffect(() => {
    if (workshop) useMissionLog.setState({ open: false })
  }, [workshop])
  if (!open || workshop) return null
  const closeAndFly = () => {
    close()
    captureMouse()
  }
  return (
    <div className="modal-backdrop" onMouseDown={keepFlightKeys} onClick={close}>
      <section
        className="resources modal panel"
        role="dialog"
        aria-modal="true"
        aria-label="Mission log"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>Mission log</h2>
          <button type="button" className="icon-button" aria-label="Close" onMouseDown={keepFlightKeys} onClick={closeAndFly}>
            ×
          </button>
        </header>
        <LogPanel />
        <footer className="workshop-foot">
          <WindowHints />
        </footer>
      </section>
    </div>
  )
}

function LogPanel() {
  const live = useCampaign((state) => state.live)
  const panel = useRef<HTMLDivElement>(null)
  const items = loggedMissions(live)
  const { picked, choose, step } = usePick(items.map(({ def }) => def.id))
  const shown = items.find(({ def }) => def.id === picked)
  useEffect(() => {
    void useGallery.getState().load()
  }, [])
  useWindowControls(panel, (action) => {
    if (action !== 'up' && action !== 'down') return false
    step(action === 'down' ? 1 : -1)
    return true
  })
  return (
    <div className="workshop-body log-body" ref={panel}>
      <div className="workshop-list">
        {items.length === 0 ? <p className="workshop-note">Finished missions go here, with what they told us.</p> : null}
        <ul className="picks">
          {items.map(({ def, state }) => {
            const done = state.status === 'complete'
            return (
              <PickRow key={def.id} picked={def.id === picked} className={done ? '' : 'dim'} onPick={() => choose(def.id)}>
                <span className="pick-main">
                  <span className="pick-name">{def.title}</span>
                  {done ? null : <small>Expired</small>}
                </span>
                {done && def.insight > 0 ? <span className="pick-side">+{def.insight}</span> : null}
              </PickRow>
            )
          })}
        </ul>
      </div>
      <article className="workshop-detail">
        {/* Each mission starts at the top. */}
        <div className="workshop-detail-scroll" data-pad-scroll key={picked}>
          {shown ? <LoggedDetail {...shown} /> : null}
        </div>
      </article>
    </div>
  )
}

/** Why we went and what came of it. An expired one does not say what was missed. */
function LoggedDetail({ def, state }: LoggedMission) {
  const done = state.status === 'complete'
  const note = done ? missionNote(def.id) : undefined
  const result = done ? [def.sample?.result, def.learned].filter(Boolean).join(' ') : ''
  return (
    <>
      {note ? <FieldPlate note={note} name={def.title} /> : null}
      <h3 className="log-title">{def.title}</h3>
      {def.why ? <p className="mission-why">{def.why}</p> : null}
      {result ? (
        <>
          <h4 className="label">What we learned</h4>
          <p className="log-result">{result}</p>
        </>
      ) : null}
      {note ? (
        <dl className="workshop-facts">
          {note.what ? (
            <div>
              <dt>{note.name}</dt>
              <dd>{note.what}</dd>
            </div>
          ) : null}
          <NoteFacts note={note} />
        </dl>
      ) : null}
      {done ? <MissionPhotos title={def.title} /> : null}
    </>
  )
}

/** The player's own pictures that counted for the mission, first to last. */
function MissionPhotos({ title }: { title: string }) {
  const photos = useGallery((state) => state.photos)
  const own = (photos ?? []).filter((photo) => photo.mission === title && !photo.clip).slice(0, 6).reverse()
  if (own.length === 0) return null
  return (
    <>
      <h4 className="label">Your photos</h4>
      <div className="log-photos">
        {own.map((photo) => (
          <img key={photo.id} src={photo.thumbUrl} alt={photo.shot ?? title} loading="lazy" />
        ))}
      </div>
    </>
  )
}
