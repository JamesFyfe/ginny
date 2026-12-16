import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import { cleanTiming } from '../config/rover.ts'
import { soundTuning } from '../config/sound.ts'
import { terrainTuning } from '../config/tuning.ts'
import { play, secondsSinceShot, setWorldMix, silenceWorld } from '../audio/engine.ts'
import { armMix, batteryAlert, distanceGain, landingStrength, mastMix, roverHumLevel, rotorMix, windMix } from '../audio/mix.ts'
import type { FlightState } from '../game/flight.ts'
import { batteryFraction } from '../game/power.ts'
import { roverPose } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { powerConfigFor } from '../game/upgrades.ts'
import { clamp } from '../game/vec.ts'
import { windAt, windHeightFactor } from '../game/wind.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { cleaningElapsed, installing, roverLive } from './roverRig.ts'

type Memory = {
  ready: boolean
  x: number
  y: number
  z: number
  airborne: boolean
  crashed: boolean
  apart: boolean
  vy: number
  absSeconds: number
  insight: number
  owned: number
  noticeId: number
  battery: number
  roverDistance: number
  roverMoving: number
  warningIn: number
  cameraMode: string
  controlMode: string
  /** Seconds to Percy's next idle tick. */
  roverTickIn: number
  roverWatching: boolean
}

/**
 * Reads the flight and campaign each frame and drives the audio engine:
 * continuous rotor, wind and rover levels, plus one-shots when something happens.
 * Renders nothing.
 */
export function Soundscape({ flight }: { flight: RefObject<FlightState> }) {
  const camera = useThree((state) => state.camera)
  const memory = useRef<Memory>({
    ready: false,
    x: 0,
    y: 0,
    z: 0,
    airborne: false,
    crashed: false,
    apart: false,
    vy: 0,
    absSeconds: 0,
    insight: 0,
    owned: 0,
    noticeId: 0,
    battery: 1,
    roverDistance: 0,
    roverMoving: 0,
    warningIn: 0,
    cameraMode: 'chase',
    controlMode: 'assisted',
    roverTickIn: 3,
    roverWatching: false,
  })

  useEffect(() => () => silenceWorld(), [])

  useFrame((_, dt) => {
    const state = flight.current
    const live = useCampaign.getState().live
    const hud = useFlightHud.getState()
    // Paused, the world holds its breath; it picks up where it was on resume.
    if (hud.paused) {
      silenceWorld()
      return
    }
    const m = memory.current
    const battery = batteryFraction(live.batteryWh, powerConfigFor(live.owned))
    const step = clamp(dt, 0, 0.1)
    // Asleep, the fast-forward is silent: no wind swells, rover noise or notice beeps.
    // Insight stays unread, so a delivery made overnight still chimes on waking.
    const run = useCampaign.getState().sleep
    if (run && run.goal !== 'install') {
      silenceWorld()
      m.absSeconds = live.absSeconds
      m.noticeId = live.noticeId
      m.battery = battery
      m.roverDistance = live.rover.distance
      m.roverMoving = 0
      m.owned = live.owned.length
      m.ready = false
      return
    }

    // Continuous voices.
    const at = camera.position
    const craftDistance = Math.hypot(at.x - state.position.x, at.y - state.position.y, at.z - state.position.z)
    const rotorSpeed = state.crashed ? 0 : state.rotorSpeed
    // Power goes with the cube of rotor speed; spooling up toward a higher collective works harder.
    const load = rotorSpeed ** 3 + Math.max(0, state.collective - rotorSpeed) * 2
    const ground = terrainHeight(state.position.x, state.position.z, terrainTuning)
    const wind = windAt(live.absSeconds)

    const roverStep = live.rover.distance - m.roverDistance
    // The campaign moves Percy in small steps; hold the sound briefly so it does not flicker.
    if (m.ready && roverStep > 0 && roverStep < 1) m.roverMoving = 0.5
    else m.roverMoving = Math.max(0, m.roverMoving - step)
    const rover = roverPose(live.rover)
    const roverGround = terrainHeight(rover.x, rover.z, terrainTuning)
    const roverListener = Math.hypot(at.x - rover.x, at.y - roverGround - 1, at.z - rover.z)
    const roverNear = distanceGain(roverListener, soundTuning.rover.refDistance)
    const cleaning = cleaningElapsed()
    const puffing = cleaning != null && cleaning >= cleanTiming.blowStart && cleaning < cleanTiming.blowEnd
    // Fitting an upgrade, the laser and welder hiss softly in bursts.
    const fitting = installing()
    const hissing = fitting != null && fitting.progress < 0.85 && Math.sin(performance.now() / 180) > 0.2

    setWorldMix({
      rotor: rotorMix(rotorSpeed, load, craftDistance),
      wind: windMix(wind.speed, windHeightFactor(Math.max(0, state.position.y - ground))),
      drive: m.roverMoving > 0 ? soundTuning.rover.drive * roverNear : 0,
      arm: armMix(roverLive.armSpeed, roverListener),
      puff: puffing ? soundTuning.rover.puff * roverNear : hissing ? soundTuning.rover.puff * 0.35 * roverNear : 0,
      mast: mastMix(roverLive.mastSpeed, roverListener),
      roverHum: roverHumLevel(roverListener),
    })

    // Percy sounds alive: a relay ticks over now and then, and it chirps when it spots Ginny.
    const rt = soundTuning.rover
    if (roverListener < rt.tickRange) {
      m.roverTickIn -= step
      if (m.roverTickIn <= 0) {
        play('roverTick', roverNear)
        m.roverTickIn = rt.tickSeconds.min + Math.random() * (rt.tickSeconds.max - rt.tickSeconds.min)
      }
    }
    if (roverLive.mastWatching && !m.roverWatching && m.ready) play('roverChirp', roverNear)
    m.roverWatching = roverLive.mastWatching

    // A restart moves the craft in one frame and rewinds the campaign; take it as the new baseline.
    const jumped =
      Math.hypot(state.position.x - m.x, state.position.y - m.y, state.position.z - m.z) > 5 ||
      live.absSeconds < m.absSeconds
    if (m.ready && !jumped) events(m, state, live, hud, battery, step)
    else if (live.insight > m.insight) play('delivered')

    m.ready = true
    m.x = state.position.x
    m.y = state.position.y
    m.z = state.position.z
    m.airborne = state.airborne
    m.crashed = state.crashed
    m.apart = state.damage.apart
    m.vy = state.velocity.y
    m.absSeconds = live.absSeconds
    m.insight = live.insight
    m.owned = live.owned.length
    m.noticeId = live.noticeId
    m.battery = battery
    m.roverDistance = live.rover.distance
    m.cameraMode = hud.cameraMode
    m.controlMode = hud.controlMode
  })

  return null
}

function events(
  m: Memory,
  state: FlightState,
  live: ReturnType<typeof useCampaign.getState>['live'],
  hud: ReturnType<typeof useFlightHud.getState>,
  battery: number,
  dt: number,
) {
  if (!m.crashed && state.crashed) play(state.damage.apart ? 'breakup' : 'crash')
  else if (m.crashed && !m.apart && state.damage.apart) play('breakup')
  else if (m.airborne && !state.airborne && !state.crashed) {
    const strength = landingStrength(m.vy)
    if (strength > 0) play('landing', strength)
  }

  if (live.absSeconds - m.absSeconds > soundTuning.sleepJumpSeconds) play('sleep')
  if (live.insight > m.insight) play('delivered')
  if (live.owned.length > m.owned) play('install')

  const alert = batteryAlert(m.battery, battery)
  if (battery <= 1e-4 && m.battery > 1e-4) play('batteryDead')
  else if (alert === 0) play('batteryLow')
  else if (alert > 0) play('batteryCritical')

  if (hud.cameraMode !== m.cameraMode || hud.controlMode !== m.controlMode) play('toggle')

  // Coming in too fast near the ground: a steady beep until it eases.
  if (state.airborne && !state.crashed && hud.sinkWarning) {
    m.warningIn -= dt
    if (m.warningIn <= 0) {
      play('warning')
      m.warningIn = soundTuning.warningInterval
    }
  } else {
    m.warningIn = 0
  }

  // Last, so a notice stays quiet behind the sound that caused it.
  if (live.noticeId !== m.noticeId && live.notice && secondsSinceShot() > 0.3) play('notice')
}
