import type { RadioConfig } from '../config/radio.ts'
import { missionTuning } from '../config/campaign.ts'
import { routeStops } from '../config/map.ts'
import {
  equipContext,
  formatDuration,
  isNewMission,
  type Campaign,
  type Outbound,
} from '../game/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { analysisLines, formatLabTime, sampleStage } from '../game/lab.ts'
import {
  focusedMission,
  instrumentName,
  dustDevilFrame,
  judgeFrame,
  judgeShot,
  judgeSide,
  sideName,
  expiresAt,
  shotRadius,
  lockReasons,
  missionById,
  missions,
  openMissions,
  openShots,
  shotTarget,
  type LockReason,
  type MissionDef,
  type MissionState,
  type ShotDef,
} from '../game/mission.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { dustDevilAt, dustDevilSubject } from '../game/dustDevil.ts'
import { useSandbox } from '../state/sandbox.ts'
import { linkBytesPerSecond, signalBars, signalMaxBars, transferRemainingSeconds } from '../game/transfer.ts'
import { maxZoomFor, radioFor, upgradeById } from '../game/upgrades.ts'
import { clampZoom, zoomReachScale } from '../game/zoom.ts'
import { useCampaign } from '../state/campaign.ts'
import { hudShutterContext, useFlightHud, type HudState } from './hud.ts'
import { roverDriving } from './roverRig.ts'
import { keepFlightKeys } from './ui.ts'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { presentation } from '../config/tuning.ts'
import { celebrateCompletion, clearInsightFlight, landInsight, useInsightFlight } from './insightFlight.ts'

type Step = {
  key: string
  label: string
  done: boolean
  /** Live reading beside the label while the step is open. */
  value?: { text: string; good: boolean }
  /** Shows the uplink bars under this step. */
  uplink?: boolean
}

/**
 * Mission card on the right. Finished missions fold to a single ticked line.
 * Every mission on offer is listed and can be switched to at any time, in the
 * air or on the ground; the one picked shows its checklist. There is no begin
 * step: a picture that fits any open mission counts for it.
 */
export function MissionBoard() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)

  const history = live.missions
    .filter((state) => state.status === 'complete' || state.status === 'expired')
    .map((state) => ({ state, def: missionById(missions, state.id) }))
    .filter((item): item is { state: MissionState; def: MissionDef } => item.def != null)
  // Urgent missions are pinned at the top (rescues first), then required ones; otherwise the order the content gives.
  const open = [...openMissions(live.missions, missions)].sort((a, b) => listRank(a.def) - listRank(b.def))
  const focused = focusedMission(live.missions, missions, live.focus)
  const lab = analysisLines(live)
  useCompletionWatch(live)
  const held = useInsightFlight((state) => state.held)
  const heldDefs = (held?.ids ?? [])
    .map((id) => missionById(missions, id))
    .filter((def): def is MissionDef => def != null)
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
      {held && heldDefs.length > 0 ? (
        <CompletedCard defs={heldDefs} amount={held.amount} />
      ) : open.length === 0 ? (
        <EmptyBoard live={live} />
      ) : (
        <div className="mission-card">
          {open.length > 1 ? (
            <ul className="mission-pick quiet" aria-label="Switch mission">
              {open.map(({ def, state }) => (
                <li
                  key={def.id}
                  className={[focused?.def.id === def.id ? 'chosen' : '', def.urgent ? 'urgent' : def.required ? 'required' : '']
                    .filter(Boolean)
                    .join(' ') || undefined}
                >
                  <button type="button" onMouseDown={keepFlightKeys} onClick={() => useCampaign.getState().focus(def.id)}>
                    <span className="mission-pick-title">
                      {def.title}
                      {def.urgent ? <small className="mission-urgent">Urgent</small> : null}
                      {isNewMission(live, def.id) ? <small className="mission-new">New</small> : null}
                    </span>
                    <span className="mission-pick-insight">{pickStatus(def, state, live, hud)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {focused ? <MissionCard key={focused.def.id} def={focused.def} state={focused.state} hud={hud} live={live} /> : null}
        </div>
      )}
      <MissionHistory items={history} />
      <InsightFlyers />
    </section>
  )
}

/** Board order: urgent rescues, urgent events, required, optional. */
function listRank(def: MissionDef): number {
  if (def.urgent === 'rescue') return 0
  if (def.urgent) return 1
  return def.required ? 2 : 3
}

/** "Urgent · Required", "Mission · Optional": the card's label. */
function cardLabel(def: MissionDef): string {
  if (def.urgent) return `Urgent · ${def.urgent === 'rescue' ? 'Percy needs help' : 'Fleeting event'}`
  return `Mission · ${def.required ? 'Required' : 'Optional'}`
}

/** Spots missions completing (not ones a loaded save already had) and starts the hold and the Insight flight. */
function useCompletionWatch(live: Campaign) {
  const seen = useRef<{ done: Set<string>; insight: number } | null>(null)
  useEffect(() => {
    const done = new Set(live.missions.filter((state) => state.status === 'complete').map((state) => state.id))
    const before = seen.current
    seen.current = { done, insight: live.insight }
    if (!before) return
    if ([...before.done].some((id) => !done.has(id))) {
      // A restore or a new game went back in time.
      clearInsightFlight()
      return
    }
    const fresh = [...done].filter((id) => !before.done.has(id))
    if (fresh.length === 0) return
    const paid = live.insight - before.insight
    const listed = fresh.reduce((sum, id) => sum + (missionById(missions, id)?.insight ?? 0), 0)
    celebrateCompletion(fresh, paid > 0 ? paid : listed)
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
        <InsightChip key={flight.key} flightKey={flight.key} amount={flight.amount} />
      ))}
    </>,
    document.body,
  )
}

/** "+20" lifting off the finished card and flying to the Insight counter. */
function InsightChip({ flightKey, amount }: { flightKey: number; amount: number }) {
  const chip = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const element = chip.current
    const from = document.querySelector('[data-insight-source]')?.getBoundingClientRect()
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
  }, [flightKey, amount])
  return (
    <span ref={chip} className="insight-chip" aria-hidden="true">
      +{amount}
    </span>
  )
}

/**
 * Finished and expired missions, folded away; each opens to its briefing and
 * what it paid.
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
              <p>{def.briefing}</p>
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
}: {
  def: MissionDef
  state: MissionState
  hud: HudState
  live: Campaign
}) {
  // Ticked by a flight since the mission opened, so landing for a shot keeps it,
  // but the landing that finished the last mission does not count for this one.
  const flew =
    (hud.airborne && !hud.crashed) ||
    state.taken.length > 0 ||
    (state.availableAt != null && hud.lastAirborneAt > state.availableAt)
  const sending = live.outbound.filter((item) => item.missionId === def.id)
  const steps = checklist(def, state, hud, live, flew, sending.length > 0)
  const next = steps.findIndex((step) => !step.done)
  const sandbox = useSandbox((value) => value.on)
  const ends = expiresAt(def, state, timeTuning.solSeconds)
  const expiry = ends != null ? Math.max(0, ends - live.absSeconds) : null

  return (
    <div className={def.urgent ? 'mission-urgent-card' : undefined}>
      <header className="mission-head">
        <span className="label">{cardLabel(def)}</span>
        <h2>{def.title}</h2>
      </header>
      <p className="mission-brief">{state.taken.length === 0 ? def.briefing : def.objective}</p>
      {def.urgent === 'rescue' ? <p className="mission-expiry">Percy has stopped and waits until this is done. No timer.</p> : null}
      {expiry != null ? (
        <p className="mission-expiry">
          {def.urgent === 'fleeting'
            ? `Gone in ${formatDuration(expiry)}`
            : `Optional · goes off the board in ${formatDuration(expiry)} if not started`}
        </p>
      ) : null}
      <ol className="checklist">
        {steps.map((step, index) => (
          <li key={step.key} className={step.done ? 'done' : index === next ? 'current' : undefined}>
            <span className="check" aria-hidden="true" />
            <span className="step-body">
              <span className="step-line">
                <span>{step.label}</span>
                {step.value && !step.done ? (
                  <span className={step.value.good ? 'step-value good' : 'step-value'}>{step.value.text}</span>
                ) : null}
              </span>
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
            </span>
          </li>
        ))}
      </ol>
      <div className="reward">
        <span>{def.insight > 0 ? `+${def.insight} Insight` : 'No Insight: Percy moving again is the reward'}</span>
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
    bars === 0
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
    ? 'No link · fly closer to the rover'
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
  flew: boolean,
  sending: boolean,
): Step[] {
  const open = new Set(openShots(def, state))
  const rover = roverPose(live.rover)
  // A mission whose pictures all count from Percy's pad (Check on Percy) needs no flight:
  // no take-off step, and its files send where she sits.
  const noFlight = def.shots.every((shot) => shot.fromPad)
  const steps: Step[] = noFlight ? [] : [{ key: 'takeoff', label: 'Take off (hold Space)', done: flew }]
  def.shots.forEach((shot, index) => {
    const done = state.taken.includes(index)
    const band = bandText(shot)
    steps.push({
      key: `shot-${index}`,
      // The height band is the one rule the label does not already say.
      label: band ? `${shot.label}, ${band}` : shot.label,
      done,
      ...(done || !open.has(index) ? {} : { value: shotReadout(shot, hud, rover, live) }),
    })
  })
  if (def.sample) steps.push(...sampleSteps(def, live))
  // Arrive shots and samples make no file, so a mission of only those has nothing to send.
  if (def.shots.every((shot) => shot.arrive || shot.sample)) return steps
  steps.push({
    key: 'send',
    label: noFlight
      ? `Send ${def.shots.length > 1 ? 'them' : 'it'} to Percy`
      : `Land in radio range, rotors stopped, to send ${def.shots.length > 1 ? 'them' : 'it'}`,
    done: state.status === 'complete',
    uplink: sending,
  })
  return steps
}

/** The hand-over and the analysis: a sample mission's last steps. */
function sampleSteps(def: MissionDef, live: Campaign): Step[] {
  const stage = sampleStage(live, def)
  const analysis = live.analyses.find((item) => item.missionId === def.id)
  const name = def.sample?.name ?? 'sample'
  return [
    {
      key: 'hand-over',
      label: `Land on Percy's pad and press F to hand over the ${name.toLowerCase()}`,
      done: stage === 'analysing' || stage === 'analysed',
    },
    {
      key: 'analysis',
      label: "Percy's analysis",
      done: stage === 'analysed',
      value: analysis
        ? { text: formatLabTime(analysis.readyAt - live.absSeconds), good: true }
        : { text: `About ${def.sample?.minutes ?? 15} min`, good: false },
    },
  ]
}

/** Short readouts for the refusals the new conditions give. */
const conditionText: Partial<Record<string, string>> = {
  'need-night': 'Wait for dark',
  'need-light': 'Light on (L)',
  'too-close': 'Back off',
  hidden: 'Hidden',
  'hands-full': 'Hands full',
}

function bandText(shot: ShotDef): string {
  if (shot.minAgl !== undefined && shot.maxAgl !== undefined) return `${shot.minAgl}–${shot.maxAgl} m up`
  if (shot.minAgl !== undefined) return `${shot.minAgl} m up or higher`
  if (shot.maxAgl !== undefined) return `under ${shot.maxAgl} m up`
  return ''
}

/** Live reading for the shot being lined up: the first condition not yet met, else ready. */
function shotReadout(
  shot: ShotDef,
  hud: HudState,
  rover: { x: number; z: number },
  live: Campaign,
): Step['value'] {
  const devil = shot.frame === dustDevilFrame ? dustDevilSubject(dustDevilAt(live.missions, live.absSeconds)) : undefined
  if (shot.frame === dustDevilFrame && !devil) return { text: 'Broken up', good: false }
  const target = shotTarget(shot, rover, devil)
  const scale = zoomReachScale(clampZoom(hud.view?.zoom ?? 1, maxZoomFor(live.owned)))
  const radius = shotRadius(shot, scale)
  const distance = target ? Math.hypot(hud.craftX - target.x, hud.craftZ - target.z) : 0
  if (target && radius !== undefined && distance > radius) {
    return { text: `${Math.round(distance)} m away`, good: false }
  }
  if (shot.arrive) {
    const climbing = shot.climb !== undefined && live.peakAgl < shot.climb
    const text = climbing ? (hud.grounded ? `Climb to ${shot.climb} m` : `${hud.agl.toFixed(1)} / ${shot.climb} m`) : 'Land'
    return { text, good: !climbing }
  }
  // Equipment, darkness, the light and a full sample box: judged as the shutter will.
  if (shot.sample || shot.instrument || shot.night || shot.light) {
    const ctx = equipContext(live, hudShutterContext(hud, rover, roverActivity(live.rover) != null, roverDriving()))
    const verdict = judgeShot(shot, ctx)
    if (!verdict.ok) {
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
  if (shot.sample) {
    const low = hud.airborne && hud.agl <= missionTuning.sampleReachAgl
    const ready = (hud.grounded || low) && !hud.crashed
    const text = ready ? (hud.grounded ? 'Landed · F' : 'In reach · F') : hud.airborne ? `${hud.agl.toFixed(1)} m ↓` : 'Land'
    return { text, good: ready }
  }
  if (shot.landed) {
    if (!hud.grounded || hud.crashed) return { text: 'Land', good: false }
    return groundShotValue(shot, hud, rover, live)
  }
  // Said before anything else in the air: no point lining up while Percy is idle.
  if (shot.roverDriving && !roverDriving()) {
    return { text: 'Percy parked', good: false }
  }
  if (shot.roverWorking && roverActivity(live.rover) == null) {
    return { text: 'Percy not at work', good: false }
  }
  const agl = hud.agl
  const low = shot.minAgl !== undefined && agl < shot.minAgl
  const high = shot.maxAgl !== undefined && agl > shot.maxAgl
  const inAir = hud.airborne && !hud.crashed
  // The float rock counts from the ground too.
  const onGround = shot.orLanded === true && hud.grounded && !hud.crashed
  const good = (inAir && !low && !high) || onGround
  const missed = good ? frameMiss(shot, hud, rover, live) : null
  if (onGround) return groundShotValue(shot, hud, rover, live)
  if (missed) return { text: missed, good: false }
  const text = !inAir ? 'Take off' : `${agl.toFixed(1)} m${low ? ' ↑' : high ? ' ↓' : ' · P'}`
  return { text, good }
}

/** On the ground: only what is left to do. Open the camera, then line up, then shoot. */
function groundShotValue(shot: ShotDef, hud: HudState, rover: { x: number; z: number }, live: Campaign): Step['value'] {
  if (shot.frame && hud.cameraMode !== 'drone') return { text: 'C', good: false }
  const missed = frameMiss(shot, hud, rover, live)
  if (missed) return { text: missed, good: false }
  return { text: 'P', good: true }
}

/** Nothing else holding it back means the board is full. */
function lockText(reasons: LockReason[]): string {
  if (reasons.length === 0) return 'When a mission on the board is finished'
  return reasons.map(describeLock).join(' · ')
}

function describeLock(reason: LockReason): string {
  if (reason.kind === 'stop') return `When the rover reaches ${stopName(reason.stop)}`
  if (reason.kind === 'mission') return `After ${missionById(missions, reason.id)?.title ?? reason.id}`
  if (reason.kind === 'find') return 'Opens with a find by Percy'
  return `Needs ${upgradeById(reason.id)?.name ?? reason.id}`
}

function stopName(stop: number): string {
  if (stop <= 0) return 'the pad'
  const name = routeStops[stop - 1]?.name
  return name ? name.replace(/^\d+\s*·\s*/, '') : `stop ${stop}`
}

/** The board with nothing on it: say what the next missions wait on, usually Percy's drive or an upgrade. */
function EmptyBoard({ live }: { live: Campaign }) {
  const waitingFor = live.missions
    .filter((state) => state.status === 'locked')
    .map((state) => missionById(missions, state.id))
    .filter((def): def is MissionDef => def != null)
    .map((def) => lockReasons(def, live.missions, live.rover.stop, live.owned, live.finds))
    .find((reasons) => reasons.length > 0 && reasons.every((reason) => reason.kind !== 'mission'))
  const body = waitingFor
    ? `The next missions wait on this: ${lockText(waitingFor).toLowerCase()}. Fly for fun meanwhile: every picture is kept in the gallery.`
    : 'All missions complete.'
  return (
    <div className="mission-card">
      <header className="mission-head">
        <span className="label">Mission</span>
        <h2>No missions open</h2>
      </header>
      <p className="mission-brief">{body}</p>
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
  if (framed.reason === 'not-overhead') return 'Get above it'
  if (framed.reason === 'too-close') return 'Back off'
  if (framed.reason === 'too-far') return 'Too far'
  if (framed.reason === 'hidden') return 'Hidden'
  return 'Not in frame'
}
