import type { RadioConfig } from '../config/radio.ts'
import { routeStops } from '../config/map.ts'
import {
  equipContext,
  formatDuration,
  isNewMission,
  roverWorkLine,
  type Campaign,
  type Outbound,
} from '../game/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { analysisLines, formatLabTime, sampleStage } from '../game/lab.ts'
import {
  focusedMission,
  instrumentName,
  judgeFrame,
  judgeShot,
  expiresAt,
  shotSubject,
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
import { useSandbox } from '../state/sandbox.ts'
import { linkBytesPerSecond, signalBars, signalMaxBars, transferRemainingSeconds } from '../game/transfer.ts'
import type { TeamMessage } from '../game/story.ts'
import { radioFor, shotRadiusScaleFor, upgradeById } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { hudShutterContext, useFlightHud, type HudState } from './hud.ts'
import { keepFlightKeys } from './ui.ts'

type Step = {
  key: string
  label: string
  done: boolean
  /** Short hint, shown only on the step you are on. */
  detail?: string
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
  // Required missions lead the list; otherwise the order the content gives.
  const open = [...openMissions(live.missions, missions)].sort(
    (a, b) => Number(b.def.required) - Number(a.def.required),
  )
  const focused = focusedMission(live.missions, missions, live.focus)
  const lab = analysisLines(live)
  return (
    <section className="mission panel" aria-label="Missions">
      <MessageCard live={live} />
      {lab.length > 0 ? (
        <div className="mission-lab">
          {lab.map((line, index) => (
            <p key={index} className="hud-meta">
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {open.length === 0 ? (
        <EmptyBoard live={live} />
      ) : (
        <div className="mission-card">
          {open.length > 1 ? (
            <ul className="mission-pick quiet" aria-label="Switch mission">
              {open.map(({ def, state }) => (
                <li
                  key={def.id}
                  className={[focused?.def.id === def.id ? 'chosen' : '', def.required ? 'required' : '']
                    .filter(Boolean)
                    .join(' ') || undefined}
                >
                  <button type="button" onMouseDown={keepFlightKeys} onClick={() => useCampaign.getState().focus(def.id)}>
                    <span className="mission-pick-title">
                      {def.title}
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
      <MessageLog live={live} />
    </section>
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
 * The newest unread message from the science team or Percy, held on screen
 * until closed, so a long analysis result can be read at leisure.
 */
function MessageCard({ live }: { live: Campaign }) {
  const unread = live.messages.filter((item: TeamMessage) => !item.read).sort((a, b) => a.at - b.at)
  const first = unread[0]
  if (!first) return null
  return (
    <div className="message-card" role="status">
      <span className="label">Science team{unread.length > 1 ? ` · 1 of ${unread.length}` : ''}</span>
      <p>{first.text}</p>
      <button
        type="button"
        className="message-close"
        onMouseDown={keepFlightKeys}
        onClick={() => useCampaign.getState().readMessage(first.id)}
      >
        {unread.length > 1 ? 'Next' : 'Close'}
      </button>
    </div>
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
  return `+${def.insight}`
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
  // Take off stays ticked once you are away from the rover, so landing for a shot keeps it.
  const flew = (hud.airborne && !hud.crashed) || state.taken.length > 0 || !hud.nearRover
  const sending = live.outbound.filter((item) => item.missionId === def.id)
  const steps = checklist(def, state, hud, live, flew, sending.length > 0)
  const next = steps.findIndex((step) => !step.done)
  const sandbox = useSandbox((value) => value.on)
  const ends = expiresAt(def, state, timeTuning.solSeconds)
  const expiry = ends != null ? Math.max(0, ends - live.absSeconds) : null

  return (
    <>
      <header className="mission-head">
        <span className="label">Mission · {def.required ? 'Required' : 'Optional'}</span>
        <h2>{def.title}</h2>
      </header>
      <p className="mission-brief">{state.taken.length === 0 ? def.briefing : def.objective}</p>
      {expiry != null ? <p className="mission-expiry">Optional · goes off the board in {formatDuration(expiry)} if not started</p> : null}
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
              ) : step.detail && index === next ? (
                <small>{step.detail}</small>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      <div className="reward">
        <span>+{def.insight} Insight</span>
        {sandbox ? (
          <button
            type="button"
            className="mission-cheat"
            title="Sandbox: skip this mission and take its Insight"
            onMouseDown={keepFlightKeys}
            onClick={() => useCampaign.getState().completeMission(def.id, hud.horizontalToRover)}
          >
            Skip
          </button>
        ) : null}
      </div>
    </>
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
  const scale = shotRadiusScaleFor(live.owned)
  const steps: Step[] = [
    { key: 'takeoff', label: 'Take off', done: flew, detail: 'Hold R or Space to spool up' },
  ]
  def.shots.forEach((shot, index) => {
    const done = state.taken.includes(index)
    steps.push({
      key: `shot-${index}`,
      label: shot.label,
      done,
      ...(done || !open.has(index) ? { detail: shotRule(shot, rover, scale, live) } : shotReadout(shot, hud, rover, live)),
    })
  })
  if (def.sample) steps.push(...sampleSteps(def, live))
  // Arrive shots and samples make no file, so a mission of only those has nothing to send.
  if (def.shots.every((shot) => shot.arrive || shot.sample)) return steps
  steps.push({
    key: 'send',
    label: def.shots.length > 1 ? 'Send them to the rover' : 'Send it to the rover',
    done: state.status === 'complete',
    detail: 'Land in radio range of the rover; the link only works on the ground with the rotors stopped',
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
      label: `Hand the ${name.toLowerCase()} to Percy`,
      done: stage === 'analysing' || stage === 'analysed',
      detail: 'Land beside Percy, within reach of its arm, stop the rotors and press F to open the sample box',
    },
    {
      key: 'analysis',
      label: "Percy's analysis",
      done: stage === 'analysed',
      detail: analysis
        ? `Percy: analysing ${name}, ${formatLabTime(analysis.readyAt - live.absSeconds)}. Sleep through it while charging`
        : `About ${def.sample?.minutes ?? 15} min once Percy has it`,
      ...(analysis ? { value: { text: formatLabTime(analysis.readyAt - live.absSeconds), good: true } } : {}),
    },
  ]
}

/** What a shot asks for, in one line. */
function shotRule(shot: ShotDef, rover: { x: number; z: number }, scale = 1, live?: Campaign): string {
  const target = shotTarget(shot, rover)
  const radius = shotRadius(shot, scale)
  const where = radius !== undefined ? Math.round(radius * 10) / 10 : undefined
  const parts: string[] = []
  if (shot.landed) parts.push(target ? `Land within ${where} m of ${lower(target.label)}` : 'Land')
  else if (target) parts.push(`Within ${where} m of ${lower(target.label)}`)
  const band = bandText(shot)
  if (band) parts.push(band)
  if (shot.sample) parts.push(shot.sample === 'drill' ? 'land and drill a core, F (Drill sampler)' : 'land and scoop, F (Sample scoop)')
  if (shot.instrument === 'spectrometer') parts.push('spectrometer reading')
  if (shot.instrument === 'radar') parts.push('radar pass')
  if (shot.night) parts.push('after dark')
  if (shot.light) parts.push('with the landing light (L)')
  const subject = shotSubject(shot, { rover })
  if (subject) parts.push(`${lower(subject.label)} in the picture${shot.overhead ? ', from above' : ''}`)
  if (shot.minRange !== undefined) parts.push(`at least ${shot.minRange} m back to fit it all in`)
  if (shot.roverWorking) parts.push(live ? roverWorkLine(live) : 'while Percy is at work')
  return parts.join(' · ')
}

/** Short readouts for the refusals the new conditions give. */
const conditionText: Partial<Record<string, string>> = {
  'need-night': 'Wait for dark',
  'need-light': 'Light on (L)',
  'too-close': 'Back off',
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
): Pick<Step, 'detail' | 'value'> {
  const target = shotTarget(shot, rover)
  const scale = shotRadiusScaleFor(live.owned)
  const radius = shotRadius(shot, scale)
  // Pictures come from the onboard camera whichever view is up; C shows what it sees.
  const camera = !shot.frame
    ? ''
    : hud.cameraMode === 'drone'
      ? shot.overhead
        ? ' · mouse to tilt the camera down'
        : ''
      : ' · C to aim the onboard camera'
  const detail = `${shotRule(shot, rover, scale, live) || 'Anywhere'}${camera}`
  const distance = target ? Math.hypot(hud.craftX - target.x, hud.craftZ - target.z) : 0
  if (target && radius !== undefined && distance > radius) {
    return { detail, value: { text: `${Math.round(distance)} m away`, good: false } }
  }
  if (shot.arrive) return { detail: shotRule(shot, rover, scale, live), value: { text: 'Land', good: true } }
  // Equipment, darkness, the light and a full sample box: judged as the shutter will.
  if (shot.sample || shot.instrument || shot.night || shot.light) {
    const ctx = equipContext(live, hudShutterContext(hud, rover, roverActivity(live.rover) != null))
    const verdict = judgeShot(shot, ctx)
    if (!verdict.ok) {
      if (verdict.reason === 'need-instrument' && shot.instrument) {
        return { detail, value: { text: `Needs the ${instrumentName(shot.instrument)}`, good: false } }
      }
      if (verdict.reason === 'need-tool') {
        return { detail, value: { text: shot.sample === 'drill' ? 'Needs the drill' : 'Needs the scoop', good: false } }
      }
      const text = conditionText[verdict.reason]
      if (text) return { detail, value: { text, good: false } }
    }
  }
  if (shot.landed) {
    const ready = hud.grounded && !hud.crashed
    const key = shot.sample ? 'F' : 'P'
    return { detail, value: { text: ready ? `Landed · ${key}` : 'Land', good: ready } }
  }
  // Said before anything else in the air: no point lining up while Percy is idle.
  if (shot.roverWorking && roverActivity(live.rover) == null) {
    return { detail, value: { text: 'Percy not at work', good: false } }
  }
  const agl = hud.agl
  const low = shot.minAgl !== undefined && agl < shot.minAgl
  const high = shot.maxAgl !== undefined && agl > shot.maxAgl
  const inAir = hud.airborne && !hud.crashed
  const good = inAir && !low && !high
  if (good && shot.frame) {
    const framed = judgeFrame(shot, {
      x: hud.craftX,
      z: hud.craftZ,
      yaw: 0,
      agl,
      airborne: hud.airborne,
      grounded: hud.grounded,
      crashed: hud.crashed,
      rover: { ...rover, y: hud.roverY },
      view: hud.view ?? undefined,
    })
    if (!framed.ok) {
      const text =
        framed.reason === 'not-overhead' ? 'Get above it' : framed.reason === 'too-close' ? 'Back off' : 'Not in frame'
      return { detail, value: { text, good: false } }
    }
  }
  const text = !inAir ? 'Take off' : `${agl.toFixed(1)} m${low ? ' ↑' : high ? ' ↓' : ' · P'}`
  return { detail, value: { text, good } }
}

function lower(label: string): string {
  return label === 'The rover' || label === 'the rover' ? 'Percy' : label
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

/**
 * The science team's messages and Percy's analysis results, unread first, then
 * newest. Opening the list marks them read.
 */
function MessageLog({ live }: { live: Campaign }) {
  if (live.messages.length === 0) return null
  const unread = live.messages.filter((item) => !item.read).length
  const sorted = [...live.messages].sort((a, b) => Number(a.read) - Number(b.read) || b.at - a.at)
  return (
    <details
      className="mission-messages"
      onToggle={(event) => {
        if (event.currentTarget.open) useCampaign.getState().readMessages()
      }}
    >
      <summary className="label" onMouseDown={keepFlightKeys}>
        Science team · {unread > 0 ? `${unread} new` : `${live.messages.length} messages`}
      </summary>
      <ul className="mission-locked">
        {sorted.map((item) => (
          <li key={item.id}>
            {item.read ? null : <small>New</small>}
            {item.text}
          </li>
        ))}
      </ul>
    </details>
  )
}
