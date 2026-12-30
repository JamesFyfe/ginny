import type { RadioConfig } from '../config/radio.ts'
import { missionTuning } from '../config/campaign.ts'
import { siteById } from '../config/sites.ts'
import { toneTuning } from '../config/tone.ts'
import {
  collecting,
  equipContext,
  formatDuration,
  isNewMission,
  type Campaign,
  type Outbound,
} from '../game/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { depositUnder } from '../game/deposits.ts'
import { meteoriteFalling, waitForDark } from '../game/meteorite.ts'
import { analysisLines, analysisProgress, canCollect, formatLabTime, sampleStage } from '../game/lab.ts'
import {
  focusedMission,
  instrumentName,
  dustDevilFrame,
  earthFrame,
  craterPartInView,
  nearestCraterPart,
  judgeFrame,
  judgeShot,
  judgeSide,
  sideName,
  endIsForeseen,
  expiresAt,
  makesFile,
  shotRadius,
  missionById,
  missions,
  onTop,
  openMissions,
  openShots,
  shotTarget,
  shutterAltitude,
  type MissionDef,
  type MissionState,
  type ShotDef,
} from '../game/mission.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { clockAt, formatLocalTime } from '../game/time.ts'
import { creditedPhoto, type PhotoRecord } from '../game/savedPhoto.ts'
import { useGallery } from '../state/gallery.ts'
import { formatCompassDist } from '../game/finding.ts'
import { bearingTo, compassPoint } from '../game/compass.ts'
import { devilBriefing, dustDevilAt, dustDevilSubject } from '../game/dustDevil.ts'
import { useSandbox, workshopUpgrades } from '../state/sandbox.ts'
import { linkBytesPerSecond, signalBars, signalMaxBars, transferRemainingSeconds } from '../game/transfer.ts'
import { maxZoomFor, powerFor, radioFor, scanRangeFor } from '../game/upgrades.ts'
import { batteryFraction } from '../game/power.ts'
import { clampZoom, zoomReachScale } from '../game/zoom.ts'
import { useCampaign } from '../state/campaign.ts'
import { hudShutterContext, useFlightHud, type HudState } from './hud.ts'
import { roverDriving } from './roverRig.ts'
import { KeyText } from './Key.tsx'
import { usePadPress } from './pad.ts'
import { keepFlightKeys, urgentClass } from './ui.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { presentation } from '../config/tuning.ts'
import { celebrateCompletion, clearInsightFlight, holdInsight, landInsight, useInsightFlight } from './insightFlight.ts'
import { liveGoal } from '../game/goal.ts'
import { workReadout } from './workReadout.ts'

type Step = {
  key: string
  label: string
  done: boolean
  /** Live reading beside the label while the step is open. The only place on the card that names a key. */
  value?: { text: string; good: boolean }
  /** Shows the uplink bars under this step. */
  uplink?: boolean
  /** Analysis progress 0–1, shown as a bar under this step. */
  analysis?: { fraction: number; text: string }
  /** The picture taken earlier that met this shot (src/game/savedPhoto.ts). */
  saved?: PhotoRecord
}

/** One chain card. Only an urgent event adds a mission switcher. */
export function MissionBoard() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)

  const history = live.missions
    .filter((state) => state.status === 'complete' || state.status === 'expired')
    .map((state) => ({ state, def: missionById(missions, state.id) }))
    .filter((item): item is { state: MissionState; def: MissionDef } => item.def != null)
  // Urgent missions sit beside the current chain mission (rescues first).
  const open = [...openMissions(live.missions, missions)].sort((a, b) => listRank(a.def) - listRank(b.def))
  const focused = focusedMission(live.missions, missions, live.focus)
  const lab = analysisLines(live)
  useCompletionWatch(live)
  const held = useInsightFlight((state) => state.held)
  const heldDefs = (held?.ids ?? [])
    .map((id) => missionById(missions, id))
    .filter((def): def is MissionDef => def != null)
  // Keep an urgent event visible during the completion hold.
  const completing = heldDefs.length > 0 && !heldDefs.some((def) => def.urgent) && !open.some(({ def }) => def.urgent)
  useMissionStep(
    open.map((item) => item.def.id),
    focused?.def.id ?? null,
  )
  return (
    <section className="mission panel" aria-label="Missions">
      {lab.length > 0 ? (
        <div className="mission-lab">
          {lab.map((line, index) => (
            <p key={index} className="hud-meta">
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {held && heldDefs.length > 0 ? <CompletedCard defs={heldDefs} amount={held.amount} /> : null}
      {completing ? null : open.length === 0 ? (
        held && heldDefs.length > 0 ? null : <EmptyBoard live={live} />
      ) : (
        <div className="mission-card">
          {open.length > 1 ? (
            <ul className="mission-pick quiet" aria-label="Switch mission">
              {open.map(({ def, state }) => (
                <li
                  key={def.id}
                  className={[focused?.def.id === def.id ? 'chosen' : '', urgentClass(def, 'urgent')]
                    .filter(Boolean)
                    .join(' ') || undefined}
                >
                  <button type="button" onMouseDown={keepFlightKeys} onClick={() => useCampaign.getState().focus(def.id)}>
                    <span className="mission-pick-title">
                      {def.title}
                      {def.urgent ? <small className={urgentClass(def, 'mission-urgent')}>{def.tag ?? 'Urgent'}</small> : null}
                      {isNewMission(live, def.id) ? <small className="mission-new">New</small> : null}
                    </span>
                    <span className="mission-pick-insight">{pickStatus(def, state, live, hud)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {focused ? <MissionCard key={focused.def.id} def={focused.def} state={focused.state} hud={hud} live={live} listed={open.length > 1} /> : null}
        </div>
      )}
      <MissionHistory items={history} />
      <InsightFlyers />
    </section>
  )
}

/** Arrow keys and the d-pad step the focused mission: down the list, or up. In the onboard view the d-pad zooms. */
function useMissionStep(ids: string[], focusedId: string | null) {
  const step = (delta: number) => {
    if (ids.length < 2) return
    const at = Math.max(0, ids.indexOf(focusedId ?? ''))
    const next = ids[Math.min(ids.length - 1, Math.max(0, at + delta))]
    if (next && next !== focusedId) useCampaign.getState().focus(next)
  }
  const stepKey = useEffectEvent(step)
  usePadPress((button) => {
    if (useFlightHud.getState().cameraMode === 'drone') return
    if (button === 'down') step(1)
    if (button === 'up') step(-1)
  })
  const several = ids.length > 1
  useEffect(() => {
    if (!several) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }
      if (event.code === 'ArrowDown') {
        event.preventDefault()
        stepKey(1)
      } else if (event.code === 'ArrowUp') {
        event.preventDefault()
        stepKey(-1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [several])
}

/** Board order: urgent rescues, urgent events, then the current chain mission. */
function listRank(def: MissionDef): number {
  if (def.urgent === 'rescue') return 0
  if (def.urgent) return 1
  return 2
}

/** Spots missions completing (not ones a loaded save already had) and starts the hold and the Insight flight. */
function useCompletionWatch(live: Campaign) {
  const seen = useRef<{ done: Set<string>; insight: number; jumps: number } | null>(null)
  useEffect(() => {
    const done = new Set(live.missions.filter((state) => state.status === 'complete').map((state) => state.id))
    const before = seen.current
    const { jumps } = useCampaign.getState()
    seen.current = { done, insight: live.insight, jumps }
    if (!before) return
    if (before.jumps !== jumps || [...before.done].some((id) => !done.has(id))) {
      // A restore or a new game went back in time, or the sandbox jumped.
      clearInsightFlight()
      return
    }
    const all = [...done].filter((id) => !before.done.has(id))
    if (all.length === 0) return
    // A debrief opens for these: the counter holds their Insight until it closes (Debrief.tsx).
    const debriefed = all.filter((id) => live.debriefs.some((item) => item.missionId === id))
    holdInsight(debriefed.reduce((sum, id) => sum + (missionById(missions, id)?.insight ?? 0), 0))
    const fresh = all.filter((id) => !debriefed.includes(id))
    if (fresh.length === 0) return
    const listed = fresh.reduce((sum, id) => sum + (missionById(missions, id)?.insight ?? 0), 0)
    celebrateCompletion(fresh, listed)
  }, [live])
}

/** The card a finished mission holds on the board for a few seconds. */
function CompletedCard({ defs, amount }: { defs: MissionDef[]; amount: number }) {
  return (
    <div className="mission-card mission-complete">
      <header className="mission-head">
        <span className="label">Mission complete</span>
        <h2>{defs.map((def) => def.title).join(' · ')}</h2>
      </header>
      {amount > 0 ? (
        <div className="reward">
          <span className="reward-insight" data-insight-source>
            +{amount} Insight
          </span>
        </div>
      ) : null}
    </div>
  )
}

function InsightFlyers() {
  const flights = useInsightFlight((state) => state.flights)
  return createPortal(
    <>
      {flights.map((flight) => (
        <InsightChip key={flight.key} flightKey={flight.key} amount={flight.amount} from={flight.from} />
      ))}
    </>,
    document.body,
  )
}

/** "+20" lifting off the debrief window (or the finished card) and flying to the Insight counter. */
function InsightChip({ flightKey, amount, from: start }: { flightKey: number; amount: number; from?: { x: number; y: number } }) {
  const chip = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const element = chip.current
    const from = start
      ? { left: start.x, top: start.y, width: 0, height: 0 }
      : document.querySelector('[data-insight-source]')?.getBoundingClientRect()
    const to = document.querySelector('.hud-insight')?.getBoundingClientRect()
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!element || !from || !to || still) {
      landInsight(flightKey, amount)
      return
    }
    const box = element.getBoundingClientRect()
    const startX = from.left + from.width / 2 - box.width / 2
    const startY = from.top + from.height / 2 - box.height / 2
    const dx = to.left + to.width / 2 - box.width / 2 - startX
    const dy = to.top + to.height / 2 - box.height / 2 - startY
    element.style.left = `${startX}px`
    element.style.top = `${startY}px`
    const animation = element.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 0 },
        { transform: 'translate(0, -14px) scale(1.25)', opacity: 1, offset: 0.15 },
        { transform: `translate(${dx * 0.55}px, ${dy * 0.45 - 40}px) scale(1.1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.7)`, opacity: 0.85 },
      ],
      { duration: presentation.insightFlyMs, easing: 'ease-in-out', fill: 'forwards' },
    )
    let landed = false
    const land = () => {
      if (landed) return
      landed = true
      landInsight(flightKey, amount)
    }
    animation.onfinish = land
    return () => {
      animation.cancel()
      land()
    }
  }, [flightKey, amount, start])
  return (
    <span ref={chip} className="insight-chip" aria-hidden="true">
      +{amount}
    </span>
  )
}

/** The science team's reason for the job, as a lead-in above the briefing. */
function MissionWhy({ why }: { why?: string }) {
  return why ? <p className="mission-why">{why}</p> : null
}

/**
 * Finished and expired missions, folded away; each opens to its why and, once
 * finished, what came of it, as in its debrief. An expired one does not say what was missed.
 */
function MissionHistory({ items }: { items: { state: MissionState; def: MissionDef }[] }) {
  if (items.length === 0) return null
  const done = items.filter((item) => item.state.status === 'complete').length
  return (
    <details className="mission-messages mission-history quiet">
      <summary className="label" onMouseDown={keepFlightKeys}>
        Mission log · {done} done{items.length > done ? `, ${items.length - done} expired` : ''}
      </summary>
      <ul className="mission-history-list">
        {items.map(({ def, state }) => (
          <li key={def.id}>
            <details>
              <summary onMouseDown={keepFlightKeys}>
                <span className={state.status === 'complete' ? 'check done' : 'check'} aria-hidden="true" />
                <span className="mission-finished-title">{def.title}</span>
                <span className="mission-finished-insight">
                  {state.status === 'complete' ? `+${def.insight}` : 'Expired'}
                </span>
              </summary>
              <MissionWhy why={def.why} />
              {state.status === 'complete' ? <p>{[def.sample?.result, def.learned].filter(Boolean).join(' ')}</p> : null}
            </details>
          </li>
        ))}
      </ul>
    </details>
  )
}

/**
 * Right-hand note on a mission in the switch list: the reward until started,
 * then progress. "Sending" only while the link is really running.
 */
function pickStatus(def: MissionDef, state: MissionState, live: Campaign, hud: HudState): string {
  const stage = sampleStage(live, def)
  if (stage === 'carried') return 'Sample box'
  if (stage === 'analysing') return 'Analysing'
  const files = live.outbound.filter((item) => item.missionId === def.id)
  if (files.length > 0) {
    const linked =
      hud.grounded &&
      !hud.crashed &&
      hud.rotor <= 0 &&
      files.some((item) => transferRemainingSeconds(item.transfer, hud.roverDistance, radioFor(live)) != null)
    return linked ? 'Sending' : 'To send'
  }
  if (state.status === 'active' && def.shots.length > 1) return `${state.taken.length}/${def.shots.length}`
  if (state.status === 'active' || state.status === 'captured') return 'In progress'
  // A rescue pays nothing: Percy moving again is the reward.
  return def.insight > 0 ? `+${def.insight}` : 'Percy waits'
}

function MissionCard({
  def,
  state,
  hud,
  live,
  listed,
}: {
  def: MissionDef
  state: MissionState
  hud: HudState
  live: Campaign
  /** The switch list above already shows the title and the urgent label. */
  listed: boolean
}) {
  const sending = live.outbound.filter((item) => item.missionId === def.id)
  const steps = checklist(def, state, hud, live, sending.length > 0)
  const next = steps.findIndex((step) => !step.done)
  const sandbox = useSandbox((value) => value.on)
  const ends = endIsForeseen(def) ? expiresAt(def, state, timeTuning.solSeconds) : null
  const expiry = ends != null ? Math.max(0, ends - live.absSeconds) : null

  return (
    <div className={urgentClass(def, 'mission-urgent-card') || undefined}>
      {listed ? null : (
        <header className="mission-head">
          {def.urgent && <span className="label">{def.tag ?? 'Urgent'}</span>}
          <h2>{def.title}</h2>
        </header>
      )}
      <MissionWhy why={def.why} />
      {def.briefing && (
        <p className="mission-brief">{devilBriefing(def.briefing, dustDevilAt(live.missions, live.absSeconds), roverPose(live.rover))}</p>
      )}
      {def.urgent === 'rescue' ? <p className="mission-expiry">Percy will wait. No time limit.</p> : null}
      {def.urgent === 'lasting' ? <p className="mission-expiry">No time limit.</p> : null}
      {expiry != null ? (
        <p className="mission-expiry">{def.tag && ends != null ? `Until ${formatLocalTime(clockAt(ends, timeTuning))}` : `Gone in ${formatDuration(expiry)}`}</p>
      ) : null}
      <ol className="checklist">
        {steps.map((step, index) => (
          <li key={step.key} className={step.done ? 'done' : index === next ? 'current' : undefined}>
            <span className="check" aria-hidden="true" />
            <span className="step-body">
              <span className="step-line">
                <span>{step.label}</span>
                {step.value ? (
                  <span className={step.value.good ? 'step-value good' : 'step-value'}>
                    <KeyText text={step.value.text} />
                  </span>
                ) : null}
              </span>
              {step.saved ? <SavedPhotoNote photo={step.saved} /> : null}
              {step.uplink && index === next && sending.length > 0 ? (
                <>
                  <Signal distance={hud.roverDistance} radio={radioFor(live)} />
                  {sending.map((item) => (
                    <Uplink
                      key={item.fileId}
                      item={item}
                      queued={live.outbound[0] !== item}
                      distance={hud.roverDistance}
                      flying={hud.airborne && !hud.crashed}
                      spinning={!hud.crashed && hud.rotor > 0}
                      live={live}
                      label={sending.length > 1 || def.shots.length > 1 ? fileLabel(def, item) : undefined}
                    />
                  ))}
                </>
              ) : null}
              {step.analysis && index === next && !step.done ? (
                <span className="uplink">
                  <span className="uplink-bar" aria-hidden="true">
                    <span style={{ width: `${step.analysis.fraction * 100}%` }} />
                  </span>
                  <span className="uplink-text">
                    <span>{Math.floor(step.analysis.fraction * 100)}%</span>
                    <span>{step.analysis.text}</span>
                  </span>
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      <div className="reward">
        <span>{def.insight > 0 ? `+${def.insight} Insight` : 'Reward · Percy can drive again'}</span>
        {sandbox ? (
          <button
            type="button"
            className="mission-cheat"
            title="Sandbox: skip this mission and take its Insight"
            onMouseDown={keepFlightKeys}
            onClick={() => useCampaign.getState().completeMission(def.id, hud.onPad)}
          >
            Skip
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** Radio link strength to the rover, with the rate it gives and the distance left before it drops. */
function Signal({ distance, radio }: { distance: number; radio: RadioConfig }) {
  const bars = signalBars(distance, radio)
  const rate = linkBytesPerSecond(distance, radio)
  const text =
    !Number.isFinite(distance)
      ? 'No signal · canyon shadow'
      : bars === 0
      ? `No signal · ${Math.round(distance)} m, range ${radio.maxRangeMetres} m`
      : `${formatRate(rate)} · ${Math.round(distance)} of ${radio.maxRangeMetres} m`
  return (
    <span className={`signal signal-${bars}`} aria-label={`Signal ${bars} of ${signalMaxBars}`}>
      <span className="signal-bars" aria-hidden="true">
        {Array.from({ length: signalMaxBars }, (_, index) => (
          <i key={index} className={index < bars ? 'on' : undefined} />
        ))}
      </span>
      <span className="signal-label">Signal</span>
      <span className="signal-text">{text}</span>
    </span>
  )
}

function formatRate(bytesPerSecond: number): string {
  const kb = bytesPerSecond / 1000
  return kb >= 10 ? `${Math.round(kb)} kB/s` : `${kb.toFixed(1)} kB/s`
}

/** Progress of one file on its way to Percy. The link sends one at a time. */
function Uplink({
  item,
  queued,
  distance,
  flying,
  spinning,
  live,
  label,
}: {
  item: Outbound
  queued: boolean
  distance: number
  /** The link only runs with Ginny on the ground. */
  flying: boolean
  /** ... and with the rotors stopped. */
  spinning: boolean
  live: Campaign
  label?: string
}) {
  const fraction = Math.min(1, item.transfer.bytesSent / item.transfer.bytesTotal)
  const remaining = transferRemainingSeconds(item.transfer, distance, radioFor(live))
  const noLink = remaining == null
  const paused = flying || spinning
  const status = flying
    ? 'Paused · land to send'
    : spinning
    ? 'Paused · rotors turning'
    : noLink
    ? Number.isFinite(distance) ? 'No link · fly closer to the rover' : 'Fly out of the canyon to send'
    : queued
      ? 'Queued'
      : remaining > 0
        ? `${formatDuration(remaining)} left`
        : 'Finishing'

  return (
    <span className={noLink || paused ? 'uplink lost' : 'uplink'}>
      {label ? <span className="uplink-label">{label}</span> : null}
      <span className="uplink-bar" aria-hidden="true">
        <span style={{ width: `${fraction * 100}%` }} />
      </span>
      <span className="uplink-text">
        <span>{Math.floor(fraction * 100)}%</span>
        <span>{status}</span>
      </span>
    </span>
  )
}

function fileLabel(def: MissionDef, item: Outbound): string {
  const index = Number(item.fileId.split('-').pop())
  return def.shots[index]?.label ?? 'Image'
}

function checklist(
  def: MissionDef,
  state: MissionState,
  hud: HudState,
  live: Campaign,
  sending: boolean,
): Step[] {
  const open = new Set(openShots(def, state))
  const rover = roverPose(live.rover)
  const steps: Step[] = []
  def.shots.forEach((shot, index) => {
    const done = state.taken.includes(index)
    const band = bandText(shot)
    const labelHasBand =
      (shot.minAgl !== undefined && shot.label.includes(`${shot.minAgl} m`)) ||
      (shot.maxAgl !== undefined && shot.label.includes(`${shot.maxAgl} m`))
    steps.push({
      key: `shot-${index}`,
      // The height band is the one rule the label does not already say.
      label: band && !labelHasBand ? `${shot.label}, ${band}` : shot.label,
      done,
      saved: done ? creditedPhoto(live.photos, def.id, index) : undefined,
    })
  })
  if (def.sample) steps.push(...sampleSteps(def, live))
  // Arrive shots and samples make no file, so a mission of only those has nothing to send.
  if (def.shots.some(makesFile)) {
    steps.push({
      key: 'send',
      label: 'Send to Percy',
      done: state.status === 'complete',
      uplink: sending,
    })
  }
  const next = steps.findIndex((step) => !step.done)
  const current = steps[next]
  if (current && !current.done && current.key.startsWith('shot-')) {
    // Any order: every step left has its own reading. The shots are the first steps, in order.
    for (const index of open) {
      steps[index].value = shotReadout(def.shots[index], hud, rover, live) ?? workReadout(def, index, hud, live)
    }
    // Round the crater, what to do goes on the part she is looking at. The others only say how far.
    const parts = [...open].filter((index) => def.shots[index].part)
    if (parts.length > 0 && !hud.crashed) {
      const seen = hud.cameraMode === 'drone' ? craterPartInView(hud.view ?? undefined)?.part : undefined
      const looking = parts.find((index) => def.shots[index].part === seen) ?? parts[0]
      for (const index of parts) {
        if (index !== looking) steps[index].value = partDistance(def.shots[index], hud)?.value
      }
    }
  } else if (current?.key === 'hand-over') {
    const text = !canCollect(live) ? 'Make room · R' : !hud.onPad ? 'Land on pad' : hud.rotor > 0 ? 'Stop rotors' : 'Arm is busy'
    current.value = collecting(live) ? { text: 'Hold still', good: true } : { text, good: false }
  }
  return steps
}

/** Under a step met by a picture taken earlier: says so, with the gallery thumbnail when the gallery still has it. */
function SavedPhotoNote({ photo }: { photo: PhotoRecord }) {
  const photos = useGallery((state) => state.photos)
  useEffect(() => {
    if (!photos) void useGallery.getState().load()
  }, [photos])
  const thumb = photos?.find((item) => item.id === photo.id)?.thumbUrl
  return (
    <span className="saved-photo">
      {thumb ? <img src={thumb} alt="" /> : null}
      <span>Used your photo from sol {clockAt(photo.at, timeTuning).sol}</span>
    </span>
  )
}

/** The hand-over and the analysis: a sample mission's last steps. */
function sampleSteps(def: MissionDef, live: Campaign): Step[] {
  const stage = sampleStage(live, def)
  const analysis = live.analyses.find((item) => item.missionId === def.id)
  return [
    {
      key: 'hand-over',
      label: stage === 'carried' && collecting(live) ? 'Percy is collecting the sample' : "Deliver to Percy",
      done: stage === 'analysing' || stage === 'analysed',
    },
    {
      key: 'analysis',
      label: "Percy's analysis",
      done: stage === 'analysed',
      ...(analysis
        ? {
            analysis: {
              fraction: analysisProgress(analysis, live.absSeconds),
              text: `${formatLabTime(analysis.readyAt - live.absSeconds)} left`,
            },
          }
        : {}),
    },
  ]
}

/** Short readouts for the refusals the new conditions give. */
const conditionText: Partial<Record<string, string>> = {
  'need-night': 'Wait for dark',
  'need-light': 'Light on · L',
  'too-close': 'Back off',
  hidden: 'Hidden',
  'hands-full': 'Hands full',
}

function bandText(shot: ShotDef): string {
  if (shot.minAgl !== undefined && shot.maxAgl !== undefined) return `${shot.minAgl}–${shot.maxAgl} m up`
  if (shot.minAgl !== undefined) return `${shot.minAgl} m up or higher`
  if (shot.maxAgl !== undefined) return `up to ${shot.maxAgl} m`
  if (shot.minAltitude !== undefined) return `altitude ${shot.minAltitude} m or higher`
  return ''
}

/** How far off and which way the nearest stretch of a part of the crater's edge is. */
function partDistance(shot: ShotDef, hud: HudState): { metres: number; value: Step['value'] } | null {
  const at = shot.part ? nearestCraterPart(shot.part, hud.craftX, hud.craftZ) : null
  if (!at) return null
  const heading = compassPoint(bearingTo(hud.craftX, hud.craftZ, at.x, at.z))
  return { metres: at.metres, value: { text: `${formatCompassDist(at.metres)} ${heading}`, good: false } }
}

/** Live reading for the shot being lined up: the first condition not yet met, else ready. */
function shotReadout(
  shot: ShotDef,
  hud: HudState,
  rover: { x: number; z: number },
  live: Campaign,
): Step['value'] {
  // Worked steps read out through workReadout.ts once she is there.
  if (shot.work) return undefined
  const devil = shot.frame === dustDevilFrame ? dustDevilSubject(dustDevilAt(live.missions, live.absSeconds)) : undefined
  if (shot.frame === dustDevilFrame && !devil) return { text: 'Broken up', good: false }
  if (shot.frame === earthFrame) return earthReadout(shot, hud, rover, live)
  const rendezvous = shot.frame === 'rover' && shot.site ? siteById(shot.site) : undefined
  const target = rendezvous ?? shotTarget(shot, rover, devil, { x: hud.craftX, z: hud.craftZ })
  const scale = zoomReachScale(clampZoom(hud.view?.zoom ?? 1, maxZoomFor(live.owned)))
  const radius = rendezvous ? shot.radius : shotRadius(shot, scale)
  const distance = target ? Math.hypot(hud.craftX - target.x, hud.craftZ - target.z) : 0
  const heading = target ? ` ${compassPoint(bearingTo(hud.craftX, hud.craftZ, target.x, target.z))}` : ''
  const away = `${formatCompassDist(distance)}${heading}`
  // Any patch of the mission's material counts, and finding one is the player's job.
  if (shot.patch !== undefined && shot.sample && depositUnder(live, hud.craftX, hud.craftZ)?.material !== shot.patch) {
    return { text: scanRangeFor(live.owned) > 0 ? 'G' : 'Find a patch', good: false }
  }
  if (target && radius !== undefined && distance > radius && (!rendezvous || shot.landed)) {
    return { text: away, good: false }
  }
  if (shot.check === 'reach') {
    const height = shot.reachAgl ?? 0
    return hud.airborne ? { text: `${hud.agl.toFixed(1)} / ${height} m`, good: hud.agl >= height } : { text: 'Hold Space', good: false }
  }
  if (shot.check === 'charge') {
    if (hud.grounded && hud.rotor > 0) return { text: 'Hold Left Shift', good: false }
    const percent = Math.round(batteryFraction(live.batteryWh, powerFor(live)) * 100)
    return { text: `${percent} / ${Math.round((shot.chargeFraction ?? 1) * 100)}%`, good: false }
  }
  if (shot.check === 'install') return { text: hud.onPad ? 'E' : "Land on Percy's pad", good: hud.onPad }
  if (shot.ground && hud.onPad) return { text: 'Land on the ground', good: false }
  if (shot.arrive) {
    if (!onTop(shot, hud.craftX, hud.craftZ)) return { text: 'Fly over the top', good: false }
    if (shot.listen && hud.grounded) {
      if (hud.rotor > 0) return { text: 'Stop rotors', good: false }
      return { text: `Listening ${Math.max(1, Math.ceil(toneTuning.listenSeconds - (live.listened ?? 0)))} s`, good: true }
    }
    const climbing = shot.climb !== undefined && live.peakAgl < shot.climb
    const text = climbing ? (hud.grounded ? `Climb to ${shot.climb} m` : `${hud.agl.toFixed(1)} / ${shot.climb} m`) : hud.airborne ? 'Land · Left Shift' : 'Land'
    return { text, good: !climbing }
  }
  // Equipment, darkness, the light and a full sample box: judged as the shutter will.
  if (shot.sample || shot.instrument || shot.night || shot.light || rendezvous || shot.roverDriving || shot.roverWorking) {
    const ctx = equipContext(live, hudShutterContext(hud, rover, roverActivity(live.rover) != null, roverDriving()))
    const verdict = judgeShot(shot, ctx)
    if (!verdict.ok) {
      if (verdict.reason === 'rover-idle') return { text: rendezvous ? 'Wait for Percy' : 'Percy parked', good: false }
      if (verdict.reason === 'land') return { text: hud.onPad ? 'Hop off pad' : 'Land', good: false }
      if (verdict.reason === 'lift-off') return { text: 'Lift off', good: false }
      if (verdict.reason === 'too-far' && rendezvous) {
        const waiting = Math.hypot(rover.x - rendezvous.x, rover.z - rendezvous.z) > (radius ?? 0)
        return { text: waiting ? 'Wait for Percy' : 'Fly closer', good: false }
      }
      if (verdict.reason === 'need-instrument' && shot.instrument) {
        return { text: `Needs the ${instrumentName(shot.instrument)}`, good: false }
      }
      if (verdict.reason === 'need-tool') {
        return { text: shot.sample === 'drill' ? 'Needs the drill' : 'Needs the scoop', good: false }
      }
      const text = conditionText[verdict.reason]
      if (text) return { text, good: false }
    }
  }
  if (shot.part) {
    if (hud.crashed) return undefined
    const nearest = partDistance(shot, hud)
    if (nearest && nearest.metres > (radius ?? 0)) return nearest.value
    if (hud.cameraMode !== 'drone') return { text: 'C', good: false }
    const seen = craterPartInView(hud.view ?? undefined)
    if (seen?.part !== shot.part) return { text: 'Aim at it', good: false }
    const verdict = judgeShot(shot, equipContext(live, hudShutterContext(hud, rover, false)))
    if (verdict.ok) return { text: 'P', good: true }
    if (verdict.reason === 'too-far') return { text: `${Math.ceil(seen.metres)} / ${Math.round(radius ?? 0)} m`, good: false }
    return { text: 'Lift off', good: false }
  }
  if (shot.sample) {
    const low = hud.airborne && hud.agl <= missionTuning.sampleReachAgl
    const ready = (hud.grounded || low) && !hud.crashed
    const text = ready ? (hud.grounded ? 'F' : 'In reach · F') : hud.airborne ? `${hud.agl.toFixed(1)} m ↓` : away
    return { text, good: ready }
  }
  if (shot.landed) {
    if (!hud.grounded || hud.crashed) return { text: away, good: false }
    return groundShotValue(shot, hud, rover, live)
  }
  const agl = hud.agl
  const low = shot.minAgl !== undefined && agl < shot.minAgl
  const high = shot.maxAgl !== undefined && agl > shot.maxAgl
  const altitude = shutterAltitude({ agl, view: hud.view ?? undefined })
  const inAir = hud.airborne && !hud.crashed
  // Counted from the landing site, not the ground below, so it needs its own number.
  if (inAir && shot.minAltitude !== undefined && altitude < shot.minAltitude) {
    return { text: `Altitude ${altitude.toFixed(0)} / ${shot.minAltitude} m ↑`, good: false }
  }
  // The float rock counts from the ground too.
  const onGround = shot.orLanded === true && hud.grounded && !hud.crashed
  const good = (inAir && !low && !high) || onGround
  const missed = good ? frameMiss(shot, hud, rover, live) : null
  if (onGround) return groundShotValue(shot, hud, rover, live)
  if (missed) return { text: missed, good: false }
  const text = !inAir
    ? target
      ? away
      : 'P'
    : `${agl.toFixed(1)} m${low ? ' ↑' : high ? ' ↓' : ' · P'}`
  return { text, good }
}

/** The picture of Earth: down first, then the camera on it. */
function earthReadout(shot: ShotDef, hud: HudState, rover: { x: number; z: number }, live: Campaign): Step['value'] {
  const verdict = judgeShot(shot, equipContext(live, hudShutterContext(hud, rover, false)))
  if (!verdict.ok && verdict.reason === 'land') return { text: 'Land', good: false }
  if (!verdict.ok && verdict.reason === 'wait') return { text: 'Not up yet', good: false }
  if (hud.cameraMode !== 'drone') return { text: 'C', good: false }
  if (verdict.ok) return { text: 'P', good: true }
  return { text: verdict.reason === 'hidden' ? 'Behind a hill' : 'Look west', good: false }
}

/** On the ground: only what is left to do. Open the camera, then line up, then shoot. */
function groundShotValue(shot: ShotDef, hud: HudState, rover: { x: number; z: number }, live: Campaign): Step['value'] {
  if (shot.frame && hud.cameraMode !== 'drone') return { text: 'C', good: false }
  const missed = frameMiss(shot, hud, rover, live)
  if (missed) return { text: missed, good: false }
  return { text: 'P', good: true }
}

/**
 * Nothing to do for the team right now: Percy is driving, or at work. The time is good for
 * collecting, so the card says so. What comes next is not given away.
 */
function EmptyBoard({ live }: { live: Campaign }) {
  const more = missions.some((def) => !def.urgent && live.missions.some((state) => state.id === def.id && state.status === 'locked'))
  if (!more) return <p className="mission-brief">All missions complete.</p>
  const goal = liveGoal(live, workshopUpgrades())
  const short = goal?.needs.find((need) => need.have + need.coming < need.need)
  const activity = roverActivity(live.rover)
  const tonight = waitForDark(live) != null || meteoriteFalling(live)
  return (
    <div className="mission-card">
      <header className="mission-head">
        <h2>Free flying</h2>
      </header>
      <p className="mission-why">
        {tonight
          ? 'Percy is parked at the foot of the volcano. The next mission opens after dark.'
          : `${activity ? 'Percy is studying a rock.' : 'Percy is on the move.'} The next mission opens when Percy arrives.`}
      </p>
      {goal ? (
        <p className="mission-brief">
          {short
            ? `A good time to collect ${short.name.toLowerCase()} for the ${goal.def.name}. Any other patch on the way pays Insight too.`
            : 'A good time to collect samples. Each one pays Insight, and Percy keeps the material for later upgrades.'}
        </p>
      ) : null}
    </div>
  )
}

/** Why a framed shot is not lined up yet, as a short HUD word, or null when it is (or frames nothing). */
function frameMiss(shot: ShotDef, hud: HudState, rover: { x: number; z: number }, live: Campaign): string | null {
  if (!shot.frame) return null
  // Through equipContext: Percy's heading for a side, the dust devil while it lasts, the zoom.
  const ctx = equipContext(live, {
    x: hud.craftX,
    z: hud.craftZ,
    yaw: 0,
    agl: hud.agl,
    airborne: hud.airborne,
    grounded: hud.grounded,
    crashed: hud.crashed,
    rover: { ...rover, y: hud.roverY },
    view: hud.view ?? undefined,
  })
  if (shot.frame === dustDevilFrame && !ctx.dustDevil) return 'Broken up'
  if (shot.side) {
    const side = judgeSide(shot.side, ctx)
    if (!side.ok) return `Go to ${sideName(shot.side)}`
  }
  const framed = judgeFrame(shot, ctx)
  if (framed.ok) return null
  if (framed.reason === 'not-overhead') return 'Move overhead'
  if (framed.reason === 'too-close') return 'Back off'
  if (framed.reason === 'too-far') return 'Too far'
  if (framed.reason === 'hidden') return 'Hidden'
  return 'Not in frame'
}
