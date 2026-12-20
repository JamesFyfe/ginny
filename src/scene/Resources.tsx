import { useEffect } from 'react'
import { depositsOf } from '../config/deposits.ts'
import { materialFound, storeSlots, storeUnits } from '../game/lab.ts'
import { materials, type MaterialDef } from '../game/materials.ts'
import { materialUses } from '../game/upgrades.ts'
import { materialIdentified } from '../game/waypoints.ts'
import { legRepairTuning } from '../config/legs.ts'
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

/** "Percy's store 4 / 6". */
export function StoreCount() {
  const live = useCampaign((state) => state.live)
  const units = storeUnits(live)
  const slots = storeSlots(live)
  return (
    <span className={units >= slots ? 'resources-count full' : 'resources-count'}>
      Percy's store {units} / {slots}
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
        const uses = [
          ...materialUses(def.id).map((use) => `${use.def.name} ×${use.count}`),
          ...(def.id === legRepairTuning.material ? [`Leg repair ×${legRepairTuning.units}`] : []),
        ]
        return (
          <li key={def.id} className={found ? 'resource' : known ? 'resource identified' : 'resource unknown'}>
            <MaterialArt def={def} found={known} />
            <div className="resource-main">
              <div className="resource-head">
                <span className="resource-name">{known ? def.name : 'Not found yet'}</span>
                <span className="resource-held">{count > 0 ? `${count} in store` : found ? '' : known ? 'Identified, not sampled yet' : ''}</span>
              </div>
              {known ? (
                <>
                  <p className="resource-text">{def.what}</p>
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
              disabled={count <= 0}
              title="Throw one unit out to make room"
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

/** Placeholder picture: a swatch of grains in the material's colour, or a silhouette before it is found. */
export function MaterialArt({ def, found }: { def: MaterialDef; found: boolean }) {
  const fill = found ? def.colour : '#2c2622'
  const stroke = found ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.12)'
  // A few grains, laid out from the id so each material looks a little different.
  const seed = [...def.id].reduce((total, char) => total + char.charCodeAt(0), 0)
  const grains = Array.from({ length: 9 }, (_, index) => {
    const a = ((seed * 37 + index * 83) % 360) * (Math.PI / 180)
    const r = 6 + ((seed + index * 29) % 15)
    return { x: 32 + Math.cos(a) * r, y: 36 + Math.sin(a) * r * 0.6, size: 3 + ((seed + index * 11) % 5) }
  })
  return (
    <svg className="resource-art" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="0" y="0" width="64" height="64" rx="10" fill="#15100d" />
      <ellipse cx="32" cy="40" rx="24" ry="10" fill="rgba(255,255,255,0.04)" />
      {grains.map((grain, index) => (
        <circle key={index} cx={grain.x} cy={grain.y} r={grain.size} fill={fill} stroke={stroke} strokeWidth="1" />
      ))}
      {found ? null : (
        <text x="32" y="26" textAnchor="middle" fontSize="18" fill="rgba(255,255,255,0.35)">
          ?
        </text>
      )}
    </svg>
  )
}
