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
import type { ReactNode } from 'react'
import { besidePercy, chargeLinked, chargingFromPercy, waitingForGinny, type Campaign } from '../game/campaign.ts'
import { percyChargeFor } from '../game/upgrades.ts'
import { chargeReadout, type ChargeReadout } from './chargeReadout.ts'
import {
  BoltIcon,
  ClockIcon,
  FlameIcon,
  HazeIcon,
  MoonIcon,
  PanelIcon,
  PlugIcon,
  RotorIcon,
  SunIcon,
  SunLowIcon,
} from './HudIcons.tsx'
import { heatingWatts } from '../game/cold.ts'
import { useFlightHud } from './hud.ts'
import { useInsightFlight } from './insightFlight.ts'

/** Top-left flight readout: sol, local time and Insight, battery, altitude, speed and rotor, then the compass. */
export function Hud() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const clock = clockAt(live.absSeconds, timeTuning)
  // Insight still flying up from the mission card is counted in when it lands.
  const pendingInsight = useInsightFlight((state) => state.pending)
  const bump = useInsightFlight((state) => state.bump)
  const sun = sunAt(live.absSeconds, timeTuning)
  const power = powerConfigFor(live.owned)
  const panel = panelFactor(live.panelDust)
  const fraction = batteryFraction(live.batteryWh, power)
  const sunAmount = sunFactor(sun.elevation)
  const rate = chargeRateWatts(fraction, sunAmount, campaignTuning.weather, panel, power)
  const spinning = !hud.crashed && hud.rotor > 0
  const parked = hud.grounded && !spinning
  const heating = parked ? heatingWatts(live.owned, live.absSeconds, { x: hud.craftX, z: hud.craftZ }) : 0
  const readout = chargeReadout({
    fraction,
    panelWatts: rate,
    sun: sunAmount,
    panel,
    air: campaignTuning.weather,
    grounded: hud.grounded,
    spinning,
    crashed: hud.crashed,
    heating,
    besidePercy: besidePercy(hud.horizontalToRover),
    linked: chargeLinked(live),
    percyWatts: percyChargeFor(live.owned),
  })
  // Filling up on the ground: the battery block says so loudly, with a rough time to full.
  const charging = readout.charging
  const toFull = charging ? fullInSeconds(live.batteryWh, power.capacityWh, readout.net) : 0
  const source = readout.source ?? ''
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
          <span key={bump} className={bump > 0 ? 'value hud-insight bump' : 'value hud-insight'}>
            {Math.max(0, live.insight - pendingInsight)}
          </span>
        </div>
      </div>
      <div className={`hud-battery ${level}${charging ? ` charging ${source}` : ''}`}>
        <div className="hud-row">
          {charging ? (
            <span className={`label hud-charging-label ${source}`}>
              <BoltIcon className="hud-bolt" />
              {source === 'percy' ? <BoltIcon className="hud-bolt second" /> : null}
              {toFull > 0 ? (
                <span className="hud-tofull" title="Time to full">
                  <ClockIcon />
                  {formatWait(toFull)}
                </span>
              ) : null}
            </span>
          ) : (
            <span className="label">{level === 'ok' ? 'Battery' : level === 'low' ? 'Battery low' : 'Battery critical'}</span>
          )}
          <span className={`value ${level}`}>
            {pct}
            <small>%</small>
          </span>
        </div>
        <div className={`meter ${level}${charging ? ` charging ${source}` : ''}`} aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
        <ChargeSources readout={readout} full={fraction >= campaignTuning.chargedFraction} />
        <PanelHealth readout={readout} dust={live.panelDust} parked={parked} />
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
      {hud.crashed ? null : roverLine(live, hud.grounded, hud.roverDistance)}
      {sampleLines(live)}
    </section>
  )
}

/**
 * What Percy is up to: working a rock, or waiting for Ginny landed beside it, while
 * she charges from it and then for a minute (campaignTuning.besideWaitSeconds).
 */
function roverLine(live: Campaign, grounded: boolean, roverDistance: number) {
  const activity = roverActivity(live.rover)
  const busy =
    activity != null ||
    roverNextPark(live.rover, live.absSeconds, departureReady(live.rover.stop, live.missions, live.absSeconds)) != null
  if (busy && waitingForGinny(live, roverDistance, grounded)) {
    const what = activity ? 'Percy has paused its work for you' : 'Percy is waiting for you'
    if (chargingFromPercy(live, roverDistance)) return <p className="hud-meta hud-rover">{what} while it charges you</p>
    const left = Math.max(1, Math.ceil(campaignTuning.besideWaitSeconds - (live.besideIdle ?? 0)))
    return (
      <p className="hud-meta hud-rover">
        {what} · {activity ? 'back to it' : 'drives on'} in {left} s
      </p>
    )
  }
  if (activity) return <p className="hud-meta hud-rover">Percy is {roverScienceText[activity.site.kind].doing}</p>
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

/** Game seconds until the pack is full at `netWatts`, on the mission clock rather than the player's. */
function fullInSeconds(batteryWh: number, capacityWh: number, netWatts: number): number {
  const missingWh = Math.max(0, capacityWh * campaignTuning.chargedFraction - batteryWh)
  return (missingWh * 3600) / netWatts
}

/** "40 s", "3 min", "1 h 10 min". */
function formatWait(seconds: number): string {
  if (seconds < 60) return `${Math.max(5, Math.round(seconds / 5) * 5)} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** "+4.2", "+10", "−0.07": watts with a sign, fewer decimals as they grow. */
function watts(value: number, sign: '+' | '−'): string {
  const size = Math.abs(value)
  return `${sign}${size >= 10 ? size.toFixed(0) : size >= 1 ? size.toFixed(1) : size.toFixed(2)}`
}

/**
 * One chip per charge source, parked: the sun (the moon when it is down), Percy's
 * plug (reaching over, then plugged in), and the battery heater at night, then the
 * net. Rotors turning on the ground get one chip: nothing charges.
 */
function ChargeSources({ readout, full }: { readout: ChargeReadout; full: boolean }) {
  if (readout.rotorsBlock) {
    return (
      <div className="hud-sources">
        <span className="hud-chip off" title="Not charging while the rotors turn">
          <RotorIcon />
        </span>
      </div>
    )
  }
  if (!readout.parked) return null
  const { solar, percy, heater } = readout
  if (full && heater <= 0 && percy.state === 'off') return null
  const SunGlyph = solar.state === 'down' ? MoonIcon : solar.state === 'low' ? SunLowIcon : SunIcon
  const solarTitle =
    solar.state === 'down' ? 'Sun down: the panel gives nothing' : solar.state === 'low' ? 'Solar panel, sun low' : 'Solar panel'
  const net = readout.net
  return (
    <div className="hud-sources">
      <span className={`hud-chip solar ${solar.watts > 0.01 ? 'on' : 'off'}`} title={solarTitle}>
        <SunGlyph />
        <span>{solar.watts > 0.01 ? watts(solar.watts, '+') : '0'}</span>
      </span>
      {percy.state !== 'off' ? (
        <span
          className={`hud-chip percy ${percy.state}`}
          title={percy.state === 'on' ? "Percy's RTG, through its charge arm" : "Percy's charge arm is plugging in"}
        >
          <PlugIcon />
          {percy.state === 'on' ? <span>{watts(percy.watts, '+')}</span> : <span className="hud-dots" aria-hidden="true" />}
        </span>
      ) : null}
      {heater > 0 ? (
        <span className="hud-chip heater" title="Battery heater keeping the pack warm">
          <FlameIcon />
          <span>{watts(heater, '−')}</span>
        </span>
      ) : null}
      <span className={`hud-net ${net > 0.01 ? 'up' : net < -0.001 ? 'down' : ''}`} title="Net into the battery">
        {net >= 0 ? watts(net, '+') : watts(net, '−')}
        <small>W</small>
      </span>
    </div>
  )
}

/**
 * How well the panel can work right now, and why: the product, then three small
 * gauges for the sun's height, dust on the panel and dust in the air. Shown parked,
 * or any time the panel is dirty enough to need Percy.
 */
function PanelHealth({ readout, dust, parked }: { readout: ChargeReadout; dust: number; parked: boolean }) {
  const dirty = dust >= dustTuning.warnAbove
  if (!parked && !dirty) return null
  const { solar } = readout
  const dustPct = Math.round(Math.max(0, dust) * 100)
  const showDust = dust >= dustTuning.showAbove
  return (
    <div className={dirty ? 'hud-panel dirty' : 'hud-panel'}>
      <span className="hud-panel-total" title="Solar panel output now: sun height × clean panel × clear air">
        <PanelIcon />
        {Math.round(solar.effectiveness * 100)}
        <small>%</small>
      </span>
      <Gauge icon={<SunIcon />} value={solar.sun} title={`Sun height: ${Math.round(solar.sun * 100)}% of overhead sun`} />
      <Gauge
        icon={<span className="hud-dust-dots" aria-hidden="true" />}
        value={solar.panel}
        tone={dirty ? 'bad' : dust >= 0.3 ? 'warn' : undefined}
        title={`Panel dust ${dustPct}%: the panel gives ${Math.round(solar.panel * 100)}%`}
        label={showDust ? `${dustPct}%` : undefined}
      />
      <Gauge
        icon={<HazeIcon />}
        value={solar.air}
        tone={solar.air < 0.6 ? 'warn' : undefined}
        title={`Dust in the air: ${Math.round(solar.air * 100)}% of the sunlight gets through`}
      />
      {dirty ? (
        <span className="hud-panel-tip" title="Land beside Percy and press E">
          Clean at Percy · E
        </span>
      ) : null}
    </div>
  )
}

function Gauge({
  icon,
  value,
  title,
  tone,
  label,
}: {
  icon: ReactNode
  value: number
  title: string
  tone?: 'warn' | 'bad'
  label?: string
}) {
  const share = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <span className={tone ? `hud-gauge ${tone}` : 'hud-gauge'} title={title}>
      {icon}
      <span className="hud-gauge-bar" aria-hidden="true">
        <span style={{ width: `${share}%` }} />
      </span>
      {label ? <small>{label}</small> : null}
    </span>
  )
}
