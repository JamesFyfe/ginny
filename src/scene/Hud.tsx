import { campaignTuning, dustTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { panelFactor } from '../game/dust.ts'
import { batteryFraction, chargeRateWatts } from '../game/power.ts'
import { focusedMission, missions, openShots, shotTarget } from '../game/mission.ts'
import { departureReady, roverActivity, roverNextPark, roverPose } from '../game/rover.ts'
import { roverScienceText } from '../config/rover.ts'
import { windAt } from '../game/wind.ts'
import { bearingTo } from '../game/compass.ts'
import { Compass, type CompassMark } from './Compass.tsx'
import { clockAt, formatLocalTime, sunAt, sunFactor } from '../game/time.ts'
import { powerConfigFor } from '../game/upgrades.ts'
import { analysisLines, sampleBoxLine } from '../game/lab.ts'
import { useCampaign } from '../state/campaign.ts'
import { besidePercy, percyChargeWatts, type Campaign } from '../game/campaign.ts'
import { heatingWatts } from '../game/cold.ts'
import { useFlightHud } from './hud.ts'

/** Top-left flight readout: sol, local time and Insight, battery, altitude, speed and rotor, then the compass. */
export function Hud() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const clock = clockAt(live.absSeconds, timeTuning)
  const sun = sunAt(live.absSeconds, timeTuning)
  const power = powerConfigFor(live.owned)
  const panel = panelFactor(live.panelDust)
  const fraction = batteryFraction(live.batteryWh, power)
  const sunAmount = sunFactor(sun.elevation)
  const rate = chargeRateWatts(fraction, sunAmount, campaignTuning.weather, panel, power)
  const dust = live.panelDust >= dustTuning.showAbove ? live.panelDust : 0
  const spinning = !hud.crashed && hud.rotor > 0
  const parked = hud.grounded && !spinning
  const heating = parked ? heatingWatts(live.owned, live.absSeconds, { x: hud.craftX, z: hud.craftZ }) : 0
  const topUp = parked ? percyChargeWatts(hud.horizontalToRover, live.owned) : 0
  const charge = chargeLabel(fraction, rate, sunAmount, hud.powerWatts, spinning, hud.grounded, heating, topUp)
  const pct = Math.round(fraction * 100)
  const level = fraction < 0.15 ? 'critical' : fraction < 0.3 ? 'low' : 'ok'
  const totalSpeed = Math.hypot(hud.speed, hud.verticalSpeed)
  const percyAt = roverPose(live.rover)
  const percy = {
    bearing: bearingTo(hud.craftX, hud.craftZ, percyAt.x, percyAt.z),
    metres: Math.hypot(percyAt.x - hud.craftX, percyAt.z - hud.craftZ),
  }

  return (
    <section className="hud panel" aria-label="Flight status">
      <div className="hud-clock">
        <div className="hud-clock-item">
          <span className="label">Sol</span>
          <span className="value">{clock.sol}</span>
        </div>
        <div className="hud-clock-item">
          <span className="label">Local time</span>
          <span className="value">{formatLocalTime(clock)}</span>
        </div>
        <div className="hud-clock-item">
          <span className="label">Insight</span>
          <span className="value hud-insight">{live.insight}</span>
        </div>
      </div>
      <div className={`hud-battery ${level}`}>
        <div className="hud-row">
          <span className="label">{level === 'ok' ? 'Battery' : level === 'low' ? 'Battery low' : 'Battery critical'}</span>
          <span className={`value ${level}`}>
            {pct}
            <small>%</small>
          </span>
        </div>
        <div className={`meter ${level}`} aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
        {charge ? <p className="hud-charge">{charge}</p> : null}
        {dust > 0 ? (
          <p className={dust >= 0.3 ? 'hud-charge hud-dust heavy' : 'hud-charge hud-dust'}>
            Panel dust {Math.round(dust * 100)}% · solar at {Math.round(panel * 100)}%
          </p>
        ) : null}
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
        <div className="stat" title="Rotor speed, and the power it draws">
          <span className="label">Rotor</span>
          <span className="value">
            {Math.round(hud.rotor * 100)}
            <small>%</small>
          </span>
          <small className="stat-sub">{Math.round(hud.powerWatts)} W</small>
        </div>
      </div>
      <Compass
        headingDeg={hud.headingDeg}
        percy={percy}
        mission={missionMark(live, hud.craftX, hud.craftZ)}
        wind={windAt(live.absSeconds)}
      />
      {hud.crashed ? null : roverLine(live, hud.grounded && besidePercy(hud.roverDistance))}
      {sampleLines(live)}
    </section>
  )
}

/** What Percy is up to: working a rock, or waiting for Ginny, landed beside it, to leave. */
function roverLine(live: Campaign, beside: boolean) {
  const activity = roverActivity(live.rover)
  if (activity) return <p className="hud-meta hud-rover">Percy is {roverScienceText[activity.site.kind].doing}</p>
  if (beside && roverNextPark(live.rover, live.absSeconds, departureReady(live.rover.stop, live.missions, live.absSeconds))) {
    return <p className="hud-meta hud-rover">Percy is waiting for you to take off</p>
  }
  return null
}

/** The sample box, and what Percy's lab is working on. */
function sampleLines(live: Campaign) {
  const box = sampleBoxLine(live)
  const lab = analysisLines(live)
  if (!box && lab.length === 0) return null
  return (
    <>
      {box ? <p className="hud-meta hud-samples">{box}</p> : null}
      {lab.map((line, index) => (
        <p key={index} className="hud-meta hud-lab">
          {line}
        </p>
      ))}
    </>
  )
}

/** The next place the board's mission needs Ginny, or null when it has none. */
function missionMark(live: Campaign, x: number, z: number): CompassMark | null {
  const open = focusedMission(live.missions, missions, live.focus)
  if (!open) return null
  const index = openShots(open.def, open.state)[0]
  if (index == null) return null
  const target = shotTarget(open.def.shots[index], roverPose(live.rover))
  if (!target) return null
  return { bearing: bearingTo(x, z, target.x, target.z), metres: Math.hypot(target.x - x, target.z - z) }
}

/** Below this much sun (sine of its elevation) the panel line says the sun is low. */
const lowSun = 0.35

/**
 * What is filling or emptying the battery right now: the panel (and why it is weak
 * when the sun is low), Percy's top-up, and the battery heater at night. Only shown
 * when it matters; a full, idle battery needs no line.
 */
function chargeLabel(
  fraction: number,
  rate: number,
  sun: number,
  drawWatts: number,
  spinning: boolean,
  grounded: boolean,
  heating = 0,
  topUp = 0,
): string {
  // Any rotor motion stops charging. In the air that is obvious; on the ground, say so.
  if (spinning) return grounded && fraction < campaignTuning.chargedFraction ? 'Not charging · rotors turning' : ''
  const full = fraction >= campaignTuning.chargedFraction
  if (full && drawWatts < 5 && heating <= 0) return ''
  if (drawWatts > rate + topUp) return ''
  const sources: string[] = []
  if (topUp > 0) sources.push(`Percy +${topUp.toFixed(0)} W`)
  if (sun <= 0) sources.push('sun down')
  else if (rate < 0.05) sources.push('sun too low')
  else sources.push(sun < lowSun ? `solar +${rate.toFixed(1)} W, sun low` : `solar +${rate.toFixed(1)} W`)
  // The pack keeps itself warm at night: say so, since it is the only drain on the ground.
  if (heating > 0) sources.push(`battery heater −${heating.toFixed(2)} W`)
  const net = (sun > 0 ? rate : 0) + topUp - heating
  if (full && net >= 0) return ''
  if (net > 0.01) return `Charging +${net.toFixed(1)} W · ${sources.join(' · ')}`
  if (heating > 0) return `Draining −${(-net).toFixed(2)} W · ${sources.join(' · ')}`
  return `Not charging · ${sources.join(' · ')}`
}
