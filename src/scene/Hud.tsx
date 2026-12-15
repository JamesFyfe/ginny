import { campaignTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { timeTuning } from '../config/time.ts'
import { formatDuration, hasUnsavedProgress } from '../game/campaign.ts'
import { batteryFraction, chargeRateWatts, secondsToFull } from '../game/power.ts'
import { clockAt, formatClock, sunAt, sunFactor } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud, type HudState } from './hud.ts'
import { Sleep } from './Sleep.tsx'

/** Top-left flight readout: battery, altitude, speed, and only the warnings that matter now. */
export function Hud() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const savePoint = useCampaign((state) => state.savePoint)
  const clock = clockAt(live.absSeconds, timeTuning)
  const sun = sunAt(live.absSeconds, timeTuning)
  const fraction = batteryFraction(live.batteryWh, powerTuning)
  const sunAmount = sunFactor(sun.elevation)
  const rate = chargeRateWatts(
    fraction,
    sunAmount,
    campaignTuning.weather,
    campaignTuning.panel,
    powerTuning,
  )
  const fillSeconds = secondsToFull(
    live.batteryWh,
    sunAmount,
    campaignTuning.weather,
    campaignTuning.panel,
    powerTuning,
  )
  const charge = chargeLabel(fraction, rate, fillSeconds, hud.powerWatts)
  const pct = Math.round(fraction * 100)
  const level = fraction < 0.15 ? 'critical' : fraction < 0.3 ? 'low' : 'ok'
  const totalSpeed = Math.hypot(hud.speed, hud.verticalSpeed)
  const keep = hasUnsavedProgress(live, savePoint) && !(hud.grounded && hud.nearRover)
  const alerts = warnings(hud, fraction, keep)

  return (
    <section className="hud panel" aria-label="Flight status">
      <div className="hud-battery">
        <div className="hud-row">
          <span className="label">Battery</span>
          <span className={`value ${level}`}>
            {pct}
            <small>%</small>
          </span>
        </div>
        <div className={`meter ${level}`} aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
        {charge ? <p className="hud-charge">{charge}</p> : null}
        <Sleep full={fraction >= 0.995} fillSeconds={fillSeconds} />
      </div>
      <div className="hud-stats">
        <div className={hud.sinkWarning ? 'stat warn' : 'stat'}>
          <span className="label">Alt</span>
          <span className="value">
            {hud.agl.toFixed(1)}
            <small>m</small>
          </span>
        </div>
        <div className={hud.slideWarning ? 'stat warn' : 'stat'}>
          <span className="label">Speed</span>
          <span className="value">
            {totalSpeed.toFixed(1)}
            <small>m/s</small>
          </span>
        </div>
      </div>
      <p className="hud-meta">
        {formatClock(clock)} · {live.insight} Insight
      </p>
      {alerts.length > 0 ? (
        <ul className="hud-alerts">
          {alerts.map((alert) => (
            <li key={alert.text} className={alert.severe ? 'severe' : undefined}>
              {alert.text}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

type Alert = { text: string; severe: boolean }

function warnings(hud: HudState, fraction: number, keep: boolean): Alert[] {
  if (hud.crashed) {
    return [{ text: 'Crashed · Backspace to restart from the last save', severe: true }]
  }
  const list: Alert[] = []
  if (fraction <= 0.001) {
    list.push({
      text: hud.airborne ? 'Battery empty · land now' : 'Battery empty · wait for the sun',
      severe: true,
    })
  } else if (fraction < 0.15 && hud.airborne) {
    list.push({ text: 'Battery low · land soon', severe: true })
  }
  if (hud.sinkWarning) list.push({ text: 'Sinking too fast', severe: true })
  if (hud.slideWarning) list.push({ text: 'Too fast to land', severe: true })
  if (hud.tiltWarning) list.push({ text: 'Too much tilt', severe: true })
  if (keep) list.push({ text: 'Land by the rover to save progress', severe: false })
  return list
}

/** Only shown when charging or draining matters; a full, idle battery needs no line. */
function chargeLabel(
  fraction: number,
  rate: number,
  fillSeconds: number | null,
  drawWatts: number,
): string {
  if (fraction >= 0.995 && drawWatts < 5) return ''
  // The fill estimate assumes the rotors are stopped, so it is only shown when they are.
  if (drawWatts > rate) return ''
  if (rate < 0.1) return 'No sun · not charging'
  if (fillSeconds == null) return `Charging +${rate.toFixed(1)} W`
  return `Charging · full in ${formatDuration(fillSeconds)}`
}
