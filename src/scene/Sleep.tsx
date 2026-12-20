import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { timeLapseTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { SleepRun } from '../game/campaign.ts'
import { roverPose } from '../game/rover.ts'
import { sleepOffers, type SleepOffer } from '../game/sleep.ts'
import { terrainHeight } from '../game/terrain.ts'
import { upgradeById } from '../game/upgrades.ts'
import { clockAt, formatLocalTime } from '../game/time.ts'
import { sleepPlaySeconds, useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { useEscapeLayer } from './escape.ts'
import { cameraDetached } from './freeFly.ts'
import { keepFlightKeys } from './ui.ts'
import { useMenu } from './menu.ts'
import { useWorkshop } from './workshop.ts'

/**
 * The sleep prompt, top middle. The clock already runs fast awake, so there is no
 * sleep button: the prompt appears only when waiting would be long or there is
 * nothing to do (src/game/sleep.ts sleepOffers): at night, while a charge or a send
 * has a while to go, or while Ginny waits on Percy with no mission to fly. Z or a
 * click takes the first offer. While a sleep plays it shows how fast, and Wake
 * (Z or Escape) stops it where it is. An install shows only its progress.
 */
export function SleepPrompt() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const sleeping = useCampaign((state) => state.sleep)
  const workshop = useWorkshop((state) => state.open)
  const menu = useMenu((state) => state.page != null)
  const parked = hud.grounded && !hud.crashed && hud.rotor <= 0
  // Offers move slowly; work them out once a game minute, not every frame.
  const minute = Math.floor(live.absSeconds / 60)
  const craftX = Math.round(hud.craftX)
  const craftZ = Math.round(hud.craftZ)
  const distance = Math.round(hud.roverDistance * 2) / 2
  const asleep = sleeping != null
  const onPad = hud.onPad
  const { outbound, analyses, missions, owned } = live
  const offers = useMemo(
    () =>
      parked && !asleep && minute >= 0
        ? sleepOffers(
            { ...useCampaign.getState().live, outbound, analyses, missions, owned },
            { roverDistance: distance, onPad, craft: { x: craftX, z: craftZ } },
          )
        : [],
    [parked, asleep, minute, distance, onPad, craftX, craftZ, outbound, analyses, missions, owned],
  )
  const shown = workshop || menu ? [] : offers.slice(0, 2)
  const first = shown[0]

  const wake = () => {
    const { roverDistance, onPad } = useFlightHud.getState()
    useCampaign.getState().wake(roverDistance, onPad)
  }
  useEscapeLayer(sleeping != null && sleeping.goal !== 'install', wake)

  // Z: take the first offer, or wake.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyZ' || event.repeat || isTyping(event)) return
      const state = useCampaign.getState()
      if (state.sleep) {
        if (state.sleep.goal !== 'install') wake()
        return
      }
      if (first) state.startSleep(first.goal, useFlightHud.getState().roverDistance, useFlightHud.getState().onPad)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [first])

  if (sleeping?.goal === 'install') {
    // An install runs at the normal clock: just say what is going on and how far along it is.
    const fitting = upgradeById(sleeping.upgradeId ?? '')
    const progress = sleeping.seconds > 0 ? Math.min(1, sleeping.elapsed / sleeping.seconds) : 1
    return (
      <div className="sleep-prompt installing" role="status">
        <span className="install-icon" aria-hidden="true" />
        <span className="sleep-prompt-text">{sleeping.repair ? 'Repairing the legs' : `Fitting ${fitting?.name ?? 'the upgrade'}`}</span>
        <span className="install-bar" aria-hidden="true">
          <span style={{ width: `${progress * 100}%` }} />
        </span>
      </div>
    )
  }

  if (sleeping) {
    const speed = Math.round(sleeping.seconds / sleepPlaySeconds(sleeping.seconds, sleeping.goal))
    return (
      <div className="sleep-prompt running" role="status">
        <span className="sleep-icon" aria-hidden="true" />
        <span className="sleep-prompt-text">Sleeping</span>
        <span className="sleep-time">×{speed.toLocaleString()}</span>
        <button type="button" className="sleep-prompt-go" onMouseDown={keepFlightKeys} onClick={wake}>
          Wake <kbd>Z</kbd>
        </button>
      </div>
    )
  }

  if (!first) return null
  const start = (offer: SleepOffer) => () => useCampaign.getState().startSleep(offer.goal, hud.roverDistance, hud.onPad)
  return (
    <div className="sleep-prompt" role="status" key={first.goal}>
      {first.reason ? <span className="sleep-prompt-text">{first.reason}</span> : null}
      {shown.map((offer, index) => (
        <button
          key={offer.goal}
          type="button"
          className={index === 0 ? 'sleep-prompt-go' : 'sleep-prompt-go secondary'}
          onMouseDown={keepFlightKeys}
          onClick={start(offer)}
          title={offer.goal === 'sunrise' ? `Wake ${formatLocalTime(clockAt(live.absSeconds + offer.gameSeconds, timeTuning))}` : undefined}
        >
          {offer.action}
          {index === 0 ? <kbd>Z</kbd> : null}
        </button>
      ))}
    </div>
  )
}

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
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
