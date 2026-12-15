import { campaignTuning } from '../config/campaign.ts'
import { radioTuning } from '../config/radio.ts'
import { formatDuration, type Outbound } from '../game/campaign.ts'
import {
  activeMission,
  missionById,
  missions,
  type MissionDef,
  type MissionState,
} from '../game/mission.ts'
import { transferRemainingSeconds } from '../game/transfer.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud, type HudState } from './hud.ts'
import { keepFlightKeys } from './ui.ts'

type Step = {
  label: string
  done: boolean
  /** Short hint, shown only on the step you are on. */
  detail?: string
  /** Live reading beside the label while the step is open. */
  value?: { text: string; good: boolean }
  /** Shows the uplink bar under this step. */
  uplink?: boolean
}

/**
 * Mission card on the right. Finished missions fold to a single ticked line;
 * the open one shows its checklist, and the send step carries the uplink bar.
 */
export function MissionBoard() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)

  const finished = live.missions
    .filter((state) => state.status === 'complete')
    .map((state) => missionById(missions, state.id))
    .filter((def): def is MissionDef => def != null)
  const current = pickMission(live.missions)

  return (
    <section className="mission panel" aria-label="Missions">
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
      {current ? (
        <MissionCard def={current.def} state={current.state} hud={hud} sending={live.outbound[0]} />
      ) : (
        <p className="mission-done">All missions complete. New ones arrive from Earth.</p>
      )}
    </section>
  )
}

function MissionCard({
  def,
  state,
  hud,
  sending,
}: {
  def: MissionDef
  state: MissionState
  hud: HudState
  sending: Outbound | undefined
}) {
  const store = useCampaign.getState()
  const steps = checklist(def, state, hud, sending)
  const next = steps.findIndex((step) => !step.done)
  const canBegin = state.status === 'available' && hud.nearRover && hud.grounded && !hud.crashed

  return (
    <div className="mission-card">
      <header className="mission-head">
        <span className="label">Mission</span>
        <h2>{def.title}</h2>
      </header>
      <p className="mission-brief">{def.objective}</p>
      <ol className="checklist">
        {steps.map((step, index) => (
          <li key={step.label} className={step.done ? 'done' : index === next ? 'current' : undefined}>
            <span className="check" aria-hidden="true" />
            <span className="step-body">
              <span className="step-line">
                <span>{step.label}</span>
                {step.value && !step.done ? (
                  <span className={step.value.good ? 'step-value good' : 'step-value'}>{step.value.text}</span>
                ) : null}
              </span>
              {step.uplink && index === next && sending ? (
                <Uplink item={sending} distance={hud.roverDistance} />
              ) : step.detail && index === next ? (
                <small>{step.detail}</small>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {canBegin ? (
        <button type="button" className="mission-begin" onMouseDown={keepFlightKeys} onClick={() => store.accept(hud.horizontalToRover)}>
          Begin mission
        </button>
      ) : null}
      <p className="reward">
        +{def.insight} Insight · +{def.bonusInsight} if delivered by Sol {def.targetSol}
      </p>
    </div>
  )
}

/** Progress of the file on its way to Perseverance. */
function Uplink({ item, distance }: { item: Outbound; distance: number }) {
  const fraction = Math.min(1, item.transfer.bytesSent / item.transfer.bytesTotal)
  const remaining = transferRemainingSeconds(item.transfer, distance, radioTuning)
  const noLink = remaining == null
  const status = noLink
    ? 'No link · fly closer to the rover'
    : remaining > 0
      ? `${formatDuration(remaining)} left`
      : 'Finishing'

  return (
    <span className={noLink ? 'uplink lost' : 'uplink'}>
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

function checklist(
  def: MissionDef,
  state: MissionState,
  hud: HudState,
  sending: Outbound | undefined,
): Step[] {
  const status = state.status
  const begun = status !== 'available'
  const shot = status === 'captured' || status === 'complete'
  const flying = status === 'active' && hud.airborne && !hud.crashed
  const away = Math.round(hud.horizontalToRover)
  const high = hud.agl >= def.minAgl

  return [
    {
      label: 'Begin at the rover',
      done: begun,
      detail: hud.nearRover
        ? 'Land beside it, then press Begin'
        : `Rover is ${away} m away · land within ${campaignTuning.roverRadius} m`,
    },
    { label: 'Take off', done: shot || flying, detail: 'Hold R or Space to spool up' },
    { label: 'Switch to onboard camera (C)', done: shot || hud.cameraMode === 'drone' },
    {
      label: `Climb to ${def.minAgl} m`,
      done: shot || (flying && high),
      value: { text: `${hud.agl.toFixed(1)} m`, good: high },
    },
    { label: 'Take the photo (P)', done: shot },
    {
      label: 'Send it to the rover',
      done: status === 'complete',
      detail: 'Stay in radio range while it sends',
      uplink: sending?.missionId === def.id,
    },
  ]
}

/** The open mission, else the next one to take. */
function pickMission(states: readonly MissionState[]): { def: MissionDef; state: MissionState } | undefined {
  const open = activeMission(states, missions)
  if (open) return open
  const next = states.find((state) => state.status === 'available')
  if (!next) return undefined
  const def = missionById(missions, next.id)
  return def ? { def, state: next } : undefined
}
