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
import { chargeLinked, chargingFromPercy, waitingForGinny, type Campaign } from '../game/campaign.ts'
import { percyChargeFor } from '../game/upgrades.ts'
import { chargeReadout, type ChargeReadout } from './chargeReadout.ts'
import {
  BoltIcon,
  ClockIcon,
  FlameIcon,
  MoonIcon,
  PanelIcon,
  PlugIcon,
  SunIcon,
  SunLowIcon,
} from './HudIcons.tsx'
import { heatingWatts } from '../game/cold.ts'
import { efficiencyTone } from '../game/efficiency.ts'
import { legPercent, legSeverity } from '../game/legs.ts'
import { useFlightHud } from './hud.ts'
import { depositById } from '../config/deposits.ts'
import { materialName } from '../game/materials.ts'
import { liveWaypoints, waypointColor } from '../game/waypoints.ts'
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
    besidePercy: hud.onPad,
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
        <div className="hud-row hud-battery-row">
          <span className={`value hud-pct ${level}`}>
            {charging ? <BoltIcon className="hud-bolt" /> : null}
            {pct}
            <small>%</small>
          </span>
          <ChargeLine readout={readout} full={fraction >= campaignTuning.chargedFraction} toFull={toFull} level={level} />
        </div>
        <div className={`meter ${level}${charging ? ` charging ${source}` : ''}`} aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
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
          <EnergyPerDistance value={hud.whPerKm} best={hud.bestWhPerKm} />
        </div>
        <div className="stat" title="Rotor speed, and the power it draws">
          <span className="label">Rotor</span>
          <span className="value">
            {Math.round(hud.rotor * 100)}
            <small>%</small>
          </span>
          <small className="stat-sub">{Math.round(hud.powerWatts)} W</small>
        </div>
        <LegsStat damage={live.legDamage} />
      </div>
      <Compass
        headingDeg={hud.headingDeg}
        percy={percy}
        mission={missionMark(live, hud.craftX, hud.craftZ)}
        waypoints={waypointMarks(live, hud.craftX, hud.craftZ)}
        wind={windAt(live.absSeconds)}
      />
      {hud.crashed ? null : roverLine(live, hud.grounded, hud.roverDistance, hud.onPad)}
      {sampleLines(live)}
    </section>
  )
}

/**
 * Energy per distance under the speed, Wh/km: green near the best cruise for the fitted
 * upgrades, gray in between, orange well off it; a dash while hovering.
 */
function EnergyPerDistance({ value, best }: { value: number | null; best: number }) {
  const tone = value == null ? 'neutral' : efficiencyTone(value, best)
  const title =
    best > 0 && Number.isFinite(best)
      ? `Energy per distance. Best steady cruise with this kit: ${best.toFixed(1)} Wh/km`
      : 'Energy per distance'
  return (
    <small className={`stat-sub hud-efficiency ${tone}`} title={title}>
      {value == null ? '—' : value >= 100 ? Math.round(value) : value.toFixed(1)} Wh/km
    </small>
  )
}

/** Landing leg damage, coloured by severity. Hard landings add to it; Percy's workshop repairs it. */
function LegsStat({ damage }: { damage: number }) {
  const severity = legSeverity(damage)
  return (
    <div className={`stat hud-legs ${severity}`} title="Landing leg damage: hard landings add to it, Percy's workshop repairs it">
      <span className="label">Legs</span>
      <span className="value">
        {legPercent(damage)}
        <small>%</small>
      </span>
    </div>
  )
}

/**
 * What Percy is up to: working a rock, or (with roverVisitTuning.holdForGinny) waiting
 * for Ginny landed beside it, while she charges from it and then for campaignTuning.besideWaitSeconds.
 */
function roverLine(live: Campaign, grounded: boolean, roverDistance: number, onPad: boolean) {
  const activity = roverActivity(live.rover)
  const busy =
    activity != null ||
    roverNextPark(live.rover, live.absSeconds, departureReady(live.rover.stop, live.missions, live.absSeconds)) != null
  if (busy && waitingForGinny(live, roverDistance, grounded)) {
    const what = activity ? 'Percy has paused its work for you' : 'Percy is waiting for you'
    if (chargingFromPercy(live, onPad)) return <p className="hud-meta hud-rover">{what} while it charges you</p>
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

/** Each waypoint on a tagged deposit, for the compass: its colour, its material and where it is. */
function waypointMarks(live: Campaign, x: number, z: number) {
  return liveWaypoints(live).flatMap((item) => {
    const deposit = depositById(item.deposit)
    if (!deposit) return []
    return [
      {
        bearing: bearingTo(x, z, deposit.x, deposit.z),
        metres: Math.hypot(deposit.x - x, deposit.z - z),
        color: waypointColor(item.color),
        label: materialName(deposit.material),
      },
    ]
  })
}

/** Game seconds until the pack is full at `netWatts`, on the mission clock rather than the player's. */
function fullInSeconds(batteryWh: number, capacityWh: number, netWatts: number): number {
  const missingWh = Math.max(0, capacityWh * campaignTuning.chargedFraction - batteryWh)
  return (missingWh * 3600) / netWatts
}

/** "4.2 W", "10 W", "0.07 W": fewer decimals as they grow, the unit small. */
function watts(value: number) {
  const size = Math.abs(value)
  return (
    <>
      {size >= 10 ? size.toFixed(0) : size >= 1 ? size.toFixed(1) : size.toFixed(2)}
      <small>W</small>
    </>
  )
}

/** "40s", "25m", "1h 10m": the time to full, short enough for the charge line. */
function shortWait(seconds: number): string {
  if (seconds < 60) return `${Math.max(5, Math.round(seconds / 5) * 5)}s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/**
 * The line above the battery bar, right of the percentage, parked: what the panel gives (the moon when the sun
 * is down), what Percy's charger gives (dots while it plugs in), the heater's draw at
 * night, and the time to full. In flight, or with the rotors turning, it only says
 * when the pack is low.
 */
function ChargeLine({
  readout,
  full,
  toFull,
  level,
}: {
  readout: ChargeReadout
  full: boolean
  toFull: number
  level: 'ok' | 'low' | 'critical'
}) {
  const warning = level === 'ok' ? null : <span className="label hud-level">{level === 'low' ? 'Low' : 'Critical'}</span>
  const { solar, percy, heater } = readout
  if (!readout.parked || (full && heater <= 0 && percy.state === 'off')) return warning ?? <span />
  const SunGlyph = solar.state === 'down' ? MoonIcon : solar.state === 'low' ? SunLowIcon : SunIcon
  const solarTitle =
    solar.state === 'down' ? 'Sun down: the panel gives nothing' : solar.state === 'low' ? 'Solar panel, sun low' : 'Solar panel'
  return (
    <span className="hud-sources">
      <span className={`hud-chip solar ${solar.watts > 0.01 ? 'on' : 'off'}`} title={solarTitle}>
        <SunGlyph />
        {solar.watts > 0.01 ? watts(solar.watts) : solar.state === 'down' ? null : watts(0)}
      </span>
      {percy.state !== 'off' ? (
        <span
          className={`hud-chip percy ${percy.state}`}
          title={percy.state === 'on' ? "Percy's charger, plugged into Ginny's belly" : "Percy's pad charger is plugging in"}
        >
          <PlugIcon />
          {percy.state === 'on' ? watts(percy.watts) : <span className="hud-dots" aria-hidden="true" />}
        </span>
      ) : null}
      {heater > 0 ? (
        <span className="hud-chip heater" title="Battery heater keeping the pack warm">
          <FlameIcon />
          {watts(heater)}
        </span>
      ) : null}
      {toFull > 0 ? (
        <span className="hud-tofull" title="Time to full">
          <ClockIcon />
          {shortWait(toFull)}
        </span>
      ) : null}
    </span>
  )
}

/**
 * How well the panel can work right now, and why, in words: its output share, the
 * sunlight reaching it (the sun's height and any dust in the air), and the dust on
 * it. Shown parked, or any time the panel is dirty enough to need Percy.
 */
function PanelHealth({ readout, dust, parked }: { readout: ChargeReadout; dust: number; parked: boolean }) {
  const dirty = dust >= dustTuning.warnAbove
  if (!parked && !dirty) return null
  const { solar } = readout
  const dustShare = Math.min(1, Math.max(0, dust))
  const dustPct = Math.round(dustShare * 100)
  const sunlight = solar.sun * solar.air
  return (
    <div className={dirty ? 'hud-panel dirty' : 'hud-panel'}>
      <span className="hud-panel-total" title="Solar efficiency: the panel's output now as a share of its peak (sunlight × clean panel)">
        <PanelIcon className="hud-panel-icon" />
        <span className="hud-word">Efficiency</span>
        {Math.round(solar.effectiveness * 100)}
        <small>%</small>
      </span>
      <Gauge
        word="Sun"
        value={sunlight}
        tone={solar.air < 0.6 ? 'warn' : undefined}
        title={`Sunlight: ${Math.round(sunlight * 100)}% of a clear overhead sun (sun height, and dust in the air)`}
      />
      <Gauge
        word="Dust"
        value={dustShare}
        tone={dirty ? 'bad' : dust >= 0.3 ? 'warn' : 'dust'}
        title={`Dust on the panel ${dustPct}%: the panel gives ${Math.round(solar.panel * 100)}%`}
      />
      {dirty ? (
        <span className="hud-panel-tip" title="Land on Percy's pad and press E">
          Clean at Percy · E
        </span>
      ) : null}
    </div>
  )
}

function Gauge({
  word,
  value,
  title,
  tone,
}: {
  word: string
  value: number
  title: string
  tone?: 'warn' | 'bad' | 'dust'
}) {
  const share = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <span className={tone ? `hud-gauge ${tone}` : 'hud-gauge'} title={title}>
      <span className="hud-word">{word}</span>
      <span className="hud-gauge-bar" aria-hidden="true">
        <span style={{ width: `${share}%` }} />
      </span>
    </span>
  )
}
