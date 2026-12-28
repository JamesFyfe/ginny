import { campaignTuning, dustTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { cargoTuning, winchTuning } from '../config/winch.ts'
import { panelFactor } from '../game/dust.ts'
import { batteryFraction, chargeRateWatts } from '../game/power.ts'
import { focusedSearchArea, searchMark } from '../game/finding.ts'
import { focusedMission, missions } from '../game/mission.ts'
import { roverActivity, roverParkEtaSeconds, roverPose } from '../game/rover.ts'
import { roverScienceText } from '../config/rover.ts'
import { devilAirAt } from '../game/dustDevil.ts'
import { percyWaitsOut, stormSunlight } from '../game/storm.ts'
import { bearingTo } from '../game/compass.ts'
import { goalPatch, liveGoal } from '../game/goal.ts'
import { airNow } from './air.ts'
import { Compass, type CompassMark } from './Compass.tsx'
import { scannerReady } from '../game/scanner.ts'
import { markedScanHit, realSeconds, scanColor, useScanner, type ScanPulse } from './scanner.ts'
import { clockAt, formatLocalTime, sunAt, sunFactor } from '../game/time.ts'
import { toneAt, toneClarity, toneHeard, toneKnown } from '../game/tone.ts'
import { boostSecondsLeft } from '../game/boost.ts'
import { powerConfigFor } from '../game/upgrades.ts'
import { analysisLines, sampleBoxLine } from '../game/lab.ts'
import { useCampaign } from '../state/campaign.ts'
import { workshopUpgrades } from '../state/sandbox.ts'
import { chargeLinked, currentStorm, chargingFromPercy, waitingForGinny, type Campaign } from '../game/campaign.ts'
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
import { Key } from './Key.tsx'
import { useFlightHud, type HudState } from './hud.ts'
import { materialName, materialScanColour } from '../game/materials.ts'
import { liveWaypoints, waypointColor, waypointLabel, waypointPoint } from '../game/waypoints.ts'
import { useInsightFlight } from './insightFlight.ts'

/** Top-left flight readout: sol, local time and Insight, battery, altitude, speed and rotor, then the compass. */
export function Hud() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const scan = useScanner()
  const clock = clockAt(live.absSeconds, timeTuning)
  // Insight still flying up from the mission card is counted in when it lands.
  const pendingInsight = useInsightFlight((state) => state.pending)
  const bump = useInsightFlight((state) => state.bump)
  const sun = sunAt(live.absSeconds, timeTuning)
  const power = powerConfigFor(live.owned)
  const panel = panelFactor(live.panelDust)
  const fraction = batteryFraction(live.batteryWh, power)
  const sunAmount = sunFactor(sun.elevation)
  const storm = currentStorm(live)
  const weather = campaignTuning.weather * stormSunlight(storm)
  const rate = chargeRateWatts(fraction, sunAmount, weather, panel, power)
  const spinning = !hud.crashed && hud.rotor > 0
  const parked = hud.grounded && !spinning
  const heating = parked ? heatingWatts(live.owned, live.absSeconds, { x: hud.craftX, z: hud.craftZ }) : 0
  const readout = chargeReadout({
    fraction,
    panelWatts: rate,
    sun: sunAmount,
    panel,
    air: weather,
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
  const percyMetres = Math.hypot(percyAt.x - hud.craftX, percyAt.z - hud.craftZ)
  const percy =
    percyMetres > 5
      ? {
          bearing: bearingTo(hud.craftX, hud.craftZ, percyAt.x, percyAt.z),
          metres: percyMetres,
        }
      : null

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
      </div>
      <Compass
        headingDeg={hud.cameraHeadingDeg}
        craftHeadingDeg={hud.headingDeg}
        percy={percy}
        mission={missionMark(live, hud.craftX, hud.craftZ)}
        waypoints={waypointMarks(live, hud.craftX, hud.craftZ)}
        goal={goalMark(live, hud.craftX, hud.craftZ)}
        scan={scanMark(scan, hud.craftX, hud.craftZ)}
        wind={airNow(storm, devilAirAt(live.missions, live.absSeconds, { x: hud.craftX, z: hud.craftZ }))}
      />
      {hud.crashed ? null : toneLine(live, hud)}
      {hud.crashed ? null : winchLine(hud)}
      {hud.crashed ? null : boostLine(hud)}
      {hud.crashed ? null : scannerLine(live, scan)}
      {hud.crashed ? null : roverLine(live, hud.grounded, hud.roverDistance, hud.onPad)}
      {sampleLines(live)}
    </section>
  )
}

/**
 * Energy per distance under the speed, Wh/km, for the horizontal speed alone: green near the best cruise for the fitted
 * upgrades, gray in between, orange well off it; a dash while hovering.
 */
function EnergyPerDistance({ value, best }: { value: number | null; best: number }) {
  const tone = value == null ? 'neutral' : efficiencyTone(value, best)
  const title =
    best > 0 && Number.isFinite(best)
      ? `Energy per distance at this horizontal speed. Best steady cruise with this kit: ${best.toFixed(1)} Wh/km`
      : 'Energy per distance at this horizontal speed'
  return (
    <small className={`stat-sub hud-efficiency ${tone}`} title={title}>
      {value == null ? '—' : value >= 100 ? Math.round(value) : value.toFixed(1)} Wh/km
    </small>
  )
}

/**
 * What Percy is up to: working a rock, or (with roverVisitTuning.holdForGinny) waiting
 * for Ginny landed beside it, while she charges from it and then for campaignTuning.besideWaitSeconds.
 */
function roverLine(live: Campaign, grounded: boolean, roverDistance: number, onPad: boolean) {
  const activity = roverActivity(live.rover)
  if (percyWaitsOut(currentStorm(live))) return <p className="hud-meta hud-rover">Percy is waiting out the storm</p>
  if (waitingForGinny(live, roverDistance, grounded) && (activity || roverParkEtaSeconds(live) != null)) {
    if (chargingFromPercy(live, onPad)) return <p className="hud-meta hud-rover">Percy is charging Ginny</p>
    const left = Math.max(1, Math.ceil(campaignTuning.besideWaitSeconds - (live.besideIdle ?? 0)))
    return (
      <p className="hud-meta hud-rover">
        {activity ? 'Percy resumes work' : 'Percy drives on'} in {left} s
      </p>
    )
  }
  if (activity) return <p className="hud-meta hud-rover">Percy is {roverScienceText[activity.site.kind].doing}</p>
  return null
}

/** With something on the winch or the line out: what hangs there, how much line is out and how high the load is. */
function winchLine({ winch }: Pick<HudState, 'winch'>) {
  if (!winch || (!winch.cargo && winch.length < winchTuning.slungLength)) return null
  const { cargo } = winch
  const what = cargo ? (cargo.left > 1 ? `${cargo.left} ${cargoTuning[cargo.kind].plural}` : cargoTuning[cargo.kind].name) : 'hook'
  return (
    <p className="hud-meta hud-winch" title="Hold to lower it. Let go to wind it in.">
      <Key k="B" /> {what[0].toUpperCase() + what.slice(1)} · line {winch.length.toFixed(1)} m · {winch.resting ? 'on the ground' : `${winch.height.toFixed(1)} m up`}
    </p>
  )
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

/** The next place the board's mission needs Ginny, or null when it has none or she is already in the search area. */
function missionMark(live: Campaign, x: number, z: number): CompassMark | null {
  const open = focusedMission(live.missions, missions, live.focus)
  return open ? searchMark(x, z, focusedSearchArea(open.def, open.state)) : null
}

/**
 * The tone on the radio as a meter, so it can be followed with the sound off: it rises as the
 * view turns toward the source. Nothing before Percy finds it, or while the rotors drown it out.
 */
function toneLine(live: Campaign, hud: HudState) {
  if (!toneKnown(live.finds)) return null
  const field = toneAt(hud.craftX, hud.craftZ)
  const heard = toneHeard(field, hud.rotor, hud.cameraHeadingDeg)
  if (heard <= 0) return null
  // By the square root, as it sounds: the first faint signals still move the bar.
  const share = Math.round(Math.sqrt(heard) * 100)
  return (
    <p className="hud-meta hud-tone" title="The repeating tone on Ginny's radio. Turn the view to find where it is strongest.">
      <span>{toneClarity(field.strength) > 0.7 ? 'Clear tone' : 'Faint tone'}</span>
      <span className="hud-gauge-bar" role="meter" aria-label="Tone signal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}>
        <span style={{ width: `${share}%` }} />
      </span>
    </p>
  )
}

/** The Boost motors' key and the seconds left, gray while they cool. Nothing without them. */
function boostLine({ boost }: Pick<HudState, 'boost'>) {
  if (!boost) return null
  const { state, seconds } = boost
  const left = Math.ceil(boostSecondsLeft(state, seconds) - 0.05)
  return (
    <p className={state.spent ? 'hud-meta hud-boost' : 'hud-meta hud-boost ready'} title="Hold in flight.">
      <Key k="J" /> Boost{state.spent ? ` · cooling, ${left} s` : state.heat > 0 ? ` · ${left} s left` : ''}
    </p>
  )
}

/** The scanner's key, gray while it recharges. Nothing without a scanner. */
function scannerLine(live: Campaign, pulse: ScanPulse) {
  const ready = scannerReady(live.owned, realSeconds(), pulse.at)
  if (ready == null) return null
  return (
    <p className={ready ? 'hud-meta hud-scanner ready' : 'hud-meta hud-scanner'}>
      <Key k="G" /> Scan
    </p>
  )
}

/** The deposit the last scanner pulse marked, for the compass. */
function scanMark(pulse: ScanPulse, x: number, z: number) {
  const hit = markedScanHit(pulse)
  if (!hit) return null
  return {
    bearing: bearingTo(x, z, hit.deposit.x, hit.deposit.z),
    metres: Math.hypot(hit.deposit.x - x, hit.deposit.z - z),
    color: scanColor(hit),
    label: materialName(hit.deposit.material),
  }
}

/** The nearest patch the next upgrade needs, in its material's colour. Nothing right beside it. */
function goalMark(live: Campaign, x: number, z: number) {
  const patch = goalPatch(live, liveGoal(live, workshopUpgrades()), x, z)
  if (!patch || patch.metres < patch.deposit.radius) return null
  const { deposit } = patch
  return {
    bearing: bearingTo(x, z, deposit.x, deposit.z),
    metres: patch.metres,
    color: materialScanColour(deposit.material),
    label: materialName(deposit.material),
  }
}

/** Each waypoint for the compass: its colour, its name (a deposit's material) and where it is. */
function waypointMarks(live: Campaign, x: number, z: number) {
  return liveWaypoints(live).flatMap((item) => {
    const at = waypointPoint(item)
    if (!at) return []
    return [
      {
        bearing: bearingTo(x, z, at.x, at.z),
        metres: Math.hypot(at.x - x, at.z - z),
        color: waypointColor(item.color),
        label: waypointLabel(item),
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
        <span className="hud-panel-tip" title="Land on Percy's pad and open the workshop">
          Clean at Percy · <Key k="E" />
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
