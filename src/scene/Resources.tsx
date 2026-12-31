import { useEffect, useRef } from 'react'
import { storeTuning } from '../config/deposits.ts'
import { materialNote } from '../game/fieldNotes.ts'
import { materialFound, occupiedSlots, storeUnits } from '../game/lab.ts'
import { materials, type MaterialDef } from '../game/materials.ts'
import { materialUses } from '../game/upgrades.ts'
import { materialIdentified } from '../game/waypoints.ts'
import { useCampaign } from '../state/campaign.ts'
import { useEscapeLayer } from './escape.ts'
import { Key } from './Key.tsx'
import { MaterialArt } from './MaterialArt.tsx'
import { usePick } from './pick.ts'
import { PickRow } from './PickRow.tsx'
import { captureMouse } from './pointer.ts'
import { FieldPlate, NoteFacts } from './FieldNote.tsx'
import { useResources } from './resources.ts'
import { keepFlightKeys } from './ui.ts'
import { UpgradeArt } from './UpgradeArt.tsx'
import { useWindowControls } from './windowControls.ts'
import { useWorkshop } from './workshop.ts'

/**
 * Percy's store and every material found so far
 * (docs/resources.md, "Resources window and tagging"). R opens it anywhere (resources.ts); it does not hold the clock, so
 * reading it fills charging time. The workshop shows the same as a tab.
 */
export function ResourcesWindow() {
  const open = useResources((state) => state.open)
  const workshop = useWorkshop((state) => state.open)
  const close = () => useResources.setState({ open: false })
  useEscapeLayer(open && !workshop, close)
  // The workshop has its own tab for this.
  useEffect(() => {
    if (workshop) useResources.setState({ open: false })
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
        aria-label="Resources"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>Resources</h2>
          <button type="button" className="icon-button" aria-label="Close" onMouseDown={keepFlightKeys} onClick={closeAndFly}>
            ×
          </button>
        </header>
        <ResourcesPanel />
        <footer className="workshop-foot">
          <WindowHints />
        </footer>
      </section>
    </div>
  )
}

/** "Percy's store 4 / 8". */
export function StoreCount() {
  const live = useCampaign((state) => state.live)
  const units = occupiedSlots(live)
  const reserved = units - storeUnits(live)
  const slots = storeTuning.storeSlots
  return (
    <span className={units >= slots ? 'resources-count full' : 'resources-count'}>
      Percy's store {units} / {slots}
      {reserved > 0 && ` (including ${reserved} in lab)`}
    </span>
  )
}

/** How to work Resources and the mission log, for whatever is in use. */
export function WindowHints() {
  return (
    <p className="window-hints">
      <span>
        <Key k="Window ↑ ↓" /> Choose
      </span>
      <span>
        <Key k="Window Esc" /> Close
      </span>
    </p>
  )
}

/** Every material found so far, with what Percy holds of it. The picked one's details are beside the list. */
export function ResourcesPanel() {
  const live = useCampaign((state) => state.live)
  const discard = useCampaign((state) => state.discard)
  const panel = useRef<HTMLDivElement>(null)
  const rows = materials
    .map((def) => {
      const found = materialFound(live, def.id)
      // Older saves may have named materials through a camera tag.
      return { def, found, known: materialIdentified(live, def.id, found), count: live.store[def.id] ?? 0 }
    })
    .filter((row) => row.known)
  const supplies = rows.filter((row) => !row.def.scienceOnly)
  const science = rows.filter((row) => row.def.scienceOnly)
  const { picked, choose, step } = usePick([...supplies, ...science].map((row) => row.def.id))
  const shown = rows.find((row) => row.def.id === picked)
  const canDiscard = shown != null && shown.count > 0 && !shown.def.only
  const discardShown = () => {
    if (canDiscard) discard(shown.def.id)
  }
  useWindowControls(panel, (action) => {
    if (action === 'up' || action === 'down') step(action === 'down' ? 1 : -1)
    else if (action === 'square') discardShown()
    else return false
    return true
  })
  const row = ({ def, found, count }: (typeof rows)[number]) => (
    <PickRow key={def.id} picked={def.id === picked} onPick={() => choose(def.id)}>
      <MaterialArt def={def} found />
      <span className="pick-main">
        <span className="pick-name">
          <i className="resource-scan" style={{ background: def.scanColour }} title="Its colour on the scanner" />
          {def.name}
        </span>
        {found ? null : <small>Tagged only</small>}
      </span>
      {count > 0 ? <span className="pick-side good">{count}</span> : null}
    </PickRow>
  )
  return (
    <div className="workshop-body" ref={panel}>
      <div className="workshop-list">
        <StoreCount />
        {rows.length === 0 ? <p className="workshop-note">Nothing here yet. Each new material is added once Percy has a sample.</p> : null}
        <ul className="picks">{supplies.map(row)}</ul>
        {science.length > 0 ? (
          <>
            <h3 className="label">Science samples</h3>
            <ul className="picks">{science.map(row)}</ul>
          </>
        ) : null}
      </div>
      <article className="workshop-detail">
        {/* Each material starts at the top. */}
        <div className="workshop-detail-scroll" data-pad-scroll key={picked}>
          {shown ? <ResourceDetail def={shown.def} count={shown.count} owned={live.owned} /> : null}
        </div>
        {shown && !shown.def.scienceOnly ? (
          <button
            type="button"
            className="workshop-action quiet"
            disabled={!canDiscard}
            title={shown.def.only ? 'There is no more of this' : 'Discard one unit to free a slot'}
            onClick={discardShown}
          >
            Discard 1 <Key k="F" />
          </button>
        ) : null}
      </article>
    </div>
  )
}

function ResourceDetail({ def, count, owned }: { def: MaterialDef; count: number; owned: readonly string[] }) {
  const uses = def.scienceOnly ? [] : materialUses(def.id)
  const note = materialNote(def.id)
  return (
    <>
      {note ? <FieldPlate note={note} name={def.name} /> : null}
      <p className="label">{def.scienceOnly ? 'Science sample' : count > 0 ? `${count} in Percy's store` : 'None in store'}</p>
      <h3 className="log-title">{def.name}</h3>
      <p className="workshop-text">{def.what}</p>
      <dl className="workshop-facts">
        <div>
          <dt>Look</dt>
          <dd>{def.look}</dd>
        </div>
        <div>
          <dt>Forms</dt>
          <dd>{def.forms}</dd>
        </div>
        <div>
          <dt>Found</dt>
          <dd>{def.where}</dd>
        </div>
        {note ? <NoteFacts note={note} /> : null}
        <div>
          <dt>{def.scienceOnly ? 'Look closer' : 'Workshop'}</dt>
          <dd>
            {def.use}
            {uses.length > 0 ? (
              <ul className="resource-uses">
                {uses.map((use) => (
                  <li key={use.def.id}>
                    <UpgradeArt id={use.def.id} part={use.def.part} />
                    {use.def.name}
                    {owned.includes(use.def.id) ? <span className="fitted" title="Fitted">✓</span> : <small>×{use.count}</small>}
                  </li>
                ))}
              </ul>
            ) : null}
          </dd>
        </div>
      </dl>
    </>
  )
}
