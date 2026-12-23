import { dustTuning } from '../config/campaign.ts'
import { panelFactor } from '../game/dust.ts'
import { storeSlots, storeUnits, tubesFilled } from '../game/lab.ts'
import { materialName } from '../game/materials.ts'
import {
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
import { shelves, topShelf } from '../game/workshopShelves.ts'
import { useCampaign } from '../state/campaign.ts'
import { useEscapeLayer } from './escape.ts'
import { useFlightHud } from './hud.ts'
import { captureMouse } from './pointer.ts'
import { useEffect, useState, type ReactNode } from 'react'
import { installing, queueUpgrade, startCleaning, useRoverArm } from './roverRig.ts'
import { keepFlightKeys } from './ui.ts'
import { UpgradeArt } from './UpgradeArt.tsx'
import { ResourcesPanel, StoreCount } from './Resources.tsx'
import { setWorkshopOpen, setWorkshopTab, toggleWorkshopSection, useWorkshop } from './workshop.ts'

/**
 * The rover's arm, offered only while Ginny is parked on Percy's pad:
 * spend Insight on upgrades and blow dust off the solar panel. E opens it as a
 * window in the middle of the screen; its ×, Esc, or taking off closes it. Buying or
 * cleaning leaves it open: it shows the arm's progress, and one more part can wait its
 * turn. What Ginny can have now is on top, the rest folded away in groups.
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
  // The top shelf is settled when the window opens, so nothing jumps about under the cursor.
  const [top] = useState(() => topShelf(next))
  const laid = shelves(next, top)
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
  const card = (def: UpgradeDef) => (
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
  )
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
                onClick={startCleaning}
              >
                {job === 'clean' ? 'Cleaning…' : 'Clean panel'}
              </button>
            </div>

            <Fold id="stats" title="Ginny's numbers">
            <dl className="workshop-stats">
              {shownStats.map((key) => (
                <div key={key}>
                  <dt>{statSpecs[key].label}</dt>
                  <dd>{statSpecs[key].format(stats[key])}</dd>
                </div>
              ))}
            </dl>
            </Fold>

            <Fold id="equipment" title="Equipment">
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
            </Fold>

            <Fold id="installed" title="Installed" count={installed.length}>
              {installed.length > 0 ? (
                <ul className="workshop-installed">
                  {installed.map((def) => (
                    <li key={def.id}>{def.name}</li>
                  ))}
                </ul>
              ) : (
                <p className="workshop-note">No upgrades fitted.</p>
              )}
            </Fold>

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
          </aside>

          <div className="workshop-shop">
            <InstallProgress />
            {needed ? <p className="workshop-note workshop-needed">{toolFirstLine(needed)}</p> : null}
            {queued ? (
              <p className="workshop-note">{upgradeById(queued)?.name ?? 'Upgrade'} goes on next, once the arm is free.</p>
            ) : job === 'clean' ? (
              <p className="workshop-note">Percy is cleaning the panel. Upgrades install after cleaning.</p>
            ) : null}
            {laid.top.length > 0 ? (
              <>
                <h3 className="label">Ready to fit</h3>
                <ul className="upgrade-cards">{laid.top.map(card)}</ul>
              </>
            ) : laid.groups.length > 0 ? (
              <p className="workshop-note">Nothing more to fit right now. Samples and missions earn Insight.</p>
            ) : (
              <p className="workshop-note workshop-empty">All available upgrades fitted.</p>
            )}
            {laid.groups.length > 0 ? <h3 className="label workshop-subhead">Save up for</h3> : null}
            {laid.groups.map((group) => (
              <Fold key={group.id} id={group.id} title={group.name} count={group.defs.length}>
                <ul className="upgrade-cards">{group.defs.map(card)}</ul>
              </Fold>
            ))}
          </div>
        </div>
        )}

      </section>
    </div>
  )
}

/** A heading that opens and closes what is under it. It stays as the player left it. */
function Fold({ id, title, count, children }: { id: string; title: string; count?: number; children: ReactNode }) {
  const open = useWorkshop((state) => state.sections.includes(id))
  return (
    <section className="workshop-fold">
      <button type="button" className="workshop-fold-head" aria-expanded={open} onMouseDown={keepFlightKeys} onClick={() => toggleWorkshopSection(id)}>
        <span className="workshop-fold-arrow" aria-hidden="true" />
        {title}
        {count != null ? <span className="workshop-fold-count">{count}</span> : null}
      </button>
      {open ? children : null}
    </section>
  )
}

/** What the arm is fitting now and how far along it is. Its own component, as it changes every frame. */
function InstallProgress() {
  const run = useCampaign((state) => state.sleep)
  if (run?.goal !== 'install' || !run.upgradeId) return null
  const fitting = installing()
  const progress = fitting?.progress ?? 0
  const name = upgradeById(run.upgradeId)?.name ?? 'the upgrade'
  const line = run.software ? `Sending ${name} over the radio. Percy drives on.` : fitting && !fitting.waiting ? `Fitting ${name}` : `${name}: Percy's arm is reaching over`
  return (
    <div className="workshop-fitting" role="status">
      <p className="workshop-note">{line}</p>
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
  const [open, setOpen] = useState(false)
  return (
    <li className="upgrade-card">
      <UpgradeArt id={def.id} part={def.part} />
      <div className="upgrade-main">
        <div className="upgrade-head">
          <span className="upgrade-name">{def.name}</span>
          {changes.length > 0 ? (
            <button type="button" className="upgrade-details" aria-expanded={open} onMouseDown={keepFlightKeys} onClick={() => setOpen(!open)}>
              {open ? 'Hide numbers' : 'Numbers'}
            </button>
          ) : null}
        </div>
        <p className="upgrade-description">{def.description}</p>
        {check === 'reserved' && refusal ? <p className="upgrade-description upgrade-reserved">{refusal}</p> : null}
        {open ? (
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
