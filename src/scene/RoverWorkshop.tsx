import { dustTuning } from '../config/campaign.ts'
import { panelFactor } from '../game/dust.ts'
import { storeSlots, storeUnits, tubesFilled } from '../game/lab.ts'
import { materialName } from '../game/materials.ts'
import {
  availableUpgrades,
  buyCheck,
  buyRefusal,
  craftStats,
  finishInstall,
  hasLandingLight,
  instrumentsFor,
  neededTool,
  scanRangeFor,
  toolFirstLine,
  toolsFor,
  shownStats,
  statChanges,
  statSpecs,
  upgradeById,
  type BuyCheck,
  type UpgradeDef,
} from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { useEscapeLayer } from './escape.ts'
import { useFlightHud } from './hud.ts'
import { captureMouse } from './pointer.ts'
import { useEffect } from 'react'
import { installing, queueUpgrade, startCleaning, useRoverArm } from './roverRig.ts'
import { keepFlightKeys } from './ui.ts'
import { UpgradeArt } from './UpgradeArt.tsx'
import { ResourcesPanel, StoreCount } from './Resources.tsx'
import { setWorkshopOpen, setWorkshopTab, useWorkshop } from './workshop.ts'

/**
 * The rover's arm, offered only while Ginny is parked on Percy's pad:
 * spend Insight on upgrades and blow dust off the solar panel. E opens it as a
 * window in the middle of the screen; its ×, Esc, or taking off closes it. Buying
 * leaves it open: it shows the arm's progress, and one more part can wait its turn.
 * Charging starts on its own once she is on the pad.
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
  const queued = useRoverArm((state) => state.queued)
  // An upgrade bought while the arm was busy: fit it once the arm is free, or forget it if she leaves.
  useEffect(() => {
    if (!queued) return
    if (!parked) queueUpgrade(null)
    else if (!job && !fitting) {
      queueUpgrade(null)
      useCampaign.getState().buy(queued)
    }
  }, [queued, parked, job, fitting])
  if (!parked) return null
  if (!open) {
    if (fitting) return null
    const busyLine = queued
      ? ` · ${upgradeById(queued)?.name ?? 'Upgrade'} waits for the arm`
      : job === 'clean'
        ? ' · Percy is cleaning the panel…'
        : job === 'handover'
          ? ' · Percy is collecting the sample…'
          : ''
    return (
      <p className="interact-prompt panel">
        <kbd>E</kbd> Rover workshop{spinning ? ' (once the rotors stop)' : ''}
        {busyLine}
      </p>
    )
  }
  return <WorkshopWindow />
}

function WorkshopWindow() {
  const live = useCampaign((state) => state.live)
  const busy = useCampaign((state) => state.sleep != null)
  const fittingId = useCampaign((state) => (state.sleep?.goal === 'install' ? state.sleep.upgradeId : undefined))
  const tab = useWorkshop((state) => state.tab)
  const close = () => setWorkshopOpen(false)
  // The × button goes straight back to flying; Escape steps back to the cursor first.
  const closeAndFly = () => {
    close()
    captureMouse()
  }
  useEscapeLayer(true, close)

  // A part waiting its turn goes on after the one being fitted, so judge it as if that one were on.
  const next = fittingId ? finishInstall(live, fittingId) : live
  const available = availableUpgrades(next)
  const needed = neededTool(next)
  const scanRange = scanRangeFor(live.owned)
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

  const job = useRoverArm((state) => state.job?.kind ?? null)
  const queued = useRoverArm((state) => state.queued)
  const buy = (def: UpgradeDef) => {
    // What the arm is doing (fitting a part, cleaning, collecting a sample) finishes first
    // and this one goes on straight after.
    if (installing() || job) {
      queueUpgrade(def.id)
      return
    }
    useCampaign.getState().buy(def.id)
  }
  const clean = () => {
    // Close the window so the arm can be watched; FlightWorld applies the clean when the puff ends.
    setWorkshopOpen(false)
    startCleaning()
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
              <div>
                <dt>Resource scanner</dt>
                <dd>{scanRange > 0 ? `${statSpecs.scanRange.format(scanRange)} (G)` : 'None'}</dd>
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
              <p className="workshop-note">No upgrades fitted.</p>
            )}

            <div className={dirty ? 'workshop-clean dirty' : 'workshop-clean'}>
              <span className="workshop-item">
                <span className="workshop-name">Solar panel</span>
                <small>
                  {dusty ? `Dust ${dustPct}% · solar at ${Math.round(panelFactor(live.panelDust) * 100)}%` : 'Clean'}
                  {dirty ? ' · clean to charge faster' : ''}
                  {dusty && spinning ? ' · stop the rotors first' : ''}
                </small>
              </span>
              <button
                type="button"
                className="workshop-secondary"
                disabled={!dusty || spinning || busy || job != null || queued != null}
                title={spinning && dusty ? 'Hold Left Shift to stop the rotors' : undefined}
                onMouseDown={keepFlightKeys}
                onClick={clean}
              >
                Clean panel
              </button>
            </div>
          </aside>

          <div className="workshop-shop">
            <h3 className="label">Upgrades</h3>
            <InstallProgress />
            {needed ? <p className="workshop-note workshop-needed">{toolFirstLine(needed)}</p> : null}
            {queued ? (
              <p className="workshop-note">{upgradeById(queued)?.name ?? 'Upgrade'} goes on next, once the arm is free.</p>
            ) : job === 'clean' ? (
              <p className="workshop-note">Percy is cleaning the panel. Upgrades install after cleaning.</p>
            ) : null}
            {available.length > 0 ? (
              <ul className="upgrade-cards">
                {available.map((def) => (
                  <UpgradeCard
                    key={def.id}
                    def={def}
                    owned={next.owned}
                    check={buyCheck(next, def.id)}
                    refusal={buyRefusal(next, def.id)}
                    store={live.store}
                    short={def.cost - live.insight}
                    queue={queued === def.id ? 'queued' : queued != null ? 'full' : busy || job != null ? 'open' : null}
                    onBuy={() => (queued === def.id ? queueUpgrade(null) : buy(def))}
                  />
                ))}
              </ul>
            ) : (
              <p className="workshop-note workshop-empty">
                All available upgrades fitted.
              </p>
            )}
          </div>
        </div>
        )}

      </section>
    </div>
  )
}

/** What the arm is fitting now and how far along it is. Its own component, as it changes every frame. */
function InstallProgress() {
  const run = useCampaign((state) => state.sleep)
  if (run?.goal !== 'install' || !run.upgradeId) return null
  const fitting = installing()
  const progress = fitting?.progress ?? 0
  const name = upgradeById(run.upgradeId)?.name ?? 'the upgrade'
  return (
    <div className="workshop-fitting" role="status">
      <p className="workshop-note">{fitting && !fitting.waiting ? `Fitting ${name}` : `${name}: Percy's arm is reaching over`}</p>
      <span className="install-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(progress * 100)}%` }} />
      </span>
    </div>
  )
}

/** What the button says for each answer from the game rules. */
function buyLabel(check: BuyCheck, short: number, queue: 'queued' | 'full' | 'open' | null): string {
  if (queue === 'queued') return 'Cancel'
  if (check === 'ok') return queue ? 'Install next' : 'Install'
  if (check === 'insight') return `${short} more`
  if (check === 'material') return 'Needs materials'
  return 'Not yet'
}

function UpgradeCard({
  def,
  owned,
  check,
  refusal,
  store,
  short,
  queue,
  onBuy,
}: {
  def: UpgradeDef
  owned: readonly string[]
  /** What the game rules say to buying it now, and the line saying why not. */
  check: BuyCheck
  refusal: string | null
  store: Readonly<Record<string, number>>
  short: number
  /** The arm is busy: this one is waiting its turn, another is, or there is room for it to. Null when the arm is free. */
  queue: 'queued' | 'full' | 'open' | null
  onBuy: () => void
}) {
  const changes = statChanges(owned, def.id)
  return (
    <li className="upgrade-card">
      <UpgradeArt id={def.id} part={def.part} />
      <div className="upgrade-main">
        <div className="upgrade-head">
          <span className="upgrade-name">{def.name}</span>
        </div>
        <p className="upgrade-description">{def.description}</p>
        {check === 'reserved' && refusal ? <p className="upgrade-description upgrade-reserved">{refusal}</p> : null}
        {changes.length > 0 ? (
          <ul className="upgrade-stats">
            {changes.map((change) => (
              <li key={change.key} className={change.improves ? 'gain' : 'cost'}>
                <span className="upgrade-stat-label">{change.label}</span>
                <span className="upgrade-stat-value">
                  {change.from} <span aria-label="to">→</span> <strong>{change.to}</strong>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="upgrade-buy">
        <span className="upgrade-cost">{def.cost} Insight</span>
        {Object.entries(def.materials ?? {}).map(([id, count]) => {
          const have = store[id] ?? 0
          return (
            <span key={id} className={have >= count ? 'upgrade-material' : 'upgrade-material short'}>
              {count} {materialName(id)}
              {have >= count ? '' : ` · ${have} in store`}
            </span>
          )
        })}
        <button
          type="button"
          className="workshop-buy"
          disabled={queue !== 'queued' && (check !== 'ok' || queue === 'full')}
          title={queue === 'queued' ? undefined : (refusal ?? undefined)}
          onMouseDown={keepFlightKeys}
          onClick={onBuy}
        >
          {buyLabel(check, short, queue)}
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
