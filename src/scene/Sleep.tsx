import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { campaignTuning, timeLapseTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { formatDuration, sendRemainingSeconds, sunriseWakeSeconds, type SleepRun } from '../game/campaign.ts'
import { analysisEtaSeconds } from '../game/lab.ts'
import { departureReady, roverNextPark, roverPose, roverStopName } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { upgradeById } from '../game/upgrades.ts'
import { clockAt, formatLocalTime, sunAt } from '../game/time.ts'
import { sleepPlaySeconds, useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { useEscapeLayer } from './escape.ts'
import { cameraDetached } from './freeFly.ts'
import { keepFlightKeys } from './ui.ts'

type Option = { key: string; label: string; time: string; run: () => void }

/** Where the button that started the sleep sat, relative to the sleep panel, so Wake can take its place. */
type Anchor = { top: number; height: number }

/**
 * Time skip for when Ginny is parked. One control under the battery opens a
 * short list: sleep until fully charged, until morning (half an hour after sunrise),
 * until every image is sent, until Percy parks (it is driving or will drive), until
 * Percy's analysis is done (one is running), and a slider for any time up to one sol. The sleep
 * then plays as a fast-forward; Wake (or Escape) stops it where it is. Wake sits
 * where the clicked button was, so it can be hit without moving the mouse.
 */
export function Sleep({ full }: { full: boolean }) {
  const hud = useFlightHud()
  const sendingCount = useCampaign((state) => state.live.outbound.length)
  const now = useCampaign((state) => state.live.absSeconds)
  const sleeping = useCampaign((state) => state.sleep)
  const [open, setOpen] = useState(false)
  const [seconds, setSeconds] = useState<number>(campaignTuning.sleepDefaultSeconds)
  const parked = hud.grounded && !hud.crashed
  const panel = useRef<HTMLDivElement>(null)
  const anchor = useRef<Anchor | null>(null)

  useEffect(() => {
    if (!parked || sleeping) setOpen(false)
    if (!sleeping) anchor.current = null
  }, [parked, sleeping])

  useEscapeLayer(open || sleeping != null, () => {
    if (useCampaign.getState().sleep) {
      const { roverDistance, horizontalToRover } = useFlightHud.getState()
      useCampaign.getState().wake(roverDistance, horizontalToRover)
    } else setOpen(false)
  })

  if (sleeping) {
    const speed = Math.round(sleeping.seconds / sleepPlaySeconds(sleeping.seconds, sleeping.goal))
    const fitting = sleeping.goal === 'install' ? upgradeById(sleeping.upgradeId ?? '') : undefined
    const progress = sleeping.seconds > 0 ? Math.min(1, sleeping.elapsed / sleeping.seconds) : 1
    const spot = anchor.current
    const wake = () => useCampaign.getState().wake(hud.roverDistance, hud.horizontalToRover)
    const wakeButton = (
      <button
        type="button"
        className={spot ? 'sleep-wake anchored' : 'sleep-wake'}
        style={spot ? { top: spot.top, height: Math.max(spot.height, 34) } : undefined}
        onMouseDown={keepFlightKeys}
        onClick={wake}
      >
        {fitting ? 'Skip' : 'Wake'}
      </button>
    )
    return (
      // Keep the panel as tall as it was, so the Wake button can sit where the clicked button did.
      <div className="sleep" ref={panel} style={spot ? { minHeight: spot.top + Math.max(spot.height, 34) } : undefined}>
        <div className={fitting ? 'sleep-running installing' : 'sleep-running'} role="status">
          <span className={fitting ? 'install-icon' : 'sleep-icon'} aria-hidden="true" />
          <span>{fitting ? `Fitting ${fitting.name}` : 'Sleeping'}</span>
          <span className="sleep-time">×{speed.toLocaleString()}</span>
          {spot ? null : wakeButton}
          {fitting ? (
            <span className="install-bar" aria-hidden="true">
              <span style={{ width: `${progress * 100}%` }} />
            </span>
          ) : null}
        </div>
        {spot ? wakeButton : null}
      </div>
    )
  }

  if (!parked) return null

  const store = useCampaign.getState()
  const pick = (run: () => void) => (event: MouseEvent<HTMLElement>) => {
    const box = panel.current?.getBoundingClientRect()
    const button = event.currentTarget.getBoundingClientRect()
    anchor.current = box ? { top: button.top - box.top, height: button.height } : null
    run()
    setOpen(false)
  }
  const options: Option[] = []
  if (!full) {
    options.push({
      key: 'charge',
      // No time estimate: the panel's output swings with the sun, so it just sleeps until the pack is full.
      label: 'Until fully charged',
      time: '',
      run: () => store.startSleep('charge', hud.roverDistance),
    })
  }
  // Only offered in the evening and at night: by day "morning" would mean tomorrow.
  const sunrise = eveningOrNight(now) ? sunriseWakeSeconds(now) : null
  if (sunrise != null) {
    options.push({
      key: 'sunrise',
      label: 'Until morning',
      time: `${formatDuration(sunrise)} · ${formatLocalTime(clockAt(now + sunrise, timeTuning))}`,
      run: () => store.startSleep('sunrise', hud.roverDistance),
    })
  }
  const remaining = sendingCount > 0 ? sendRemainingSeconds(store.live, hud.roverDistance) : null
  if (remaining != null && remaining > 0) {
    options.push({
      key: 'send',
      label: sendingCount > 1 ? `Until ${sendingCount} images are sent` : 'Until the image is sent',
      time: formatDuration(remaining),
      run: () => store.startSleep('send', hud.roverDistance),
    })
  }
  const live = store.live
  const park = roverNextPark(live.rover, now, departureReady(live.rover.stop, live.missions, now))
  if (park != null) {
    options.push({
      key: 'parked',
      label: park.arrives ? `Until Percy parks at ${roverStopName(park.stop)}` : 'Until Percy parks',
      time: formatDuration(park.seconds),
      run: () => store.startSleep('parked', hud.roverDistance),
    })
  }
  const analysis = analysisEtaSeconds(live)
  if (analysis != null) {
    options.push({
      key: 'analysis',
      label: 'Until the analysis is done',
      time: formatDuration(analysis),
      run: () => store.startSleep('analysis', hud.roverDistance),
    })
  }

  const step = campaignTuning.sleepStepSeconds
  const maxSeconds = timeTuning.solSeconds
  // The slider counts steps; the last one is a whole sol, which is not a whole number of steps.
  const steps = Math.ceil(maxSeconds / step)
  const amount = Math.min(seconds, maxSeconds)
  const wake = formatLocalTime(clockAt(now + amount, timeTuning))
  const amountLabel = amount >= maxSeconds ? '1 sol' : formatDuration(amount)

  return (
    <div className="sleep" ref={panel}>
      <button
        type="button"
        className={open ? 'sleep-toggle open' : 'sleep-toggle'}
        aria-expanded={open}
        onMouseDown={keepFlightKeys}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="sleep-icon" aria-hidden="true" />
        Sleep
        <span className="sleep-caret" aria-hidden="true" />
      </button>
      {open ? (
        <ul className="sleep-options">
          {options.map((option) => (
            <li key={option.key}>
              <button type="button" onMouseDown={keepFlightKeys} onClick={pick(option.run)}>
                <span>{option.label}</span>
                <span className="sleep-time">{option.time}</span>
              </button>
            </li>
          ))}
          <li className="sleep-custom">
            <label className="sleep-slider">
              <span className="sleep-slider-head">
                <span>Sleep for</span>
                <span className="sleep-time">
                  {amountLabel} · wake {wake}
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={steps}
                step={1}
                value={Math.ceil(amount / step)}
                aria-label="Sleep time, up to one sol"
                onChange={(event) => setSeconds(Math.min(Number(event.currentTarget.value) * step, maxSeconds))}
                // Arrow keys and Space fly the craft; give focus back once the slider is let go.
                onPointerUp={(event) => event.currentTarget.blur()}
              />
            </label>
            <button
              type="button"
              className="sleep-go"
              onMouseDown={keepFlightKeys}
              onClick={pick(() => store.startSleep('time', hud.roverDistance, amount))}
            >
              Sleep
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  )
}

/** After the drive window closes (16:00) or with the sun down: when "until morning" makes sense. */
function eveningOrNight(now: number): boolean {
  return sunAt(now, timeTuning).elevation <= 0 || clockAt(now, timeTuning).hour >= campaignTuning.eveningHour
}

/** A soft dusk over the view while a sleep plays, so the fast-forward reads as time passing. */
export function SleepVeil() {
  // Not for an install: the arm's work is the thing to watch.
  const sleeping = useCampaign((state) => state.sleep != null && state.sleep.goal !== 'install')
  return sleeping ? <div className="sleep-veil" aria-hidden="true" /> : null
}

/** Whether a sleep plays the time-lapse view: long enough to watch, and not an install (the arm is the show). */
function timeLapseWanted(sleep: SleepRun | null): boolean {
  if (!sleep || sleep.goal === 'install') return false
  return sleepPlaySeconds(sleep.seconds, sleep.goal) >= timeLapseTuning.minPlaySeconds
}

/**
 * The sleep time-lapse camera, mounted inside the flight scene. While a sleep
 * plays it takes a high three-quarter view framing Percy (and Ginny near it) and
 * circles slowly, so the sun crossing and Percy's drive are seen; at wake it eases
 * back into the normal view.
 *
 * The rig mounts only when a sleep starts, so its frame callback subscribes after
 * the flight scene's and runs after it: it blends from the camera the flight scene
 * placed this frame to the time-lapse pose. Unmounted, the flight scene's own
 * camera follow carries on from where the blend left it.
 */
export function SleepTimeLapse() {
  const active = useCampaign((state) => timeLapseWanted(state.sleep))
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    if (active) setMounted(true)
  }, [active])
  return mounted || active ? <TimeLapseRig active={active} onDone={() => setMounted(false)} /> : null
}

const lapsePosition = new Vector3()
const lapseLook = new Vector3()
const lapseQuat = new Quaternion()
const lapseMatrix = new Matrix4()
const up = new Vector3(0, 1, 0)

function TimeLapseRig({ active, onDone }: { active: boolean; onDone: () => void }) {
  const camera = useThree((state) => state.camera)
  const rig = useRef({ weight: 0, ready: false, azimuth: 0, distance: 0, x: 0, z: 0, finished: false })

  useFrame((_, frameDt) => {
    const r = rig.current
    if (active) r.finished = false
    if (r.finished) return
    const dt = Math.min(Math.max(frameDt, 0), 0.1)
    const t = timeLapseTuning
    r.weight = active ? Math.min(1, r.weight + dt / t.easeInSeconds) : Math.max(0, r.weight - dt / t.easeOutSeconds)
    if ((!active && r.weight <= 0) || cameraDetached()) {
      if (!active) {
        r.finished = true
        onDone()
      }
      return
    }

    // Frame Percy, and Ginny with it while she is close.
    const pose = roverPose(useCampaign.getState().live.rover)
    const { craftX, craftZ } = useFlightHud.getState()
    const span = Math.hypot(craftX - pose.x, craftZ - pose.z)
    const share = 0.5 * (1 - MathUtils.smoothstep(span, t.frameNear, t.frameFar))
    const fx = pose.x + (craftX - pose.x) * share
    const fz = pose.z + (craftZ - pose.z) * share
    const distance = Math.min(t.maxDistance, t.baseDistance + t.spanDistance * span * share * 2)
    if (!r.ready) {
      r.ready = true
      r.x = fx
      r.z = fz
      r.distance = distance
      // Start behind the current view, so the pull-out reads as one move.
      r.azimuth = Math.atan2(camera.position.x - fx, camera.position.z - fz)
    } else {
      const keep = 1 - Math.exp(-dt * t.follow)
      r.x += (fx - r.x) * keep
      r.z += (fz - r.z) * keep
      r.distance += (distance - r.distance) * keep
    }
    r.azimuth += t.orbitRate * dt

    lapseLook.set(r.x, terrainHeight(r.x, r.z, terrainTuning) + t.lookHeight, r.z)
    const flat = Math.cos(t.elevation) * r.distance
    lapsePosition.set(
      lapseLook.x + Math.sin(r.azimuth) * flat,
      lapseLook.y + Math.sin(t.elevation) * r.distance,
      lapseLook.z + Math.cos(r.azimuth) * flat,
    )
    const floor = terrainHeight(lapsePosition.x, lapsePosition.z, terrainTuning) + t.clearance
    if (lapsePosition.y < floor) lapsePosition.y = floor
    lapseMatrix.lookAt(lapsePosition, lapseLook, up)
    lapseQuat.setFromRotationMatrix(lapseMatrix)

    const w = MathUtils.smootherstep(r.weight, 0, 1)
    camera.position.lerp(lapsePosition, w)
    camera.quaternion.slerp(lapseQuat, w)
    camera.updateMatrixWorld()
  })

  return null
}
