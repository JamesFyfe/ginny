import { useEffect } from 'react'
import { depositForm, depositsOf } from '../config/deposits.ts'
import { materialFound, occupiedSlots, storeSlots } from '../game/lab.ts'
import { materials, type MaterialDef } from '../game/materials.ts'
import { materialUses } from '../game/upgrades.ts'
import { materialIdentified } from '../game/waypoints.ts'
import { useCampaign } from '../state/campaign.ts'
import { useEscapeLayer } from './escape.ts'
import { captureMouse } from './pointer.ts'
import { useResources } from './resources.ts'
import { keepFlightKeys } from './ui.ts'
import { useWorkshop } from './workshop.ts'

/**
 * Percy's store and every material Ginny can collect (docs/upgrades.md,
 * "Materials"). R opens it anywhere (resources.ts); it does not hold the clock, so
 * reading it fills charging time. The workshop shows the same list as a tab.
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
          <StoreCount />
          <button type="button" className="icon-button" aria-label="Close" onMouseDown={keepFlightKeys} onClick={closeAndFly}>
            ×
          </button>
        </header>
        <ResourcesPanel />
      </section>
    </div>
  )
}

/** "Percy's store 4 / 8". */
export function StoreCount() {
  const live = useCampaign((state) => state.live)
  const units = occupiedSlots(live)
  const slots = storeSlots(live)
  return (
    <span className={units >= slots ? 'resources-count full' : 'resources-count'}>
      Percy's store {units} / {slots}
      {live.analyses.length > 0 && ` (including ${live.analyses.length} in lab)`}
    </span>
  )
}

/** Every material, found or not, with what Percy holds of it. */
export function ResourcesPanel() {
  const live = useCampaign((state) => state.live)
  const discard = useCampaign((state) => state.discard)
  return (
    <ul className="resources-list">
      {materials.map((def) => {
        const found = materialFound(live, def.id)
        // Tagged from the camera (T): named and described, but not found until a sample is analysed.
        const known = materialIdentified(live, def.id, found)
        const count = live.store[def.id] ?? 0
        // Nothing hints at the one that cannot be looked for.
        if (def.only && !found) return null
        const uses = materialUses(def.id).map((use) => `${use.def.name} ×${use.count}`)
        return (
          <li key={def.id} className={found ? 'resource' : known ? 'resource identified' : 'resource unknown'}>
            <MaterialArt def={def} found={known} />
            <div className="resource-main">
              <div className="resource-head">
                <span className="resource-name">
                  {known ? <i className="resource-scan" style={{ background: def.scanColour }} title="Its colour on the scanner" /> : null}
                  {known ? def.name : 'Not found yet'}
                </span>
                <span className="resource-held">{count > 0 ? `${count} in store` : found ? '' : known ? 'Tagged only' : ''}</span>
              </div>
              {known ? (
                <>
                  <p className="resource-text">{def.what}</p>
                  <p className="resource-text">
                    <span className="resource-label">Look</span> {def.look}
                  </p>
                  <p className="resource-text">
                    <span className="resource-label">Forms</span> {def.forms}
                  </p>
                  <p className="resource-text">
                    <span className="resource-label">Found</span> {def.where}
                  </p>
                </>
              ) : (
                <p className="resource-text">
                  <span className="resource-label">Hint</span> {def.hint}
                  {depositsOf(def.id).length > 0 ? ` ${depositsOf(def.id).length} known spots.` : ''}
                </p>
              )}
              {uses.length > 0 ? (
                <p className="resource-text resource-uses">
                  <span className="resource-label">Used by</span> {uses.join(', ')}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              className="workshop-secondary resource-discard"
              disabled={count <= 0 || def.only === true}
              title={def.only ? 'There is no more of this' : 'Discard one unit to free a slot'}
              onMouseDown={keepFlightKeys}
              onClick={() => discard(def.id)}
            >
              Discard 1
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** A specimen in the same colour and form as its field deposit. */
export function MaterialArt({ def, found }: { def: MaterialDef; found: boolean }) {
  const shape = depositForm(def.id)
  const sand = shape === 'drift' || shape === 'ripple'
  const angular = shape === 'chunk' || shape === 'vein'
  const seed = [...def.id].reduce((total, char) => total + char.charCodeAt(0), 0)
  const grains = Array.from({ length: sand ? 30 : angular ? 5 : 10 }, (_, index) => {
    const a = ((seed * 37 + index * 83) % 360) * (Math.PI / 180)
    const r = 5 + ((seed + index * 29) % 14)
    const size = (sand ? 1.5 : angular ? 7 : 4) + ((seed + index * 11) % 4)
    return { x: 32 + Math.cos(a) * r, y: 34 + Math.sin(a) * r * 0.6, size }
  }).sort((a, b) => a.y - b.y)
  return (
    <svg className="resource-art" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="10" fill="#15100d" />
      <ellipse cx="32" cy="40" rx="26" ry="13" fill="#30241c" />
      <g fill={found ? def.colour : '#2c2622'} stroke="#ffffff44" strokeWidth="0.12" opacity={found ? 1 : 0.3}>
        {sand && <path d="M6 40Q32 3 58 40Q32 56 6 40Z" strokeWidth="1" />}
        {grains.map(({ x, y, size }, index) => (
          <g key={index} transform={`translate(${x} ${y}) scale(${size} ${shape === 'pebble' ? size * 0.65 : size})`}>
            {angular ? (
              <>
                <path d="M-1 .6L-.6 -.7L.5 -1L1 .5L.25 1Z" />
                <path d="M.5 -1L1 .5L.25 1L-.15 -.1Z" fill="#0004" stroke="none" />
                <path d="M-1 .6L-.6 -.7L.5 -1L-.15 -.1Z" fill="#fff6" stroke="none" />
              </>
            ) : (
              <>
                <circle r="1" />
                <ellipse cx="-.25" cy="-.35" rx=".42" ry=".24" fill="#fff5" stroke="none" />
              </>
            )}
          </g>
        ))}
      </g>
      {!found && <text x="32" y="36" textAnchor="middle" fontSize="18" fill="#ffffff8c">?</text>}
    </svg>
  )
}
