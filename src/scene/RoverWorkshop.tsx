import { dustTuning } from '../config/campaign.ts'
import { panelFactor } from '../game/dust.ts'
import { materialFound, tubesFilled } from '../game/lab.ts'
import type { Campaign } from '../game/campaign.ts'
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
  toolsFor,
  shownStats,
  statChanges,
  statSpecs,
  upgradeById,
  upgradeLevels,
  upgradeLines,
  upgradeParts,
  type UpgradeDef,
} from '../game/upgrades.ts'
import { shelves, topShelf } from '../game/workshopShelves.ts'
import { useCampaign } from '../state/campaign.ts'
import { useSandbox, workshopUpgrades } from '../state/sandbox.ts'
import { useEscapeLayer } from './escape.ts'
import { useFlightHud } from './hud.ts'
import { Key } from './Key.tsx'
import { useControlText } from './pad.ts'
import { usePick } from './pick.ts'
import { PickRow } from './PickRow.tsx'
import { captureMouse } from './pointer.ts'
import { useEffect, useRef, useState } from 'react'
import { installing, queueUpgrade, startCleaning, useRoverArm } from './roverRig.ts'
import { keepFlightKeys } from './ui.ts'
import { UpgradeArt } from './UpgradeArt.tsx'
import { ResourcesPanel, WindowHints } from './Resources.tsx'
import { useWindowControls } from './windowControls.ts'
import { setWorkshopOpen, setWorkshopTab, useWorkshop, workshopTabs, type WorkshopTab } from './workshop.ts'

/**
 * The rover's arm, offered only while Ginny is parked on Percy's pad:
 * spend Insight on upgrades and blow dust off the solar panel. E opens it as a
 * window in the middle of the screen; its ×, Esc, or taking off closes it. Buying or
 * cleaning leaves it open: it shows the arm's progress, and one more part can wait its
 * turn. The list has what Ginny can have now on top, then the rest; beside it, what the
 * picked upgrade changes, needs and where to find that.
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

const tabNames: Readonly<Record<WorkshopTab, string>> = { upgrades: 'Upgrades', ginny: 'Ginny', resources: 'Resources' }

function WorkshopWindow() {
  const insight = useCampaign((state) => state.live.insight)
  const tab = useWorkshop((state) => state.tab)
  const close = () => setWorkshopOpen(false)
  // The × button goes straight back to flying; Escape steps back to the cursor first.
  const closeAndFly = () => {
    close()
    captureMouse()
  }
  useEscapeLayer(true, close)
  const at = workshopTabs.indexOf(tab)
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
          <nav className="workshop-tabs" aria-label="Workshop">
            <Key k="Window Q" />
            {workshopTabs.map((name, index) => (
              <button
                key={name}
                type="button"
                className="workshop-tab"
                aria-pressed={tab === name}
                data-pad-page={index === at - 1 ? 'previous' : index === at + 1 ? 'next' : undefined}
                onClick={() => setWorkshopTab(name)}
              >
                {tabNames[name]}
              </button>
            ))}
            <Key k="Window E" />
          </nav>
          <span className="workshop-insight">{insight} Insight</span>
          <button type="button" className="icon-button" aria-label="Close" onClick={closeAndFly}>
            ×
          </button>
        </header>
        {tab === 'upgrades' ? <UpgradesPanel /> : tab === 'ginny' ? <GinnyPanel /> : <ResourcesPanel />}
        <footer className="workshop-foot">
          <ArmStatus />
          <WindowHints list={tab !== 'ginny'} />
        </footer>
      </section>
    </div>
  )
}

/** What is on offer, and all about the picked one. */
function UpgradesPanel() {
  const live = useCampaign((state) => state.live)
  const busy = useCampaign((state) => state.sleep != null)
  const fittingId = useCampaign((state) => (state.sleep?.goal === 'install' ? state.sleep.upgradeId : undefined))
  const job = useRoverArm((state) => state.job?.kind ?? null)
  const queued = useRoverArm((state) => state.queued)
  const panel = useRef<HTMLDivElement>(null)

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

  const all = [...laid.top, ...laid.rest]
  const { picked, choose, step } = usePick(all.map((def) => def.id))
  const def = all.find((each) => each.id === picked)
  const isQueued = def != null && queued === def.id
  const armBusy = busy || job != null
  const canAct = def != null && (isQueued || (queued == null && buyCheck(next, def.id, defs) === 'ok'))
  const press = () => {
    if (!canAct) return
    if (isQueued) queueUpgrade(null)
    // What the arm is doing (fitting a part, cleaning, collecting a sample) finishes first
    // and this one goes on straight after.
    else if (installing() || job) queueUpgrade(def.id)
    else useCampaign.getState().buy(def.id)
  }
  useWindowControls(panel, (action) => {
    if (action === 'up' || action === 'down') step(action === 'down' ? 1 : -1)
    else if (action === 'cross') press()
    else return false
    return true
  })

  const row = (each: UpgradeDef) => {
    const short = Object.keys(missingMaterials(next, each)).length > 0
    return (
      <PickRow key={each.id} picked={each.id === picked} onPick={() => choose(each.id)}>
        <UpgradeArt id={each.id} part={each.part} />
        <span className="pick-main">
          <span className="pick-name">{each.name}</span>
          {queued === each.id ? (
            <small className="accent">Goes on next</small>
          ) : needed?.tool.id === each.id ? (
            <small className="warn">Needed for the next mission</small>
          ) : (
            <small>
              {upgradeLines[each.part]}
              {short ? ' · needs materials' : ''}
            </small>
          )}
        </span>
        <span className={live.insight < each.cost ? 'pick-side' : 'pick-side accent'}>{isFree(each) ? 'Free' : each.cost}</span>
      </PickRow>
    )
  }
  return (
    <div className="workshop-body" ref={panel}>
      <div className="workshop-list">
        {laid.top.length > 0 ? (
          <>
            <h3 className="label">Ready to fit</h3>
            <ul className="picks">{laid.top.map(row)}</ul>
          </>
        ) : null}
        {laid.rest.length > 0 ? (
          <>
            <h3 className="label">Still to collect for</h3>
            <ul className="picks">{laid.rest.map(row)}</ul>
          </>
        ) : null}
        {all.length === 0 ? <p className="workshop-note">Everything on offer is fitted. Missions open more.</p> : null}
      </div>
      {def ? (
        <article className="workshop-detail">
          <div className="workshop-detail-scroll" data-pad-scroll key={def.id}>
            <UpgradeDetail def={def} campaign={next} defs={defs} />
          </div>
          <button type="button" className={isQueued ? 'workshop-action quiet' : 'workshop-action'} disabled={!canAct} onClick={press}>
            {isQueued ? 'Cancel' : armBusy ? 'Install next' : 'Install'} <Key k="Enter" />
          </button>
        </article>
      ) : null}
    </div>
  )
}

/** What an upgrade does, changes and costs, and what is in the way of it. */
function UpgradeDetail({ def, campaign, defs }: { def: UpgradeDef; campaign: Campaign; defs: readonly UpgradeDef[] }) {
  const words = useControlText()
  const check = buyCheck(campaign, def.id, defs)
  const missing = missingMaterials(campaign, def)
  const percy = roverPose(campaign.rover)
  const levels = upgradeLevels(def.part)
  const changes = statChanges(campaign.owned, def.id)
  return (
    <>
      <header className="workshop-detail-head">
        <UpgradeArt id={def.id} part={def.part} />
        <div>
          <p className="label">
            {upgradeLines[def.part]} <LevelPips done={levels.filter((level) => campaign.owned.includes(level.id)).length} of={levels.length} />
          </p>
          <h3>{def.name}</h3>
        </div>
      </header>
      <p className="workshop-text">{words(def.description)}</p>
      {changes.length > 0 ? (
        <dl className="workshop-stats">
          {changes.map((change) => (
            <div key={change.key} className={change.improves ? 'gain' : 'cost'}>
              <dt>{change.label}</dt>
              <dd>
                {change.from} <span aria-label="to">→</span> <strong>{change.to}</strong>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <h4 className="label">Cost</h4>
      <ul className="workshop-cost">
        <li className={campaign.insight < def.cost ? 'short' : 'met'}>{isFree(def) ? 'Free' : `${def.cost} Insight`}</li>
        {Object.entries(def.materials ?? {}).map(([id, count]) => (
          <li key={id} className={missing[id] ? 'short' : 'met'}>
            {materialName(id)} {Math.min(campaign.store[id] ?? 0, count)} / {count}
            {missing[id] ? <small>{patchLine(id, percy)}</small> : null}
          </li>
        ))}
      </ul>
      {check === 'reserved' || check === 'tool-first' ? (
        <p className="workshop-note warn">{words(buyRefusal(campaign, def.id, defs) ?? '')}</p>
      ) : check === 'insight' || check === 'material' ? (
        <p className="workshop-note">
          Each sample adds a unit to Percy's store and pays Insight: {firstPay} for a new material, {nextPay} after that.
        </p>
      ) : null}
    </>
  )
}

/** Ginny as fitted now: the numbers, the equipment and how far along each line is. Only to read. */
function GinnyPanel() {
  const live = useCampaign((state) => state.live)
  const words = useControlText()
  const stats = craftStats(live.owned)
  const instruments = instrumentsFor(live.owned)
  const tools = toolsFor(live.owned)
  const scanRange = scanRangeFor(live.owned)
  const equipment = [
    ['Sample tools', tools.length > 0 ? tools.map(capitalise).join(', ') : 'None'],
    ['Instruments', instruments.length > 0 ? instruments.map(instrumentName).join(', ') : 'Camera only'],
    ['Landing light', hasLandingLight(live.owned) ? words('Fitted (L)') : 'None'],
    ['Resource scanner', scanRange > 0 ? words(`${statSpecs.scanRange.format(scanRange)} (G)`) : 'None'],
    ['Sample tubes filled', tubesFilled(live)],
  ]
  return (
    <div className="workshop-ginny" data-pad-scroll>
      <section>
        <h3 className="label">Ginny's numbers</h3>
        <dl className="workshop-stats">
          {shownStats.map((key) => (
            <div key={key}>
              <dt>{statSpecs[key].label}</dt>
              <dd>{statSpecs[key].format(stats[key])}</dd>
            </div>
          ))}
        </dl>
        <h3 className="label">Equipment</h3>
        <dl className="workshop-stats">
          {equipment.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3 className="label">Fitted</h3>
        <dl className="workshop-stats">
          {upgradeParts.map((part) => {
            const levels = upgradeLevels(part)
            const fitted = levels.filter((def) => live.owned.includes(def.id))
            return (
              <div key={part} className={fitted.length > 0 ? undefined : 'none'}>
                <dt>{upgradeLines[part]}</dt>
                <dd>
                  {fitted.at(-1)?.name}
                  <LevelPips done={fitted.length} of={levels.length} />
                </dd>
              </div>
            )
          })}
        </dl>
      </section>
    </div>
  )
}

/** What the arm is doing and how far along it is; with nothing to do, the solar panel and the offer to clean it. */
function ArmStatus() {
  const dust = useCampaign((state) => state.live.panelDust)
  const run = useCampaign((state) => state.sleep)
  const job = useRoverArm((state) => state.job?.kind ?? null)
  const queued = useRoverArm((state) => state.queued)
  // The gas puff would be lost in the downwash, and a moving rotor is no place for an arm.
  const spinning = useFlightHud((state) => state.rotor > 0)
  const words = useControlText()
  const place = useRef<HTMLDivElement>(null)
  const dusty = dust >= 0.005
  const canClean = dusty && !spinning && run == null && job == null && queued == null
  const clean = () => {
    if (canClean) startCleaning()
  }
  useWindowControls(place, (action) => {
    if (action !== 'triangle') return false
    clean()
    return true
  })

  const fitting = run?.goal === 'install' && run.upgradeId ? (upgradeById(run.upgradeId)?.name ?? 'the upgrade') : null
  const arm = fitting ? installing() : null
  const line = fitting
    ? run?.software
      ? `Sending ${fitting} over the radio`
      : arm && !arm.waiting
        ? `Fitting ${fitting}`
        : `${fitting}: Percy's arm is reaching over`
    : job === 'clean'
      ? 'Percy is cleaning the panel'
      : job === 'handover'
        ? 'Percy is collecting the sample'
        : null
  const waiting = queued ? ` · ${upgradeById(queued)?.name ?? 'Upgrade'} goes on next` : ''
  return (
    <div className="workshop-arm" ref={place}>
      {line ? (
        <div className="workshop-progress" role="status">
          {line}
          {waiting}
          {fitting ? (
            <span className="install-bar" aria-hidden="true">
              <span style={{ width: `${Math.round((arm?.progress ?? 0) * 100)}%` }} />
            </span>
          ) : null}
        </div>
      ) : (
        <>
          <span className={dust >= dustTuning.warnAbove ? 'warn' : undefined}>
            Solar panel: {dusty ? `${Math.round(dust * 100)}% dust, charging at ${Math.round(panelFactor(dust) * 100)}%` : 'clean'}
          </span>
          {dusty ? (
            <button
              type="button"
              className="workshop-secondary"
              disabled={!canClean}
              title={spinning ? words('Hold Left Shift to stop the rotors') : undefined}
              onClick={clean}
            >
              {spinning ? 'Stop the rotors to clean' : 'Clean panel'} <Key k="C" />
            </button>
          ) : null}
        </>
      )}
    </div>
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
