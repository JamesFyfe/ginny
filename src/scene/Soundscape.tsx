import { boosting } from '../game/boost.ts'
import { impactSite, sinceImpact, thumpDelay } from '../game/meteorite.ts'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import { cleanTiming } from '../config/rover.ts'
import { mapLayout } from '../config/map.ts'
import { musicTuning, type Mood } from '../config/music.ts'
import { soundTuning } from '../config/sound.ts'
import { timeTuning } from '../config/time.ts'
import { landingTuning } from '../config/landing.ts'
import { terrainTuning } from '../config/tuning.ts'
import { play, secondsSinceShot, setMusicScene, setWorldMix, silenceWorld } from '../audio/engine.ts'
import { stormMix, armMix, batteryAlert, devilMix, distanceGain, gustEnvelope, gustGap, landingStrength, mastMix, rotorMix, toneMix, winchMix, windMix, windStrength } from '../audio/mix.ts'
import { moodAt, motionLevel } from '../audio/score.ts'
import type { FlightState } from '../game/flight.ts'
import { batteryFraction } from '../game/power.ts'
import { roverPose } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { sunAt } from '../game/time.ts'
import { toneAt, toneHeard, toneKnown, tonePulse } from '../game/tone.ts'
import { powerConfigFor } from '../game/upgrades.ts'
import { clamp } from '../game/vec.ts'
import { currentStorm, pressingStorm } from '../game/campaign.ts'
import { stormTuning } from '../config/storm.ts'
import { devilAirAt, devilDistance, dustDevilAt } from '../game/dustDevil.ts'
import { gustAt, gustWind } from '../game/gusts.ts'
import { windAt, windHeightFactor } from '../game/wind.ts'
import { useCampaign } from '../state/campaign.ts'
import { useLoading } from '../state/loading.ts'
import { airAt } from '../game/storm.ts'
import { takeKnock, winchLive } from './winch.ts'
import { useFlightHud } from './hud.ts'
import { rumble } from './rumble.ts'
import { landingLive, landingOn, useLanding } from './landing.ts'
import { armJobKind, cleaningElapsed, installing, roverLive } from './roverRig.ts'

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
  /** The storm warning was up. */
  storm: boolean
  battery: number
  roverDistance: number
  roverMoving: number
  warningIn: number
  cameraMode: string
  controlMode: string
  /** Seconds to Percy's next idle tick. */
  roverTickIn: number
  roverWatching: boolean
  /** Seconds to the next gust, and the one under way (-1 for none). */
  gustIn: number
  gustAt: number
  gustLength: number
  /** Welder: on or off, and seconds until it switches. */
  welding: boolean
  weldIn: number
  /** The music's mood, the one waiting to take over, and how long it has waited. */
  mood: Mood | null
  nextMood: Mood | null
  moodHeld: number
  /** The tone's beat, real seconds, and how long Ginny has sat still with it. */
  toneAt: number
  toneParked: number
  /** Pieces of winch cargo standing on the ground. */
  standing: number
  /** Real seconds since the meteorite hit, last frame; null with none on its way. */
  impact: number | null
  boosting: boolean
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
    storm: false,
    battery: 1,
    roverDistance: 0,
    roverMoving: 0,
    warningIn: 0,
    cameraMode: 'chase',
    controlMode: 'assisted',
    roverTickIn: 3,
    roverWatching: false,
    gustIn: 6 + Math.random() * 10,
    gustAt: -1,
    gustLength: 4,
    welding: false,
    weldIn: 0.5,
    mood: null,
    nextMood: null,
    moodHeld: 0,
    toneAt: 0,
    toneParked: 0,
    standing: 0,
    impact: null,
    boosting: false,
  })

  useEffect(
    () => () => {
      silenceWorld()
      setMusicScene({ mood: null, motion: 0, level: 0, muffled: false })
    },
    [],
  )

  useFrame((_, dt) => {
    // Behind the loading screen the scene is already drawn, but there is nothing to see yet, so nothing is heard.
    if (!useLoading.getState().open) return
    const state = flight.current
    const live = useCampaign.getState().live
    const hud = useFlightHud.getState()
    // Paused, the world holds its breath; it picks up where it was on resume.
    // The music plays on behind the menu, muffled, so its slider can be heard.
    const m = memory.current
    // The opening scene has only its own sounds (Landing.tsx) until the skycrane has gone. The wind comes in then, and the music under Ginny's part of it, which the video does not hold (landingVideo.ts).
    const opening = landingOn()
    if (opening && (useLanding.getState().phase === 'waiting' || landingLive.time < landingTuning.mastFrom)) return
    if (hud.paused) {
      silenceWorld()
      setMusicScene({ mood: m.mood ?? 'lake', motion: 0, level: musicTuning.paused.level, muffled: true })
      return
    }
    const battery = batteryFraction(live.batteryWh, powerConfigFor(live.owned))
    const step = clamp(dt, 0, 0.1)
    // Asleep, the fast-forward is silent: no wind swells, rover noise or notice beeps.
    // Insight stays unread, so a delivery made overnight still chimes on waking.
    const run = useCampaign.getState().sleep
    if (run && run.goal !== 'install') {
      silenceWorld()
      setMusicScene({ mood: null, motion: 0, level: 0, muffled: false })
      // Waking starts a new piece for wherever and whenever it is.
      m.mood = null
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
    const load = rotorSpeed ** 3 + Math.max(0, state.collective - rotorSpeed) * 2 + (hud.boost?.state.level ?? 0) * 1.5
    const ground = terrainHeight(state.position.x, state.position.z, terrainTuning)
    const storm = currentStorm(live)
    const blast = gustAt(live.absSeconds, storm, devilAirAt(live.missions, live.absSeconds, state.position))
    const wind = gustWind(windAt(live.absSeconds), blast)

    const roverStep = live.rover.distance - m.roverDistance
    // The campaign moves Percy in small steps; hold the sound briefly so it does not flicker.
    if (m.ready && roverStep > 0 && roverStep < 1) m.roverMoving = soundTuning.rover.driveHold
    else m.roverMoving = Math.max(0, m.roverMoving - step)
    const rover = roverPose(live.rover)
    const roverGround = terrainHeight(rover.x, rover.z, terrainTuning)
    const roverListener = Math.hypot(at.x - rover.x, at.y - roverGround - 1, at.z - rover.z)
    const roverNear = distanceGain(roverListener, soundTuning.rover.refDistance)
    const cleaning = cleaningElapsed()
    const puffing = armJobKind() === 'clean' && cleaning != null && cleaning >= cleanTiming.blowStart && cleaning < cleanTiming.blowEnd
    // Fitting an upgrade, the welder crackles in irregular bursts.
    const fitting = installing()
    const rt = soundTuning.rover
    m.weldIn -= step
    if (m.weldIn <= 0) {
      m.welding = !m.welding
      const span = m.welding ? rt.weldOn : rt.weldOff
      m.weldIn = span.min + Math.random() * (span.max - span.min)
    }
    const welding = fitting != null && !fitting.software && !fitting.waiting && fitting.progress < 0.85 && m.welding

    // The meteorite: the thump comes as long after the flash as sound takes to get here.
    const impact = sinceImpact(live)
    if (impact != null && m.impact != null) {
      const metres = Math.hypot(at.x - impactSite.x, at.z - impactSite.z)
      const heard = thumpDelay(metres)
      if (m.impact < heard && impact >= heard && impact < heard + 1) {
        const strength = clamp(900 / Math.max(metres, 1), 0.25, 1)
        play('impact', strength)
        rumble('impact', strength)
      }
    }
    m.impact = impact
    const boostOn = hud.boost != null && boosting(hud.boost.state)
    if (boostOn && !m.boosting) {
      play('boost')
      rumble('boost')
    }
    m.boosting = boostOn

    // Wind comes in occasional gusts rather than a steady bed.
    const windFelt = windStrength(wind.speed, windHeightFactor(Math.max(0, state.position.y - ground)))
    if (m.gustAt >= 0) {
      m.gustAt += step
      if (m.gustAt >= m.gustLength) {
        m.gustAt = -1
        m.gustIn = gustGap(windFelt, Math.random())
      }
    } else {
      m.gustIn -= step
      if (m.gustIn <= 0) {
        m.gustAt = 0
        m.gustLength = soundTuning.wind.gustSeconds.min + Math.random() * (soundTuning.wind.gustSeconds.max - soundTuning.wind.gustSeconds.min)
      }
    }
    // The big gusts that shove Ginny are heard as they come.
    const gust = Math.max(m.gustAt >= 0 ? gustEnvelope(m.gustAt, m.gustLength) : 0, clamp(blast?.strength ?? 0, 0, 1))

    // The roar rises as the front closes in, before the wind does, and fades as the storm moves off.
    const nearness = storm ? Math.max(storm.strength, 0.35 * storm.haze, storm.age < stormTuning.leadSeconds ? 0.35 * (storm.age / stormTuning.leadSeconds) ** 3 : 0) : 0
    const swell = storm ? (airAt(live.absSeconds, storm).speed - stormTuning.speed) / stormTuning.gustSpeed : 0

    // The dust devil roars, from the side of the view it is on.
    const devil = dustDevilAt(live.missions, live.absSeconds)
    const [rightX, , rightZ] = camera.matrixWorld.elements
    const devilRight = devil ? ((devil.x - at.x) * rightX + (devil.z - at.z) * rightZ) / Math.max(1, Math.hypot(devil.x - at.x, devil.z - at.z)) : 0

    // The tone on the radio, once Percy has found it: louder with the view on it, drowned by the rotors.
    m.toneAt += step
    m.toneParked = rotorSpeed > 0 ? 0 : m.toneParked + step
    const field = toneAt(state.position.x, state.position.z)
    const heard = toneKnown(live.finds) && !state.crashed ? toneHeard(field, rotorSpeed, hud.cameraHeadingDeg) : 0

    setWorldMix({
      rotor: rotorMix(rotorSpeed, load, craftDistance),
      wind: stormMix(windMix(windFelt, gust), nearness, storm?.phase === 'overhead' ? swell : 0),
      devil: devil ? devilMix(devilDistance(devil, at), devil.strength, devilRight) : devilMix(Infinity, 0, 0),
      drive: m.roverMoving > 0 || (opening && landingLive.driving) ? rt.drive * roverNear : 0,
      arm: armMix(Math.max(roverLive.armSpeed, roverLive.padSpeed, opening ? landingLive.servo : 0), roverListener),
      puff: puffing ? rt.puff * roverNear : 0,
      weld: welding ? rt.weld * roverNear : 0,
      mast: mastMix(roverLive.mastSpeed, roverListener),
      winch: winchMix(winchLive.load?.rate ?? 0, winchLive.cargo != null, craftDistance),
      tone: toneMix(heard, field.strength, field.bearing - hud.cameraHeadingDeg, tonePulse(m.toneAt), m.toneParked),
    })

    // The load knocking on the ground or a wall, and the click of the hook letting go or catching.
    const knock = takeKnock()
    const { knockFrom, knockFull } = soundTuning.winch
    if (knock > knockFrom) play('landing', 0.5 * clamp(knock / knockFull, 0, 1) * distanceGain(craftDistance, soundTuning.winch.refDistance))
    const standing = live.placed?.length ?? 0
    if (m.ready && standing !== m.standing) play('roverTick', 1)
    m.standing = standing

    // Music follows the place, once Ginny has been there a few seconds.
    const place = moodAt(state.position, ground, sunAt(live.absSeconds, timeTuning).elevation, mapLayout)
    m.moodHeld = place === m.nextMood ? m.moodHeld + step : 0
    m.nextMood = place
    if (!m.mood || m.moodHeld >= musicTuning.moodDwell) m.mood = place
    setMusicScene({
      mood: opening && landingLive.time < landingTuning.deploy ? null : m.mood,
      motion: motionLevel(Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z), state.airborne && !state.crashed),
      level: state.crashed ? musicTuning.crashed : 1,
      muffled: false,
    })

    // Percy sounds alive: a relay ticks over now and then, and it chirps when it spots Ginny.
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
    else {
      if (live.insight > m.insight) play('delivered')
      // A storm warning is what woke her.
      if (!m.storm && pressingStorm(live)) play('storm')
    }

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
    m.storm = pressingStorm(live) != null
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
  if (!m.crashed && state.crashed) {
    play(state.damage.apart ? 'breakup' : 'crash')
    rumble('crash')
  }
  else if (m.crashed && !m.apart && state.damage.apart) play('breakup')
  else if (m.airborne && !state.airborne && !state.crashed) {
    const strength = landingStrength(m.vy)
    if (strength > 0) {
      play('landing', strength)
      rumble('landing', strength)
    }
  }

  if (live.absSeconds - m.absSeconds > soundTuning.sleepJumpSeconds) play('sleep')
  if (!m.storm && pressingStorm(live)) play('storm')
  if (live.insight > m.insight) play('delivered')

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
  if (live.noticeId !== m.noticeId && live.notice && !live.logOnly && secondsSinceShot() > 0.3) play('notice')
}
