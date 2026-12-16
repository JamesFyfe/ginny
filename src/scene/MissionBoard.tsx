import type { RadioConfig } from '../config/radio.ts'
import { routeStops } from '../config/map.ts'
import { equipContext, formatDuration, type Campaign, type Outbound } from '../game/campaign.ts'
import { analysisLines, formatLabTime, sampleStage } from '../game/lab.ts'
import {
  focusedMission,
  instrumentName,
  judgeFrame,
  judgeShot,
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

  const finished = live.missions
    .filter((state) => state.status === 'complete')
    .map((state) => missionById(missions, state.id))
    .filter((def): def is MissionDef => def != null)
  const open = openMissions(live.missions, missions)
  const focused = focusedMission(live.missions, missions, live.focus)
  const lab = analysisLines(live)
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
      {finished.length > 0 ? (
        <ul className="mission-finished">
          {finished.map((def) => (
            <li key={def.id}>
              <span className="check" aria-hidden="true" />
              <span className="mission-finished-title">{def.title}</span>
              <span className="mission-finished-insight">+{def.insight}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {open.length === 0 ? (
        <EmptyBoard live={live} />
      ) : (
        <div className="mission-card">
          {open.length > 1 ? (
            <ul className="mission-pick" aria-label="Switch mission">
              {open.map(({ def, state }) => (
                <li key={def.id} className={focused?.def.id === def.id ? 'chosen' : undefined}>
                  <button type="button" onMouseDown={keepFlightKeys} onClick={() => useCampaign.getState().focus(def.id)}>
                    <span className="mission-pick-title">{def.title}</span>
                    <span className="mission-pick-insight">{pickStatus(def, state, live)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {focused ? <MissionCard key={focused.def.id} def={focused.def} state={focused.state} hud={hud} live={live} /> : null}
        </div>
      )}
      <MessageLog live={live} />
    </section>
  )
}

/** Right-hand note on a mission in the switch list: progress once started, else the reward. */
function pickStatus(def: MissionDef, state: MissionState, live: Campaign): string {
  const stage = sampleStage(live, def)
  if (stage === 'carried') return 'Sample box'
  if (stage === 'analysing') return 'Analysing'
  if (state.status === 'captured' && live.outbound.some((item) => item.missionId === def.id)) return 'Sending'
  if (state.status === 'captured') return 'Waiting'
  if (state.status === 'active' && def.shots.length > 1) return `${state.taken.length}/${def.shots.length}`
  if (state.status === 'active') return 'Sending'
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

  return (
    <>
      <header className="mission-head">
        <span className="label">Mission · {def.required ? 'Required' : 'Optional'}</span>
        <h2>{def.title}</h2>
      </header>
      <p className="mission-brief">{state.taken.length === 0 ? def.briefing : def.objective}</p>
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
      ...(done || !open.has(index) ? { detail: shotRule(shot, rover, scale) } : shotReadout(shot, hud, rover, live)),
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
      detail: 'Land beside the rover, within reach of its arm, and stop the rotors',
    },
    {
      key: 'analysis',
      label: "Percy's analysis",
      done: stage === 'analysed',
      detail: analysis
        ? `Percy: analysing ${name}, ${formatLabTime(analysis.readyAt - live.absSeconds)}. Sleep through it while charging`
        : `About ${def.sample?.hours ?? 1} h once Percy has it`,
      ...(analysis ? { value: { text: formatLabTime(analysis.readyAt - live.absSeconds), good: true } } : {}),
    },
  ]
}

/** What a shot asks for, in one line. */
function shotRule(shot: ShotDef, rover: { x: number; z: number }, scale = 1): string {
  const target = shotTarget(shot, rover)
  const radius = shotRadius(shot, scale)
  const where = radius !== undefined ? Math.round(radius * 10) / 10 : undefined
  const parts: string[] = []
  if (shot.landed) parts.push(target ? `Land within ${where} m of ${lower(target.label)}` : 'Land')
  else if (target) parts.push(`Within ${where} m of ${lower(target.label)}`)
  const band = bandText(shot)
  if (band) parts.push(band)
  if (shot.sample) parts.push(shot.sample === 'drill' ? 'drill a core here (Drill sampler)' : 'scoop a sample here')
  if (shot.instrument === 'spectrometer') parts.push('spectrometer reading')
  if (shot.instrument === 'radar') parts.push('radar pass')
  if (shot.night) parts.push('after dark')
  if (shot.light) parts.push('with the landing light (L)')
  if (shot.frame) parts.push(shot.overhead ? 'rover in frame, from above' : 'rover in frame')
  if (shot.roverWorking) parts.push('while Percy is at work')
  return parts.join(' · ')
}

/** Short readouts for the refusals the new conditions give. */
const conditionText: Partial<Record<string, string>> = {
  'need-night': 'Wait for dark',
  'need-light': 'Light on (L)',
  'need-tool': 'Needs the drill',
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
  const detail = `${shotRule(shot, rover, scale) || 'Anywhere'}${camera}`
  const distance = target ? Math.hypot(hud.craftX - target.x, hud.craftZ - target.z) : 0
  if (target && radius !== undefined && distance > radius) {
    return { detail, value: { text: `${Math.round(distance)} m away`, good: false } }
  }
  if (shot.arrive) return { detail: shotRule(shot, rover, scale), value: { text: 'Land', good: true } }
  // Equipment, darkness, the light and a full sample box: judged as the shutter will.
  if (shot.sample || shot.instrument || shot.night || shot.light) {
    const ctx = equipContext(live, hudShutterContext(hud, rover, roverActivity(live.rover) != null))
    const verdict = judgeShot(shot, ctx)
    if (!verdict.ok) {
      if (verdict.reason === 'need-instrument' && shot.instrument) {
        return { detail, value: { text: `Needs the ${instrumentName(shot.instrument)}`, good: false } }
      }
      const text = conditionText[verdict.reason]
      if (text) return { detail, value: { text, good: false } }
    }
  }
  if (shot.landed) {
    const ready = hud.grounded && !hud.crashed
    return { detail, value: { text: ready ? 'Landed · P' : 'Land', good: ready } }
  }
  const agl = hud.agl
  const low = shot.minAgl !== undefined && agl < shot.minAgl
  const high = shot.maxAgl !== undefined && agl > shot.maxAgl
  const inAir = hud.airborne && !hud.crashed
  const good = inAir && !low && !high
  if (good && shot.roverWorking && roverActivity(useCampaign.getState().live.rover) == null) {
    return { detail, value: { text: 'Percy not working yet', good: false } }
  }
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
      const text = framed.reason === 'not-overhead' ? 'Get above it' : 'Not in frame'
      return { detail, value: { text, good: false } }
    }
  }
  const text = !inAir ? 'Take off' : `${agl.toFixed(1)} m${low ? ' ↑' : high ? ' ↓' : ' · P'}`
  return { detail, value: { text, good } }
}

function lower(label: string): string {
  return label === 'The rover' ? 'the rover' : label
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
