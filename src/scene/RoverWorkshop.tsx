import { dustTuning } from '../config/campaign.ts'
import { panelFactor } from '../game/dust.ts'
import { storeSlots, storeUnits, tubesFilled } from '../game/lab.ts'
import { formatCounts, materialName } from '../game/materials.ts'
import { legPercent, legRepairCheck, legRepairCost, legSeverity } from '../game/legs.ts'
import {
  availableUpgrades,
  canAfford,
  craftStats,
  hasLandingLight,
  hasMaterials,
  instrumentsFor,
  toolsFor,
  shownStats,
  statChanges,
  statSpecs,
  upgradeById,
  type UpgradeDef,
} from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { useEscapeLayer } from './escape.ts'
import { useFlightHud } from './hud.ts'
import { captureMouse } from './pointer.ts'
import { installing, startCleaning, useRoverArm } from './roverRig.ts'
import { keepFlightKeys } from './ui.ts'
import { UpgradeArt } from './UpgradeArt.tsx'
import { ResourcesPanel, StoreCount } from './Resources.tsx'
import { setWorkshopOpen, setWorkshopTab, useWorkshop } from './workshop.ts'

/**
 * The rover's arm, offered only while Ginny is parked on Percy's pad:
 * spend Insight on upgrades and blow dust off the solar panel. E opens it as a
 * window in the middle of the screen; its ×, Esc, or taking off closes it. Percy
 * holds still while it is open. Charging starts on its own once she is on the pad.
 */
export function RoverWorkshop() {
  const parked = useFlightHud((state) => state.onPad && state.grounded && !state.crashed)
  const spinning = useFlightHud((state) => state.rotor > 0)
  const open = useWorkshop((state) => state.open)
  const job = useRoverArm((state) => state.job?.kind ?? null)
  const fitting = useCampaign((state) =>
    state.sleep?.goal === 'install' && state.sleep.repair
      ? 'repair'
      : state.sleep?.goal === 'install' && state.sleep.upgradeId
        ? upgradeById(state.sleep.upgradeId)?.name
        : undefined,
  )
  if (!parked) return null
  if (fitting) return null
  if (job) {
    return <p className="interact-prompt panel">{job === 'clean' ? 'Percy is cleaning the panel…' : 'Percy is taking the samples…'}</p>
  }
  if (!open) {
    return (
      <p className="interact-prompt panel">
        <kbd>E</kbd> Rover workshop{spinning ? ' (once the rotors stop)' : ''}
      </p>
    )
  }
  return <WorkshopWindow />
}

function WorkshopWindow() {
  const live = useCampaign((state) => state.live)
  const busy = useCampaign((state) => state.sleep != null)
  const tab = useWorkshop((state) => state.tab)
  const close = () => setWorkshopOpen(false)
  // The × button goes straight back to flying; Escape steps back to the cursor first.
  const closeAndFly = () => {
    close()
    captureMouse()
  }
  useEscapeLayer(true, close)

  const available = availableUpgrades(live)
  const stats = craftStats(live.owned)
  const installed = live.owned.flatMap((id) => upgradeById(id) ?? [])
  const tools = toolsFor(live.owned)
  const instruments = instrumentsFor(live.owned)
  const tubes = tubesFilled(live)
  const dustPct = Math.round(live.panelDust * 100)
  const dusty = live.panelDust >= 0.005
  const dirty = live.panelDust >= dustTuning.warnAbove
  // The gas puff would be lost in the downwash, and a moving rotor is no place for an arm.
  const spinning = useFlightHud((state) => state.rotor > 0)

  const buy = (def: UpgradeDef) => {
    if (installing()) return
    // Close the window so the arm's work can be watched.
    setWorkshopOpen(false)
    useCampaign.getState().buy(def.id)
  }
  const clean = () => {
    // Close the window so the arm can be watched; FlightWorld applies the clean when the puff ends.
    setWorkshopOpen(false)
    startCleaning()
  }
  const legPct = legPercent(live.legDamage)
  const repairCost = legRepairCost(live.legDamage)
  const repairCheck = legRepairCheck(live)
  // Close the window so the arm's work can be watched. A refusal stays open and says why.
  const repair = () => {
    if (installing()) return
    if (repairCheck === 'ok') setWorkshopOpen(false)
    useCampaign.getState().repairLegs()
  }
  return (
    <div className="modal-backdrop" onMouseDown={keepFlightKeys} onClick={close}>
      <section
        className="workshop modal panel"
        role="dialog"
        aria-modal="true"
        aria-label="Rover workshop"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>Rover workshop</h2>
          <span className="workshop-insight">{live.insight} Insight</span>
          <button type="button" className="icon-button" aria-label="Close" onMouseDown={keepFlightKeys} onClick={closeAndFly}>
            ×
          </button>
        </header>

        <nav className="workshop-tabs" aria-label="Workshop">
          {(['upgrades', 'resources'] as const).map((name) => (
            <button
              key={name}
              type="button"
              className={tab === name ? 'workshop-tab active' : 'workshop-tab'}
              aria-pressed={tab === name}
              onMouseDown={keepFlightKeys}
              onClick={() => setWorkshopTab(name)}
            >
              {name === 'upgrades' ? 'Upgrades' : 'Resources'}
              {name === 'resources' ? <kbd>R</kbd> : null}
            </button>
          ))}
          {tab === 'resources' ? <StoreCount /> : null}
        </nav>

        {tab === 'resources' ? (
          <ResourcesPanel />
        ) : (
        <div className="workshop-body">
          <aside className="workshop-ginny">
            <h3 className="label">Ginny</h3>
            <dl className="workshop-stats">
              {shownStats.map((key) => (
                <div key={key}>
                  <dt>{statSpecs[key].label}</dt>
                  <dd>{statSpecs[key].format(stats[key])}</dd>
                </div>
              ))}
            </dl>

            <h3 className="label workshop-subhead">Equipment</h3>
            <dl className="workshop-stats">
              <div>
                <dt>Sample tools</dt>
                <dd>{tools.map(capitalise).join(', ')}</dd>
              </div>
              <div>
                <dt>Instruments</dt>
                <dd>{instruments.length > 0 ? instruments.map(instrumentName).join(', ') : 'Camera only'}</dd>
              </div>
              <div>
                <dt>Landing light</dt>
                <dd>{hasLandingLight(live.owned) ? 'Fitted (L)' : 'None'}</dd>
              </div>
            </dl>

            <h3 className="label workshop-subhead">
              Percy's store {storeUnits(live)} / {storeSlots(live)}
            </h3>
            {storeUnits(live) > 0 ? (
              <ul className="workshop-installed">
                {Object.entries(live.store).map(([id, count]) => (
                  <li key={id}>
                    {count} {materialName(id)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="workshop-note">Empty. Bring Percy samples.</p>
            )}
            <p className="workshop-note">Sample tubes filled: {tubes}</p>

            <h3 className="label workshop-subhead">Installed</h3>
            {installed.length > 0 ? (
              <ul className="workshop-installed">
                {installed.map((def) => (
                  <li key={def.id}>{def.name}</li>
                ))}
              </ul>
            ) : (
              <p className="workshop-note">Stock, as she landed.</p>
            )}

            <div className={legSeverity(live.legDamage) !== 'ok' ? 'workshop-clean dirty' : 'workshop-clean'}>
              <span className="workshop-item">
                <span className="workshop-name">Legs {legPct > 0 ? `${legPct}% damaged` : 'sound'}</span>
                <small>
                  {repairCost
                    ? `Repair: ${repairCost.insight} Insight, ${formatCounts(repairCost.materials)}` +
                      (repairCheck === 'insight'
                        ? ` · needs ${repairCost.insight - live.insight} more Insight`
                        : repairCheck === 'material'
                          ? ` · ${Object.entries(repairCost.materials).map(([id]) => `${live.store[id] ?? 0} ${materialName(id)} in store`).join(', ')}`
                          : '')
                    : 'Hard landings damage them'}
                </small>
              </span>
              <button
                type="button"
                className="workshop-secondary"
                disabled={!repairCost || busy}
                onMouseDown={keepFlightKeys}
                onClick={repair}
              >
                Repair legs
              </button>
            </div>

            <div className={dirty ? 'workshop-clean dirty' : 'workshop-clean'}>
              <span className="workshop-item">
                <span className="workshop-name">Solar panel</span>
                <small>
                  {dusty ? `Dust ${dustPct}% · solar at ${Math.round(panelFactor(live.panelDust) * 100)}%` : 'Clean'}
                  {dirty ? ' · charging slowly, clean it now' : ''}
                  {dusty && spinning ? ' · stop the rotors first' : ''}
                </small>
              </span>
              <button
                type="button"
                className="workshop-secondary"
                disabled={!dusty || spinning || busy}
                title={spinning && dusty ? 'Stop the rotors first: hold Left Shift' : undefined}
                onMouseDown={keepFlightKeys}
                onClick={clean}
              >
                Clean panel
              </button>
            </div>
          </aside>

          <div className="workshop-shop">
            <h3 className="label">Upgrades</h3>
            {available.length > 0 ? (
              <ul className="upgrade-cards">
                {available.map((def) => (
                  <UpgradeCard
                    key={def.id}
                    def={def}
                    owned={live.owned}
                    affordable={canAfford(live, def)}
                    stocked={hasMaterials(live, def)}
                    store={live.store}
                    short={def.cost - live.insight}
                    disabled={busy}
                    onBuy={() => buy(def)}
                  />
                ))}
              </ul>
            ) : (
              <p className="workshop-note workshop-empty">
                Every part Percy carries is fitted. More will turn up as Percy drives on.
              </p>
            )}
          </div>
        </div>
        )}

      </section>
    </div>
  )
}

function UpgradeCard({
  def,
  owned,
  affordable,
  stocked,
  store,
  short,
  disabled,
  onBuy,
}: {
  def: UpgradeDef
  owned: readonly string[]
  affordable: boolean
  /** Percy holds the materials it needs, or it needs none. */
  stocked: boolean
  store: Readonly<Record<string, number>>
  short: number
  disabled: boolean
  onBuy: () => void
}) {
  const changes = statChanges(owned, def.id)
  return (
    <li className="upgrade-card">
      <UpgradeArt part={def.part} />
      <div className="upgrade-main">
        <div className="upgrade-head">
          <span className="upgrade-name">{def.name}</span>
        </div>
        <p className="upgrade-description">{def.description}</p>
        <ul className="upgrade-stats">
          {changes.map((change) => (
            <li key={change.key} className={change.improves ? 'gain' : 'cost'}>
              <span className="upgrade-stat-label">{change.label}</span>
              <span className="upgrade-stat-value">
                {change.from} <span aria-label="to">→</span> <strong>{change.to}</strong>
              </span>
            </li>
          ))}
          {Object.entries(def.materials ?? {}).map(([id, count]) => {
            const have = store[id] ?? 0
            return (
              <li key={id} className={have >= count ? 'gain' : 'cost'}>
                <span className="upgrade-stat-label">Uses</span>
                <span className="upgrade-stat-value">
                  {count} {materialName(id)} · {have} in store{have >= count ? '' : ' (R: where to find it)'}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <div className="upgrade-buy">
        <span className="upgrade-cost">{def.cost} Insight</span>
        <button
          type="button"
          className="workshop-buy"
          disabled={!affordable || !stocked || disabled}
          onMouseDown={keepFlightKeys}
          onClick={onBuy}
        >
          {!affordable ? `${short} more` : stocked ? 'Install' : 'Needs materials'}
        </button>
      </div>
    </li>
  )
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function instrumentName(kind: string): string {
  return kind === 'radar' ? 'Ground radar' : capitalise(kind)
}
