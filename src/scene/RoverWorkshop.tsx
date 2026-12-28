import { dustTuning } from '../config/campaign.ts'
import { panelFactor } from '../game/dust.ts'
import { materialFound, storeSlots, storeUnits, tubesFilled } from '../game/lab.ts'
import { bearingTo, compassPoint } from '../game/compass.ts'
import { wantedMaterials } from '../game/deposits.ts'
import { formatPatchMetres, nearestPatch } from '../game/goal.ts'
import { materialById, materialName } from '../game/materials.ts'
import { roverPose } from '../game/rover.ts'
import { storeTuning } from '../config/deposits.ts'
import {
  buyCheck,
  buyRefusal,
  craftStats,
  finishInstall,
  hasLandingLight,
  isFree,
  instrumentsFor,
  missingMaterials,
  neededTool,
  scanRangeFor,
  toolFirstLine,
  toolsFor,
  shownStats,
  statChanges,
  statSpecs,
  upgradeById,
  upgradeLevels,
  upgradeLines,
  upgradeParts,
  type BuyCheck,
  type UpgradeDef,
} from '../game/upgrades.ts'
import { shelves, topShelf } from '../game/workshopShelves.ts'
import { useCampaign } from '../state/campaign.ts'
import { useSandbox, workshopUpgrades } from '../state/sandbox.ts'
import { useEscapeLayer } from './escape.ts'
import { useFlightHud } from './hud.ts'
import { Key } from './Key.tsx'
import { useControlText } from './pad.ts'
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
 * turn. What Ginny can have now is on top; below it, what each other upgrade still needs
 * and where to find it.
 * Charging starts on its own once she is on the pad.
 */
export function RoverWorkshop() {
  const parked = useFlightHud((state) => state.onPad && state.grounded && !state.crashed)
  const spinning = useFlightHud((state) => state.rotor > 0)
  // The onboard view is for the camera: C goes back to the chase view, and the workshop.
  const filming = useFlightHud((state) => state.cameraMode === 'drone')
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
    if (fitting || filming) return null
    const busyLine = queued
      ? ` · ${upgradeById(queued)?.name ?? 'Upgrade'} waits for the arm`
      : job === 'clean'
        ? ' · Percy is cleaning the panel…'
        : job === 'handover'
          ? ' · Percy is collecting the sample…'
          : ''
    return (
      <p className="interact-prompt panel">
        <Key k="E" /> Rover workshop{spinning ? ' (once the rotors stop)' : ''}
        {busyLine}
      </p>
    )
  }
  return <WorkshopWindow />
}

const [firstPay, nextPay] = storeTuning.sampleInsight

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
  const sandbox = useSandbox((state) => state.on)
  const defs = workshopUpgrades(sandbox)
  const [top] = useState(() => topShelf(next, defs))
  // Free, all of it can go on now, the next level of a part just fitted included.
  const laid = shelves(next, sandbox ? topShelf(next, defs) : top, defs)
  // Nothing has to wait for the tool when everything is free.
  const needed = sandbox ? undefined : neededTool(next)
  const scanRange = scanRangeFor(live.owned)
  const stats = craftStats(live.owned)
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
  const percy = roverPose(live.rover)
  const words = useControlText()
  const card = (def: UpgradeDef) => (
    <UpgradeCard
      key={def.id}
      def={def}
      owned={next.owned}
      check={buyCheck(next, def.id, defs)}
      refusal={buyRefusal(next, def.id, defs)}
      store={live.store}
      short={live.insight < def.cost}
      percy={percy}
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
              data-pad-page={name === 'upgrades' ? 'previous' : 'next'}
              onMouseDown={keepFlightKeys}
              onClick={() => setWorkshopTab(name)}
            >
              {name === 'upgrades' ? 'Upgrades' : 'Resources'}
              {name === 'resources' ? <Key k="Workshop R" /> : null}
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
                title={spinning && dusty ? words('Hold Left Shift to stop the rotors') : undefined}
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
                <dd>{hasLandingLight(live.owned) ? words('Fitted (L)') : 'None'}</dd>
              </div>
              <div>
                <dt>Resource scanner</dt>
                <dd>{scanRange > 0 ? words(`${statSpecs.scanRange.format(scanRange)} (G)`) : 'None'}</dd>
              </div>
            </dl>
            </Fold>

            <Fold id="installed" title="Fitted" count={live.owned.length}>
              <ul className="workshop-lines">
                {upgradeParts.map((part) => {
                  const levels = upgradeLevels(part)
                  const fitted = levels.filter((def) => live.owned.includes(def.id))
                  return (
                    <li key={part} className={fitted.length > 0 ? 'workshop-line' : 'workshop-line none'} title={fitted.map((def) => def.name).join(', ') || undefined}>
                      <span>{upgradeLines[part]}</span>
                      <LevelPips done={fitted.length} of={levels.length} />
                    </li>
                  )
                })}
              </ul>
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
            {needed ? <p className="workshop-note workshop-needed">{words(toolFirstLine(needed))}</p> : null}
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
            ) : laid.rest.length === 0 ? (
              <p className="workshop-note workshop-empty">Everything on offer is fitted. Missions open more.</p>
            ) : null}
            {laid.rest.length > 0 ? (
              <>
                <h3 className="label workshop-subhead">Still to collect for</h3>
                <p className="workshop-note">
                  Samples build Ginny. Each one adds a unit to Percy's store and pays Insight: {firstPay} for a new material, {nextPay} after that.
                </p>
                <ul className="upgrade-cards">{laid.rest.map(card)}</ul>
              </>
            ) : null}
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

function UpgradeCard({
  def,
  owned,
  check,
  refusal,
  store,
  short,
  percy,
  queue,
  onBuy,
}: {
  def: UpgradeDef
  owned: readonly string[]
  /** What the game rules say to buying it now, and the line saying why not. */
  check: BuyCheck
  refusal: string | null
  store: Readonly<Record<string, number>>
  short: boolean
  /** Where Percy is, to say how far the nearest patch is. */
  percy: { x: number; z: number }
  /** The arm is busy: this one is waiting its turn, another is, or there is room for it to. Null when the arm is free. */
  queue: 'queued' | 'full' | 'open' | null
  onBuy: () => void
}) {
  const changes = statChanges(owned, def.id)
  const levels = upgradeLevels(def.part)
  const missing = missingMaterials({ store }, def)
  const [open, setOpen] = useState(false)
  const words = useControlText()
  return (
    <li className="upgrade-card">
      <UpgradeArt id={def.id} part={def.part} />
      <div className="upgrade-main">
        <div className="upgrade-line">
          {upgradeLines[def.part]}
          <LevelPips done={levels.filter((level) => owned.includes(level.id)).length} of={levels.length} />
        </div>
        <div className="upgrade-head">
          <span className="upgrade-name">{def.name}</span>
          {changes.length > 0 ? (
            <button type="button" className="upgrade-details" aria-expanded={open} onMouseDown={keepFlightKeys} onClick={() => setOpen(!open)}>
              {open ? 'Hide numbers' : 'Numbers'}
            </button>
          ) : null}
        </div>
        <p className="upgrade-description">{words(def.description)}</p>
        {Object.entries(missing).map(([id, count]) => (
          <p key={id} className="upgrade-description upgrade-missing">
            Bring {count} {materialName(id).toLowerCase()}. {patchLine(id, percy)}
          </p>
        ))}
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
        <span className={short ? 'upgrade-cost short' : 'upgrade-cost'}>{isFree(def) ? 'Free' : `${def.cost} Insight`}</span>
        {Object.entries(def.materials ?? {}).map(([id, count]) => {
          const have = store[id] ?? 0
          return (
            <span key={id} className={have >= count ? 'upgrade-material' : 'upgrade-material short'}>
              {materialName(id)} {Math.min(have, count)} / {count}
            </span>
          )
        })}
        {check === 'ok' || queue === 'queued' ? (
          <button
            type="button"
            className="workshop-buy"
            disabled={queue === 'full'}
            onMouseDown={keepFlightKeys}
            onClick={onBuy}
          >
            {queue === 'queued' ? 'Cancel' : queue ? 'Install next' : 'Install'}
          </button>
        ) : null}
      </div>
    </li>
  )
}

/** How many levels of a line are fitted: a dot each. */
function LevelPips({ done, of }: { done: number; of: number }) {
  return (
    <span className="level-pips" role="img" aria-label={`${done} of ${of} fitted`}>
      {Array.from({ length: of }, (_, index) => (
        <i key={index} className={index < done ? 'on' : undefined} />
      ))}
    </span>
  )
}

/** "The nearest is 140 m north-east of Percy." While a mission sends the player to find some, only what to look for. */
function patchLine(material: string, percy: { x: number; z: number }): string {
  const { live } = useCampaign.getState()
  if (!materialFound(live, material) || wantedMaterials(live.missions).includes(material)) return materialById(material)?.hint ?? ''
  const patch = nearestPatch(live, material, percy.x, percy.z)
  if (!patch) return 'Every patch of it is used up.'
  const tool = patch.deposit.tool === 'drill' ? ' It takes the drill.' : ''
  return `The nearest is ${formatPatchMetres(patch.metres)} ${compassPoint(bearingTo(percy.x, percy.z, patch.deposit.x, patch.deposit.z))} of Percy.${tool}`
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function instrumentName(kind: string): string {
  return kind === 'radar' ? 'Ground radar' : capitalise(kind)
}
