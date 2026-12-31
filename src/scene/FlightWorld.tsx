import { roverRange } from '../game/roverRange.ts'
import { useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { WebGPURenderer } from 'three/webgpu'
import { Color, PerspectiveCamera, Quaternion, Vector3, type Camera, type Group } from 'three'
import { rockArea, rockAssets } from '../config/rocks.ts'
import { siteRocks } from '../config/sites.ts'
import { campaignTuning, missionTuning } from '../config/campaign.ts'
import { cleanTiming, roverArmTuning, roverPadTuning } from '../config/rover.ts'
import { stormLook } from '../config/storm.ts'
import { timeTuning } from '../config/time.ts'
import { rockKeepOuts } from '../config/keepOuts.ts'
import { boundaryTuning, playArea } from '../config/playArea.ts'
import {
  cameraTuning,
  presentation,
  roverPlacement,
  terrainTuning,
  type FlightViewConfig,
} from '../config/tuning.ts'
import {
  advanceFlight,
  createFlightState,
  flightFixedDt,
  flightPowerWatts,
  flightReadout,
  rotorsTurning,
  zeroFlightInput,
  type ControlMode,
  type FlightConfig,
  type FlightState,
} from '../game/flight.ts'
import { framing, missionById, missions, type CameraView, type ShotDef, type ShutterContext } from '../game/mission.ts'
import { canCollect } from '../game/lab.ts'
import { chaseLook, gimbalToward, heldPitch, onboardLook } from '../game/chaseLook.ts'
import { chargeLinkProgress, currentStorm, landOnPadHint, shutterHit, waitingForGinny, wantsReading, wantsSample } from '../game/campaign.ts'
import { initialPadDeploy, initialPadHold, padHoldsRover, padOpen, padReturning, padUnlocked, stepPadDeploy, stepPadHold, type PadDeploy, type PadHold } from '../game/padDeploy.ts'
import { autoLandInput, crossingHeight, noAutoLand, stepAutoLand, type AutoLand } from '../game/autoLand.ts'
import { askRescue, createRescue, padMayClose, rescueSpawn, stepRescue, type Rescue, type RescueWorld } from '../game/unstick.ts'
import { unstickText } from '../config/unstick.ts'
import { onRoverPad, overRoverPad, padCentre, padDistance, yawOnPad, type RoverBody } from '../game/roverPad.ts'
import { airNow, gustNow } from './air.ts'
import { startSampleArm } from './sampleArm.ts'
import { showPickup } from './pickup.ts'
import { createWorldObstacles, type ObstacleIndex } from '../game/obstacles.ts'
import { outsideWorld, worldEdgeDistance } from '../game/playArea.ts'
import { axesFromQuat } from '../game/quat.ts'
import { withPush } from '../game/updraft.ts'
import { boosting, coldBoost, stepBoost, withBoost, type BoostState } from '../game/boost.ts'
import { sinceImpact } from '../game/meteorite.ts'
import type { WinchLoad } from '../game/winchLoad.ts'
import { terrainHeight, createTerrain, type TerrainSampler } from '../game/terrain.ts'
import { insideVent, keepInVent, ventAlong, ventFailAt, ventFloor, ventGround } from '../game/vent.ts'
import { endingTuning } from '../config/ending.ts'
import { boostSecondsFor, flightConfigFor, maxZoomFor, percyChargeFor, powerFor, windScaleFor } from '../game/upgrades.ts'
import { clampZoom, heldZoom, wheelZoom, zoomedFov } from '../game/zoom.ts'
import { exploreTuning } from '../config/exploration.ts'
import { bestCruise, createEfficiencyMeter, meterWhPerKm, stepEfficiencyMeter, type EfficiencyMeter } from '../game/efficiency.ts'
import { batteryFraction } from '../game/power.ts'
import { zeroStick } from '../game/input.ts'
import { clamp } from '../game/vec.ts'
import { headingFromLook, headingFromYaw, wrapDegrees } from '../game/compass.ts'
import { focusPoint } from '../game/wreck.ts'
import { devilAirAt, devilLean, dustDevilAt, dustDevilWind, throwFromDevil, withDustDevil } from '../game/dustDevil.ts'
import { clearingNow } from '../game/rotorWash.ts'
import { skyAt } from '../game/time.ts'
import { withGust } from '../game/gusts.ts'
import { buffetStick, percyWaitsOut, stormFelt, withStorm } from '../game/storm.ts'
import { windAt, windHeightFactor, withWind } from '../game/wind.ts'
import {
  roverActivity,
  roverAtScience,
  roverCurvature,
  roverPose,
  roverSuspensionPose,
  type RoverPose,
  type RoverState,
} from '../game/rover.ts'
import { play } from '../audio/engine.ts'
import { Drone } from './Drone.tsx'
import { LandingLight } from './LandingLight.tsx'
import { DustDevil } from './DustDevil.tsx'
import { DustStorm } from './DustStorm.tsx'
import { shelterNow } from './shelter.ts'
import { Meteorite } from './Meteorite.tsx'
import { fallLight } from './meteoriteLight.ts'
import { airLight, skyOnDust } from './airLight.ts'
import { particleWind } from './particlePool.ts'
import { createRotorWash } from './rotorWash.ts'
import { createLaser } from './laser.ts'
import { Particles } from './Particles.tsx'
import { liftFrom, roverBumps } from './roverGround.ts'
import { armReport, cancelCleaning, cleaningElapsed, finishHandOverArm, tickArmClock, markCleaningApplied, roverLive, roverPace, roverTaskHeld, startHandOverArm, useRoverArm, noteRoverDistance, roverDriving } from './roverRig.ts'
import { useCampaign } from '../state/campaign.ts'
import { failLoading, reportLoading, useLoading } from '../state/loading.ts'
import { useFlightHud, type CameraMode } from './hud.ts'
import { Landing } from './Landing.tsx'
import { landingOn, useLanding } from './landing.ts'
import { filmOn, finaleLive, finaleOn, startFailing, startFilm, stepWaking, useFinale } from './finale.ts'
import { prepareFilm } from './film/stage.ts'
import { finaleSparks } from './finaleSparks.ts'
import { veinGlow } from './ventRock.ts'
import { Rover } from './Rover.tsx'
import { RoverRoute } from './RoverRoute.tsx'
import { LandingMarks } from './LandingMarks.tsx'
import { rumble } from './rumble.ts'
import { DepositFilter } from './DepositFilter.tsx'
import { activeScanIds, useScanner } from './scanner.ts'
import { ResourceScanner } from './ResourceScanner.tsx'
import { RadarMarks } from './RadarMarks.tsx'
import { cameraDetached } from './freeFly.ts'
import { FreeFlyCamera } from './FreeFlyCamera.tsx'
import { SiteFeatures } from './SiteFeatures.tsx'
import { Soundscape } from './Soundscape.tsx'
import { chaseStart, craftAtSpawn, padSpawnLift } from './spawn.ts'
import { Terrain } from './Terrain.tsx'
import { usePointer } from './pointer.ts'
import { idleFrame, useFlightInput } from './useFlightInput.ts'
import { WaypointMarkers } from './WaypointMarkers.tsx'
import { Winch, winchDrawnFrom } from './Winch.tsx'
import { winchTuning } from '../config/winch.ts'
import { airOver, loadedFlight, stepWinchLoad, winchHud, winchReport } from './winch.ts'
import { setWorkshopOpen, useWorkshop } from './workshop.ts'
import { takeAutoLandRequest, takeModeRequest, takeUnstickRequest, useMenu } from './menu.ts'
import { creditClip, recordingNow, startRecording, stepRecording, stopRecording } from './recording.ts'
import { wakingClockRate } from '../game/phobosMission.ts'
import { easeRate } from '../game/phobosSun.ts'
import { aimOnboard, createOnboardCamera, shutter } from './photo.ts'
import { useGallery, type PhotoMeta } from '../state/gallery.ts'
import { sandboxOn } from '../state/sandbox.ts'
import { clockAt as solClockAt, formatLocalTime } from '../game/time.ts'

const fallOnDust = new Color()

type SimBag = {
  state: FlightState
  accumulator: number
  controlMode: ControlMode
  cameraMode: CameraMode
  lookYaw: number
  lookPitch: number
  /** Seconds since the last chase-camera mouse orbit. Recenter waits on this. */
  lookIdle: number
  /** Last stable view heading, used when the camera looks nearly straight up or down. */
  cameraHeadingDeg: number
  /** Onboard camera tilt below the nose, radians. Mouse Y aims it. */
  cameraTilt: number
  /** Onboard camera pan right of the nose, radians. Mouse X aims it. */
  cameraPan: number
  /** Onboard camera zoom, ×: the wheel and = / - set it (src/game/zoom.ts). */
  zoom: number
  /** Game seconds per real second now, awake: eased down while Phobos crosses the sun (phobosMission.ts). */
  clockRate: number
  /** Where the explored mask was last grown, or null to grow it next frame. */
  explored: { x: number; y: number; z: number } | null
  crashTimer: number
  /** Smoothed horizontal speed for the HUD's Wh/km. */
  efficiency: EfficiencyMeter
  /** Percy's deck pad folding away and opening (src/game/padDeploy.ts); null until Percy is first placed. */
  pad: PadDeploy | null
  /** Whether Percy should hold for Ginny coming back to the pad (src/game/padDeploy.ts). */
  padHold: PadHold | null
  /** The automatic landing on Percy's pad (src/game/autoLand.ts). */
  autoLand: AutoLand
  /**
   * Seconds since NASA shut Ginny down for flying off the mission area, or -1.
   * The rotors stay off until the campaign is put back as it was at liftoff.
   */
  terminated: number
  /** Watches for Ginny being stuck, and moves her to free ground when she is (src/game/unstick.ts). */
  rescue: Rescue
  /** The sandbox jump she was last placed for (useCampaign jumps). */
  jumps: number
  /** She has just been put at her spawn, and it has not been checked against what is there now. */
  spawned: boolean
  /** The physics pose one fixed step back. The craft is drawn between it and `state`, so frames do not judder. */
  prevPosition: Vector3
  prevOrientation: Quaternion
  prevYaw: number
  /** The load on the winch's line (src/game/winchLoad.ts); null with no winch fitted. */
  load: WinchLoad | null
  /** The Boost motors' heat and power (src/game/boost.ts). */
  boost: BoostState
  /** Metres of line the chase camera has made room for. */
  lineOut: number
}

const surface = createTerrain(terrainTuning)
/** The ground under Ginny: the surface, or the vent's floor while she is down in it (game/vent.ts). */
let terrain: TerrainSampler = surface

/** The lowest a camera can go at a place. In the vent the surface is overhead, so its floor counts instead. */
function cameraFloor(x: number, z: number): number {
  return (terrain === ventGround ? ventFloor : terrainHeight(x, z, terrainTuning)) + cameraTuning.groundClearance
}
const desiredCam = new Vector3()
const aimFrom = new Vector3()
const lookDir = new Vector3()
const drawnPosition = new Vector3()
const drawnOrientation = new Quaternion()
const stepOrientation = new Quaternion()

type FlightWorldProps = {
  groundColor: string
  view: FlightViewConfig
}

export function FlightWorld({ groundColor, view }: FlightWorldProps) {
  const sim = useRef<SimBag>(
    (() => {
      const state = craftAtSpawn()
      return {
        state,
        accumulator: 0,
        controlMode: 'assisted',
        cameraMode: 'chase',
        lookYaw: 0,
        lookPitch: 0,
        lookIdle: Number.POSITIVE_INFINITY,
        cameraHeadingDeg: 0,
        cameraTilt: cameraTuning.droneTilt,
        cameraPan: 0,
        zoom: 1,
        clockRate: timeTuning.clockRate,
        explored: null,
        crashTimer: 0,
        efficiency: createEfficiencyMeter(),
        pad: null,
        padHold: null,
        autoLand: noAutoLand,
        terminated: -1,
        rescue: createRescue(),
        jumps: useCampaign.getState().jumps,
        spawned: true,
        load: null,
        boost: coldBoost,
        lineOut: 0,
        ...poseOf(state),
      }
    })(),
  )
  const readInput = useFlightInput()
  const drone = useRef<Group>(null)
  const lightRig = useRef<Group>(null)
  const rotorSpeed = useRef(0)
  const flight = useRef(createFlightState())
  const obstacles = useRef<ObstacleIndex | null>(null)
  const roverGroup = useRef<Group>(null)
  /** Percy within its placed group: only the opening scene moves it. */
  const percyBody = useRef<Group>(null)
  /** Ginny within hers: only the opening scene moves her. */
  const ginnyBody = useRef<Group>(null)
  const landing = useLanding((state) => state.phase !== 'done')
  /** The opening scene had the camera last frame. */
  const landed = useRef(false)
  const roverSync = useRef<RoverSync>({
    distance: Number.NaN,
    visit: undefined,
    world: null,
    group: null,
    bumps: -1,
    last: null,
    visitRoll: 0,
    body: null,
  })
  const wash = useMemo(() => createRotorWash(), [])
  useEffect(() => () => wash.dispose(), [wash])
  const laser = useMemo(() => createLaser(), [])
  useEffect(() => () => laser.dispose(), [laser])
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const onboard = useRef(createOnboardCamera())

  useEffect(() => {
    let live = true
    void createWorldObstacles(terrainTuning, rockAssets, roverPlacement, rockKeepOuts, rockArea, siteRocks).then((index) => {
      if (!live) {
        index.solids?.free()
        return
      }
      obstacles.current = index
      reportLoading('collision')
    }).catch((error: unknown) => {
      failLoading()
      throw error
    })
    return () => {
      live = false
      obstacles.current?.solids?.free()
      obstacles.current = null
    }
  }, [])

  useLayoutEffect(() => {
    // Behind the craft, which starts where the campaign last parked it rather than always the pad.
    const { position } = sim.current.state
    camera.position.copy(chaseStart(sim.current.state))
    camera.up.set(0, 1, 0)
    camera.lookAt(position.x, position.y + cameraTuning.lookHeight, position.z)
  }, [camera])

  useFrame((_, frameDt) => {
    const bag = sim.current
    const pressed = readInput.current()
    // The film has the screen: Ginny lies where she fell, and nothing is flown.
    if (filmOn()) return
    if (useFinale.getState().phase === 'waking') stepWaking(frameDt)
    // From the moment the power fails nothing answers, but the player can still look round.
    const read = finaleOn() ? { ...idleFrame, lookX: finaleLive.dead ? 0 : pressed.lookX, lookY: finaleLive.dead ? 0 : pressed.lookY } : pressed
    terrain = insideVent(bag.state.position) ? ventGround : surface
    if (terrain === ventGround && !finaleOn() && lastMissionOpen()) prepareFilm(gl as unknown as WebGPURenderer)
    // Behind the loading screen and the opening scene everything is put in place, but no time passes and nothing is steered.
    const loaded = useLoading.getState().open && !landingOn()
    const dt = loaded ? frameDt : 0
    const frame = loaded ? read : idleFrame
    let cutToChase = landed.current
    landed.current = landingOn()
    const campaign = useCampaign.getState()
    // The survey view or free fly has the camera: Ginny holds and the keys are theirs.
    const surveying = cameraDetached()
    // Only the menu pauses. With the cursor free (Escape) the world runs on and the
    // sticks are idle, so assisted flight holds a hover.
    const paused = useMenu.getState().page != null && !finaleOn()
    if (useFlightHud.getState().paused !== paused) useFlightHud.setState({ paused })
    // Whatever takes the onboard view away ends the take: the menu, the chase view, a sleep, the workshop, a crash.
    if (paused) {
      stopRecording(true)
      return
    }
    if (frame.cameraEdge) {
      bag.cameraMode = bag.cameraMode === 'chase' ? 'drone' : 'chase'
      const distance = view.chaseDistance + bag.lineOut * cameraTuning.winchBack
      const above = view.chaseHeight + bag.lineOut * (cameraTuning.winchUp + cameraTuning.winchDown) - cameraTuning.lookHeight
      // Each view opens looking the way the other did.
      if (bag.cameraMode === 'drone' && !surveying) {
        const aim = gimbalToward(onboardLook(camera.getWorldDirection(lookDir), distance, above), axesFromQuat(bag.state.orientation))
        bag.cameraPan = aim.pan
        bag.cameraTilt = clamp(aim.tilt, cameraTuning.droneTiltMin, cameraTuning.droneTiltMax)
      }
      if (bag.cameraMode === 'chase') {
        const look = chaseLook(onboard.current.getWorldDirection(lookDir), bag.state.yaw, bag.cameraPan, distance, above)
        bag.lookYaw = look.yaw
        const { position } = bag.state
        const lineUp = bag.lineOut * cameraTuning.winchUp
        // The ground may hold that orbit up: then the one that looks the same way from where it ends.
        const pitch = heldPitch(look.pitch, distance, above, (pitch) => {
          const aimY = placeChase(position, bag.state.yaw + look.yaw, pitch, distance, view.chaseHeight + lineUp, bag.lineOut * cameraTuning.winchDown)
          return Math.atan2(desiredCam.y - aimY, Math.hypot(desiredCam.x - position.x, desiredCam.z - position.z))
        })
        bag.lookPitch = clamp(pitch, cameraTuning.lookPitchMin, cameraTuning.lookPitchMax)
        bag.lookIdle = 0
        cutToChase = true
      }
    }
    if (frame.modeEdge || takeModeRequest()) bag.controlMode = bag.controlMode === 'assisted' ? 'manual' : 'assisted'
    if (frame.resetEdge) {
      campaign.restore()
      resetCraft(bag)
    }
    // Jumped to another mission: Percy is somewhere else, and so is she.
    if (bag.jumps !== campaign.jumps) {
      bag.jumps = campaign.jumps
      resetCraft(bag)
      // The pad starts afresh too, open under her or folded away.
      bag.pad = null
      bag.padHold = null
    }
    if (useCampaign.getState().spoolDown) {
      bag.state.collective = 0
      bag.state.rotorSpeed = 0
      bag.state.assistedClimb = 0
      useCampaign.setState({ spoolDown: false })
    }
    if (bag.cameraMode === 'chase' && !surveying) {
      const looking = frame.lookX !== 0 || frame.lookY !== 0
      if (looking) bag.lookIdle = 0
      else bag.lookIdle += dt
      bag.lookYaw -= frame.lookX * cameraTuning.lookSensitivity
      bag.lookPitch = clamp(
        bag.lookPitch + frame.lookY * cameraTuning.lookSensitivity,
        cameraTuning.lookPitchMin,
        cameraTuning.lookPitchMax,
      )
      recenterLook(bag, frame, dt)
    }
    const filming =
      bag.cameraMode === 'drone' && !surveying && !bag.state.crashed && !frame.resetEdge && bag.terminated < 0 &&
      useCampaign.getState().sleep == null && !useWorkshop.getState().open
    if (!filming) stopRecording()
    const maxZoom = maxZoomFor(campaign.live.owned)
    if (bag.cameraMode === 'drone' && !surveying) {
      if (frame.zoomSteps !== 0) bag.zoom = wheelZoom(bag.zoom, frame.zoomSteps, maxZoom)
      if (frame.zoomHeld !== 0) bag.zoom = heldZoom(bag.zoom, frame.zoomHeld, dt, maxZoom)
    }
    bag.zoom = clampZoom(bag.zoom, maxZoom)
    if (bag.cameraMode === 'drone' && !surveying) {
      // Zoomed in, the mouse aims finer, so the picture moves about as fast on screen.
      const aim = cameraTuning.lookSensitivity / bag.zoom
      bag.cameraTilt = clamp(
        bag.cameraTilt + frame.lookY * aim,
        cameraTuning.droneTiltMin,
        cameraTuning.droneTiltMax,
      )
      // Pan goes all the way round, kept within half a turn either side of the nose for the readout.
      const pan = bag.cameraPan + frame.lookX * aim
      bag.cameraPan = Math.atan2(Math.sin(pan), Math.cos(pan))
    }

    // A light breeze from the campaign clock, weaker near the ground. It only moves Ginny in the air.
    const failing = loaded && stepFailure(bag, dt)
    const wind = windAt(useCampaign.getState().live.absSeconds)
    const aglNow = bag.state.position.y - terrain.height(bag.state.position.x, bag.state.position.z)
    const owned = useCampaign.getState().live.owned
    const sandbox = sandboxOn()
    // Near the dust devil (an urgent event) the wind swirls hard; the column itself throws her out.
    const devil = dustDevilAt(useCampaign.getState().live.missions, useCampaign.getState().live.absSeconds)
    // The column leans, so its wind circles a point off to one side of its foot higher up.
    const lean = devil ? devilLean(devil, aglNow) : { x: 0, z: 0 }
    const swirl = dustDevilWind(devil, bag.state.position.x - lean.x, bag.state.position.z - lean.z)
    const devilAir = devilAirAt(useCampaign.getState().live.missions, useCampaign.getState().live.absSeconds, bag.state.position)
    // A dust storm: how much of it reaches her where she is, behind shelter or not.
    const storm = currentStorm(useCampaign.getState().live)
    const shelter = shelterNow(
      storm,
      { x: bag.state.position.x, z: bag.state.position.z, agl: aglNow },
      roverPose(useCampaign.getState().live.rover),
      useFlightHud.getState().onPad,
      dt,
    )
    const stormy = stormFelt(storm, aglNow, shelter, windScaleFor(owned))
    // The upgrades (legs included), then the wind.
    const upgraded = flightConfigFor(view.flight, owned)
    const breeze = withWind(upgraded, wind, aglNow, windScaleFor(owned))
    const felt = windHeightFactor(aglNow) * windScaleFor(owned)
    // Big gusts, in spells, round a storm and round the dust devil.
    const gusty = withGust(breeze, gustNow(storm, devilAir), felt)
    const blown = withPush(withStorm(withDustDevil(gusty, swirl, felt), storm, stormy), airOver(bag.state.position, useCampaign.getState().live))
    // The Boost motors, while the key is held and until they are too hot. Holding power down overrides them.
    const boostSeconds = boostSecondsFor(owned)
    bag.boost = stepBoost(bag.boost, {
      held: frame.boost && frame.stick.collective >= 0 && !surveying,
      flying: bag.state.airborne && !bag.state.crashed && bag.terminated < 0 && useCampaign.getState().live.batteryWh > 1e-4,
      seconds: boostSeconds,
      dt,
    })
    // What hangs on the winch weighs on her and tugs a little.
    const config = { ...loadedFlight(withBoost(blown, bag.boost.level), bag.load, useCampaign.getState().live), invulnerable: sandbox || failing }
    if (dt > 0 && throwFromDevil(devil, bag.state, aglNow)) {
      play('thrown')
      rumble('thrown')
    }
    const air = airNow(storm, devilAir)
    particleWind.x = air.x
    particleWind.z = air.z
    // Past the sand at the edge of the world, NASA ends the flight: the rotors stop and Ginny falls.
    if (bag.terminated < 0 && outsideWorld(bag.state.position.x, bag.state.position.z, playArea)) {
      bag.terminated = 0
      play('batteryDead')
    }
    if (bag.terminated >= 0) {
      bag.terminated += dt
      bag.state.collective = 0
      bag.state.assistedClimb = 0
      if (bag.terminated >= boundaryTuning.terminatedHoldSeconds) {
        useCampaign.getState().restore()
        resetCraft(bag)
        useCampaign.setState({ spoolDown: false })
      }
    }
    if (bag.state.crashed && bag.terminated < 0 && !failing) {
      bag.crashTimer += dt
      const hold = bag.state.damage.apart ? presentation.breakupHoldSeconds : presentation.crashHoldSeconds
      if (bag.crashTimer >= hold) {
        useCampaign.getState().restore()
        resetCraft(bag)
        useCampaign.setState({ spoolDown: false })
      }
    } else {
      bag.crashTimer = 0
    }
    const batteryDead = useCampaign.getState().live.batteryWh <= 1e-4
    // Asleep, Ginny sits still with the rotors stopped while the world fast-forwards.
    const sleeping = useCampaign.getState().sleep != null
    const flown = bag.state.crashed
      ? zeroFlightInput()
      : bag.terminated >= 0
      ? { ...zeroFlightInput(), collective: -1 }
      : {
          // The survey camera owns the mouse and keys stay idle, so the craft holds.
          // In the air the storm has the stick as much as the player does.
          ...buffetStick(surveying || sleeping ? zeroStick : frame.stick, bag.state.airborne ? storm : null, stormy),
          controlMode: bag.controlMode,
          direct: usePointer.getState().pad,
          collective: batteryDead ? -1 : surveying || sleeping ? 0 : boosting(bag.boost) && frame.boost && frame.stick.collective >= 0 ? 1 : frame.stick.collective,
        }
    const roverAt = placeRover(
      roverGroup.current,
      useCampaign.getState().live.rover,
      obstacles.current,
      roverSync.current,
      performance.now() / 1000,
    )
    const world = obstacles.current
    if (!world) return
    // The automatic landing: F, the gamepad's □ or its button starts it and stops it.
    const landPad = roverSync.current.body && padCentre(roverSync.current.body)
    const landAsked = takeAutoLandRequest()
    const landKey = (bag.autoLand.offered || bag.autoLand.active) && (frame.sampleEdge || frame.padInteractEdge)
    bag.autoLand = landPad
      ? stepAutoLand(bag.autoLand, {
          state: bag.state,
          pad: landPad,
          allowed:
            loaded && !surveying && !sleeping && !batteryDead && bag.terminated < 0 && (storm?.strength ?? 0) <= 0 &&
            padUnlocked(useCampaign.getState().live.missions),
          returning: bag.padHold != null && padReturning(bag.padHold),
          low: aglNow <= missionTuning.sampleReachAgl,
          pressed: landAsked || landKey,
          stick: frame.stick,
          boost: frame.boost,
        })
      : noAutoLand
    const stick = bag.autoLand.active && landPad
      ? autoLandInput(bag.autoLand, {
          state: bag.state,
          pad: landPad,
          crossing: crossingHeight(
            bag.state.position,
            landPad,
            (from) => (world.solids ? (world.solids.surfaceUnder(from, 60, terrain)?.y ?? null) : terrain.height(from.x, from.z)),
            bag.load?.length ?? 0,
          ),
          open: bag.pad != null && padOpen(bag.pad),
          config,
        })
      : flown
    // Percy's deck pad opens as she comes back and folds away once she is far off; she can
    // land on it only fully open (padDeploy.ts).
    const padBody = roverSync.current.body
    if (padBody) {
      const near = { distance: padDistance(padBody, bag.state.position), overPad: overRoverPad(padBody, bag.state.position), locked: !padUnlocked(useCampaign.getState().live.missions) }
      bag.pad = bag.pad ? stepPadDeploy(bag.pad, { ...near, dt }) : initialPadDeploy(near)
      roverLive.padShare = bag.pad.share
      world.solids?.setPadOpen(padOpen(bag.pad) && padMayClose(bag.state, padBody))
    }
    world.solids?.setCrater((sinceImpact(useCampaign.getState().live) ?? -1) >= 0)
    const rescuing = padBody != null && world.solids != null && bag.terminated < 0 && keepFree(bag, {
      solids: world.solids,
      terrain,
      rover: padBody,
      padUnlocked: padUnlocked(useCampaign.getState().live.missions),
    }, dt, stick.collective, config)
    // On Percy's deck pad she rides with it: the physics carries her as the rover moves (roverPad.ts).
    const advanced = rescuing
      ? { state: bag.state, accumulator: 0, previous: bag.state }
      : advanceFlight(bag.state, stick, dt, bag.accumulator, config, terrain, world)
    if (advanced.previous) rememberPose(bag, advanced.previous)
    // The gimbal keeps its aim for the whole flight, landings for a shot included.
    // A new flight starts it level and ahead, unless you are looking through it at liftoff.
    const liftoff = advanced.state.airborne && !bag.state.airborne && !bag.state.crashed
    if (liftoff && bag.cameraMode !== 'drone') resetGimbal(bag)
    // A crash on this flight puts everything back as it was here, on the ground.
    if (liftoff && bag.terminated < 0) {
      useCampaign.getState().noteLiftoff(parkedPose(bag.state, roverSync.current.body))
    }
    bag.state = advanced.state
    bag.accumulator = advanced.accumulator
    bag.load = stepWinchLoad(bag.load, {
      state: bag.state,
      lower: frame.lower && !surveying && !sleeping && !bag.state.crashed && !useWorkshop.getState().open,
      dt,
      live: useCampaign.getState().live,
      gravity: config.gravity,
      wind,
      shove: {
        x: blown.windAccelX - breeze.windAccelX,
        y: (blown.windAccelY ?? 0) - (breeze.windAccelY ?? 0),
        z: blown.windAccelZ - breeze.windAccelZ,
      },
      pad: bag.pad && padOpen(bag.pad) ? roverSync.current.body : null,
    })
    bag.efficiency = stepEfficiencyMeter(
      bag.efficiency,
      bag.state.airborne && !bag.state.crashed ? bag.state.velocity : { x: 0, z: 0 },
      dt,
    )

    const state = bag.state
    roverLive.ginnyLanded = !state.airborne && !state.crashed
    const range = roverRange(state.position, roverAt)
    // Parked on Percy's deck pad: the workshop, cleaning, the hand-over, the charge and the save.
    // (With roverPadTuning.useFromPad off, the old rule: landed within arm's reach.)
    const inReach = roverPadTuning.useFromPad ? onPadNow(state, roverSync.current.body) : range.horizontal <= campaignTuning.armRadius
    const parkedByRover = !state.airborne && !state.crashed && inReach
    // Landed beside Percy instead: E and F only say to land on the pad.
    const besideOnGround = !state.airborne && !state.crashed && !parkedByRover && range.horizontal <= campaignTuning.armRadius
    tickArmClock(dt)
    const armBusy = superviseArm(parkedByRover && !rotorsTurning(state.rotorSpeed), parkedByRover)
    // On the pad with the rotors stopped and the pack not full: Percy's pad charger
    // rises from the hub, and its power flows once the plug is in (the campaign's charge link).
    {
      const live = useCampaign.getState().live
      roverLive.charging =
        parkedByRover &&
        !state.crashed &&
        !rotorsTurning(state.rotorSpeed) &&
        batteryFraction(live.batteryWh, powerFor(live)) < campaignTuning.chargedFraction
      roverLive.chargeLink = roverLive.charging ? (sleeping ? 1 : chargeLinkProgress(live)) : 0
      roverLive.percyWatts = roverLive.chargeLink >= 1 ? percyChargeFor(live.owned) : 0
    }
    let shutterPressed = false
    let shutterOnboard = false
    const craftNear = {
      x: state.position.x,
      z: state.position.z,
      agl: state.position.y - terrain.height(state.position.x, state.position.z),
      shelter,
      // On the pad she is never in Percy's way; anywhere else on or under it, it stays put for her.
      grounded: !state.airborne && !parkedByRover,
    }
    // Parked at a science stop, arm on the rock or folding away: the stop itself holds Percy.
    const atScienceStop = roverAtScience(useCampaign.getState().live.rover) != null
    const padDistanceNow = roverSync.current.body ? padDistance(roverSync.current.body, state.position) : Number.POSITIVE_INFINITY
    if (bag.pad && !state.crashed) {
      const grounded = !state.airborne
      bag.padHold = bag.padHold
        ? stepPadHold(bag.padHold, {
            distance: padDistanceNow, position: state.position, grounded, touching: state.touching, deploy: bag.pad, landing: bag.autoLand.active,
          })
        : initialPadHold(padDistanceNow, grounded && padDistanceNow < 1, state.position)
    }
    const padHeld = bag.padHold != null && padHoldsRover(bag.padHold)
    if (sleeping) {
      bag.clockRate = timeTuning.clockRate
      // Percy eases to a stop for the arm's work, and keeps driving through an upload.
      const installPace = useCampaign.getState().sleep?.goal === 'install' ? roverPace(atScienceStop, percyWaitsOut(storm), padHeld) : undefined
      // Sleep only starts parked. If Ginny is somehow not, wake her before anything else runs.
      if (state.airborne || state.crashed) useCampaign.getState().wake(range.radio, parkedByRover)
      else useCampaign.getState().sleepTick(dt, range.radio, parkedByRover, craftNear, installPace)
    } else if (!state.crashed) {
      // Easing to zero while Percy's work is set aside for Ginny (or it waits for her beside
      // it), then a head turn and a gentle start.
      const usingPercy = roverTaskHeld() || armBusy
      const waiting = waitingForGinny(useCampaign.getState().live, range.radio, !state.airborne)
      const pace = roverPace(atScienceStop, waiting || percyWaitsOut(storm), padHeld)
      const simulatedDt = Math.min(Math.max(dt, 0), flightFixedDt * 8)
      // Parked with a sample: Percy's arm comes for it on its own, once it is free. The sample is
      // Percy's only when the gripper has drawn back with it; leaving first keeps it aboard.
      const canHandOver = parkedByRover && !rotorsTurning(state.rotorSpeed) && canCollect(useCampaign.getState().live)
      if (canHandOver && !useRoverArm.getState().job) startHandOverArm()
      // V records through the onboard camera, for the gallery and the missions' film steps.
      if (frame.recordEdge) toggleRecording(filming, shutterContext(state, config, onboard.current, bag.zoom))
      stepRecording(simulatedDt)
      const recording = recordingNow()
      // The clock slows while Phobos crosses the sun, if that is on the board.
      bag.clockRate = easeRate(bag.clockRate, wakingClockRate(useCampaign.getState().live), simulatedDt)
      const beforeTick = useCampaign.getState().live
      const carriedBeforeTick = beforeTick.carried.length
      useCampaign.getState().tick({
        dt: simulatedDt,
        drawWatts: flightPowerWatts(state.rotorSpeed, state.velocity, config),
        clockRate: bag.clockRate,
        roverDistance: range.radio,
        agl: flightReadout(state, config, terrain).agl,
        speed: Math.hypot(state.velocity.x, state.velocity.z),
        rotorSpeed: state.rotorSpeed,
        airborne: state.airborne,
        grounded: !state.airborne,
        onPad: parkedByRover,
        arm: armReport(),
        // Percy eases to a stop while its arm is busy with Ginny, and stands still (a few
        // seconds after too, then while it turns to face ahead). Opening the workshop does not stop it.
        // Folding the arm after a science stop is timed in the game rules
        // (roverTuning.stowSeconds), never waited on here.
        // And while Ginny is being moved clear of something, so the place picked for her stays clear.
        holdRover: pace <= 0 || rescuing,
        usingPercy,
        roverPace: pace,
        craft: craftNear,
        yaw: state.yaw,
        film: recording ? { recording, shutter: shutterContext(state, config, onboard.current, bag.zoom) } : undefined,
        winch: winchReport(bag.load),
      })
      if (recording) creditClip(beforeTick, useCampaign.getState().live)
      if (!parkedByRover) setWorkshopOpen(false)
      if (useCampaign.getState().live.carried.length < carriedBeforeTick) finishHandOverArm()
      const onboardView = bag.cameraMode === 'drone'
      const stopped = !rotorsTurning(state.rotorSpeed)
      const carrying = useCampaign.getState().live.carried.length > 0
      // E: parked on Percy's pad with the rotors stopped, open the workshop; Escape or its × closes it.
      // E also yaws, so with the rotors turning it does nothing here. The gamepad's □ opens it on the pad.
      // Not from the onboard view, which is for the camera.
      const workshopPressed = stopped && (frame.workshopEdge || (frame.padInteractEdge && parkedByRover))
      if (workshopPressed && !useWorkshop.getState().open && !surveying) {
        if (parkedByRover && onboardView) useCampaign.getState().notify('Press C to leave the camera view first.')
        else if (parkedByRover) setWorkshopOpen(true)
        else if (besideOnGround) useCampaign.getState().notify(landOnPadHint)
      }
      // F: the side arm scoops a sample once landed, or drills one landed or hovering low.
      // Hand-over on the pad needs no key: Percy takes the sample once the rotors stop.
      const samplePressed = !landKey && (frame.sampleEdge || (frame.padInteractEdge && !parkedByRover))
      if (samplePressed && !useWorkshop.getState().open && !surveying) {
        // The side arm reaches out as it takes one.
        const before = useCampaign.getState().live
        useCampaign.getState().sample(shutterContext(state, config, onboard.current, bag.zoom))
        const after = useCampaign.getState().live
        if (after.carried.length > before.carried.length) {
          startSampleArm()
          showPickup(after.carried[after.carried.length - 1])
        }
        // Beside Percy on the ground with samples aboard, and nothing to sample here: say where to go.
        else if (besideOnGround && carrying && after.hintId === before.hintId) useCampaign.getState().notify(landOnPadHint)
      }
      // P takes a picture, only through the onboard camera, so what is on screen is what is shot.
      // Samples and instrument readings take no picture, so P works for them from either view.
      if (frame.photoEdge && !useWorkshop.getState().open && !surveying) {
        shutterPressed = true
        shutterOnboard = onboardView
      }
      // T: a waypoint where the onboard camera points (naming a deposit there), or off with the one there.
      if (frame.tagEdge && !useWorkshop.getState().open && !surveying) {
        const before = useCampaign.getState().live.waypoints.length
        const view = onboardView ? cameraView(onboard.current, bag.zoom) : undefined
        useCampaign.getState().tag(view, activeScanIds(useScanner.getState()))
        const after = useCampaign.getState().live.waypoints.length
        if (after !== before) play(after > before ? 'waypoint' : 'waypointOff')
      }
      // The map's explored ground grows round her, wider the higher she flies.
      if (bag.terminated < 0) exploreAround(bag, craftNear)
      const pose = parkedPose(state, parkedByRover ? roverSync.current.body : null)
      useCampaign.getState().noteVisit(parkedByRover && !rescuing, !state.airborne, pose)
      // Parked safely anywhere: a reload resumes here, with everything done so far. Not before play starts, or the opening scene would be lost.
      if (loaded && !state.airborne && !rescuing && bag.terminated < 0) useCampaign.getState().autosave(pose)
    }

    flight.current = state
    const live = useCampaign.getState().live
    const panelUp = axesFromQuat(state.orientation).up
    roverLive.panel.x = state.position.x + panelUp.x * roverArmTuning.panelHeight
    roverLive.panel.y = state.position.y + panelUp.y * roverArmTuning.panelHeight
    roverLive.panel.z = state.position.z + panelUp.z * roverArmTuning.panelHeight
    roverLive.panelDust = live.panelDust
    roverLive.craft.x = state.position.x
    roverLive.craft.y = state.position.y
    roverLive.craft.z = state.position.z
    roverLive.craftQuat.x = state.orientation.x
    roverLive.craftQuat.y = state.orientation.y
    roverLive.craftQuat.z = state.orientation.z
    roverLive.craftQuat.w = state.orientation.w
    skyOnDust(skyAt(live.absSeconds, timeTuning), airLight.sky.value)
    const fall = fallLight(live, camera.position)
    if (fall) airLight.sky.value.add(fallOnDust.copy(fall.color).multiplyScalar(fall.intensity))
    airLight.puffs.value = 1 - (1 - stormLook.puffLight) * (storm?.haze ?? 0)
    wash.update(state, terrain, dt, clearingNow(live, { ...craftNear, rotorSpeed: state.rotorSpeed, airborne: state.airborne && !state.crashed }))
    const drawn = drawnPose(bag)
    const focus = state.damage.apart ? focusPoint(state) : drawn.position
    winchDrawnFrom(drawn.position, drawn.orientation, drawn.yaw)
    const group = drone.current
    if (group) {
      // The onboard camera sits on the craft; hiding the body keeps it out of a downward shot.
      group.visible = bag.cameraMode === 'chase' || state.damage.apart || surveying
      group.position.copy(drawn.position)
      group.quaternion.copy(drawn.orientation)
    }
    // The landing light rides with the craft but outside its group, which hides in the onboard view.
    lightRig.current?.position.copy(drawn.position)
    lightRig.current?.quaternion.copy(drawn.orientation)
    const chasing = bag.cameraMode === 'chase' && !surveying
    laser.update({ ...landingCraft(state), position: drawn.position, orientation: drawn.orientation }, chasing, dt, (from, depth) =>
      world.solids ? (world.solids.surfaceUnder(from, depth, terrain)?.y ?? null) : terrain.height(from.x, from.z))
    rotorSpeed.current = state.crashed ? 0 : state.rotorSpeed
    bag.lineOut += ((bag.load && bag.load.length > winchTuning.slungLength ? bag.load.length : 0) - bag.lineOut) * (1 - Math.exp(-dt * cameraTuning.winchEase))
    if (!surveying) placeCamera(
      camera,
      { orientation: drawn.orientation, yaw: drawn.yaw, damage: state.damage },
      focus,
      bag.cameraMode,
      // A cut, not a swing round from her nose.
      cutToChase ? Infinity : dt,
      view.chaseDistance + bag.lineOut * cameraTuning.winchBack,
      view.chaseHeight + bag.lineOut * cameraTuning.winchUp,
      bag.lineOut * cameraTuning.winchDown,
      bag.lookYaw,
      bag.lookPitch,
      bag.cameraTilt,
      bag.cameraPan,
    )
    // Ginny's own camera, whichever view is on screen: the frame check uses it.
    aimOnboard(onboard.current, focus, drawn.orientation, bag.cameraTilt, bag.cameraPan)
    // Zoom: the onboard camera always (shots are judged by it), the screen only in the onboard view.
    setFov(onboard.current, zoomedFov(cameraTuning.fov, bag.zoom))
    if (!surveying && camera instanceof PerspectiveCamera) {
      const onboardOnScreen = bag.cameraMode === 'drone' && !state.damage.apart
      setFov(camera, onboardOnScreen ? zoomedFov(cameraTuning.fov, bag.zoom) : cameraTuning.fov)
    }
    if (shutterPressed) {
      takePicture(shutterContext(state, config, onboard.current, bag.zoom), shutterOnboard)
    }
    const roverPoint = roverMiddle(useCampaign.getState().live.rover)
    bag.cameraHeadingDeg = viewHeadingDeg(camera, bag, drawn.yaw)
    useFlightHud.setState({
      ...flightReadout(state, config, terrain),
      whPerKm: meterWhPerKm(bag.efficiency, loadedFlight(upgraded, bag.load, live)),
      bestWhPerKm: bestCruise(upgraded).whPerKm,
      cameraMode: bag.cameraMode,
      controlMode: bag.controlMode,
      gamepad: frame.gamepad,
      grounded: !state.airborne && !state.crashed,
      onPad: parkedByRover,
      autoLand: bag.autoLand.active ? 'landing' : bag.autoLand.offered ? 'offered' : 'off',
      roverDistance: range.radio,
      horizontalToRover: range.horizontal,
      craftX: state.position.x,
      craftZ: state.position.z,
      cameraHeadingDeg: bag.cameraHeadingDeg,
      cameraTiltDeg: (bag.cameraTilt * 180) / Math.PI,
      cameraPanDeg: (bag.cameraPan * 180) / Math.PI,
      cameraZoom: bag.zoom,
      maxZoom,
      lastAirborneAt:
        state.airborne && !state.crashed ? useCampaign.getState().live.absSeconds : useFlightHud.getState().lastAirborneAt,
      view: cameraView(onboard.current, bag.zoom),
      roverY: roverPoint.y,
      shelter,
      winch: winchHud(bag.load),
      boost: boostSeconds > 0 ? { state: bag.boost, seconds: boostSeconds } : null,
      boundary:
        bag.terminated >= 0
          ? 'terminated'
          : worldEdgeDistance(state.position.x, state.position.z, playArea) < boundaryTuning.warnWithin
            ? 'warn'
            : 'clear',
    })
  })

  return (
    <>
      <Terrain color={groundColor} />
      <RoverRoute />
      <LandingMarks />
      <SiteFeatures />
      <DepositFilter />
      <WaypointMarkers />
      <Winch />
      <ResourceScanner />
      <RadarMarks />
      <FreeFlyCamera />
      <DustDevil />
      <Meteorite />
      <DustStorm />
      <Soundscape flight={flight} />
      <Particles />
      <primitive object={wash.mesh} />
      <primitive object={laser.group} />
      <group ref={drone}>
        <group ref={ginnyBody}>
          <Suspense fallback={null}>
            <Drone rotorSpeed={rotorSpeed} flight={flight} />
          </Suspense>
        </group>
      </group>
      <group ref={lightRig}>
        <LandingLight />
      </group>
      <Suspense fallback={null}>
        {/* Placed each frame from the campaign's rover by placeRover. */}
        <group ref={roverGroup}>
          <group ref={percyBody}>
            <Rover />
          </group>
        </group>
      </Suspense>
      {landing ? (
        <Suspense fallback={null}>
          <Landing percy={percyBody} ginny={ginnyBody} />
        </Suspense>
      ) : null}
    </>
  )
}

const viewDirection = new Vector3()

/** Where the rendered camera is, which way it looks and its zoom, for the frame check. */
function cameraView(camera: Camera, zoom: number): CameraView {
  camera.getWorldDirection(viewDirection)
  return {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    dx: viewDirection.x,
    dy: viewDirection.y,
    dz: viewDirection.z,
    zoom,
  }
}

function setFov(camera: PerspectiveCamera, fov: number) {
  if (Math.abs(camera.fov - fov) < 1e-4) return
  camera.fov = fov
  camera.updateProjectionMatrix()
}

/** Grow the map's explored ground round Ginny once she has moved a little since the last time. */
function exploreAround(bag: SimBag, craft: { x: number; z: number; agl: number }) {
  const last = bag.explored
  const y = Math.max(0, craft.agl)
  if (last && Math.hypot(craft.x - last.x, y - last.y, craft.z - last.z) < exploreTuning.checkEveryMetres) return
  bag.explored = { x: craft.x, y, z: craft.z }
  useCampaign.getState().explore(craft.x, craft.z, y)
}

/** The rover's middle, which the frame check aims at. */
function roverMiddle(rover: RoverState) {
  const pose = roverPose(rover)
  return { x: pose.x, z: pose.z, y: terrainHeight(pose.x, pose.z, terrainTuning) + framing.roverMiddle }
}

function shutterContext(state: FlightState, config: FlightConfig, onboardCamera: Camera, zoom: number): ShutterContext {
  const readout = flightReadout(state, config, terrain)
  return {
    x: state.position.x,
    z: state.position.z,
    yaw: state.yaw,
    agl: readout.agl,
    airborne: state.airborne,
    grounded: !state.airborne && !state.crashed,
    onPad: !state.airborne && !state.crashed && onPadNow(state, roverBodyNow),
    crashed: state.crashed,
    rover: roverMiddle(useCampaign.getState().live.rover),
    view: cameraView(onboardCamera, zoom),
    roverWorking: roverActivity(useCampaign.getState().live.rover) != null,
    roverDriving: roverDriving(),
  }
}

/** Instrument readings: P counts them, but they are not pictures. */
function isReading(shot: ShotDef | undefined): boolean {
  return shot?.instrument != null
}

/**
 * The shutter: every press keeps a picture from the onboard camera in the gallery.
 * If it fits a shot on the board, it also counts for that mission and starts sending.
 */
function takePicture(
  context: ShutterContext,
  onboardView: boolean,
) {
  // An instrument reading is not a picture: no gallery shot, and no camera needed. Samples are F.
  const hit = shutterHit(useCampaign.getState().live, context, 'shutter')
  if (!hit && wantsSample(useCampaign.getState().live)) {
    useCampaign.getState().notify('Land, then press F to sample.')
    return
  }
  const noPicture = hit != null ? isReading(hit.def.shots[hit.index]) : wantsReading(useCampaign.getState().live)
  if (!onboardView && !noPicture) {
    useCampaign.getState().notify('Press C for the onboard camera, then P for a photo.')
    return
  }
  play('shutter')
  rumble('shutter')
  if (!noPicture) useGallery.getState().flash()
  if (noPicture) {
    useCampaign.getState().shutter(context)
    return
  }
  const before = useCampaign.getState().live.files
  // One id for the gallery picture and the campaign's record of it (saved-photo reuse).
  const photoId = newPictureId()
  useCampaign.getState().shutter(context, photoId)
  const { files } = useCampaign.getState().live
  const counted = files.length > before.length ? files[files.length - 1] : null
  const def = counted ? missionById(missions, counted.missionId) : undefined
  const shotIndex = counted ? Number(counted.id.split('-').pop()) : -1
  const meta: PhotoMeta = {
    ...pictureMeta(photoId, context),
    ...(def ? { mission: def.title, shot: def.shots[shotIndex]?.label } : {}),
  }
  shutter.pressed = meta
}

function newPictureId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/** What the gallery says of a picture or a clip begun now. */
function pictureMeta(id: string, context: ShutterContext): PhotoMeta {
  const clock = solClockAt(useCampaign.getState().live.absSeconds, timeTuning)
  return {
    id,
    takenAt: Date.now(),
    sol: clock.sol,
    localTime: formatLocalTime(clock),
    agl: context.airborne ? Math.round(context.agl * 10) / 10 : null,
    headingDeg: Math.round(useFlightHud.getState().headingDeg) % 360,
  }
}

/** V: starts or stops recording. `ready`: Ginny is looking through the onboard camera, awake and in one piece. */
function toggleRecording(ready: boolean, context: ShutterContext) {
  if (recordingNow()) stopRecording()
  else if (ready) startRecording(pictureMeta(newPictureId(), context))
  else if (!cameraDetached() && !useWorkshop.getState().open) useCampaign.getState().notify('Press C for the onboard camera, then V to record.')
}

/**
 * Runs Percy's jobs on Ginny: they stop if she leaves or spins up. Cleaning clears the
 * panel in the campaign when the puff ends; the hand-over ends when the campaign takes
 * the sample (the tick's arm report). True while the arm is busy.
 */
function superviseArm(allowed: boolean, onPad: boolean): boolean {
  const job = useRoverArm.getState().job
  if (!job) return false
  if (!allowed && !job.applied) {
    cancelCleaning()
    return false
  }
  if (job.kind === 'handover') return true
  const elapsed = cleaningElapsed() ?? 0
  if (!job.applied && elapsed >= cleanTiming.blowEnd) {
    useCampaign.getState().clean(onPad)
    markCleaningApplied()
  }
  if (elapsed >= cleanTiming.done) {
    cancelCleaning()
    return false
  }
  return true
}

type RoverSync = {
  distance: number
  visit: RoverState['visit']
  world: ObstacleIndex | null
  group: Group | null
  bumps: number
  /** Last pose placed, and what the wheels have rolled besides the route's own metres: visits to Ginny, less the corners cut. */
  last: RoverPose | null
  visitRoll: number
  /** Percy's body on its wheels as last placed: where its deck pad is. */
  body: RoverBody | null
}

const groundAt = (x: number, z: number) => terrainHeight(x, z, terrainTuning)

/** Percy's body as last placed (placeRover), for the shutter's on-the-pad check. */
let roverBodyNow: RoverBody | null = null

/**
 * Sit the rover model and its collision body where the campaign says it is, on
 * its six wheels over the ground and any rocks under them. Both only change when
 * it has moved, its rocks have loaded, or the model or the world first appear.
 */
function placeRover(
  group: Group | null,
  rover: RoverState,
  world: ObstacleIndex | null,
  sync: RoverSync,
  seconds: number,
): RoverPose {
  const pose = roverPose(rover)
  noteRoverDistance(rover.distance)
  const rocks = roverBumps(pose.x, pose.z, seconds)
  if (
    sync.distance === rover.distance &&
    sync.visit === rover.visit &&
    sync.world === world &&
    sync.group === group &&
    sync.bumps === rocks.version
  ) {
    return pose
  }
  // Driving to or from Ginny off the route: the wheels roll with the ground it covers, nose
  // first, and turning in place each rolls round the centre (Rover.tsx animateWheels).
  if (sync.last && sync.distance === rover.distance && (rover.visit || sync.visit)) {
    const forward = -(Math.sin(pose.yaw) * (pose.x - sync.last.x) + Math.cos(pose.yaw) * (pose.z - sync.last.z))
    sync.visitRoll += forward
    const turn = Math.atan2(Math.sin(pose.yaw - sync.last.yaw), Math.cos(pose.yaw - sync.last.yaw))
    if (Math.abs(turn) > 1e-6) {
      roverLive.turnSpin += turn
      roverLive.turnAt = performance.now() / 1000
    }
  }
  // A bend cuts the corner of the straight legs the route is measured on: roll the wheels only as far as it went.
  const driven = rover.distance - sync.distance
  if (sync.last && !rover.visit && !sync.visit && driven > 0 && driven < 0.5) {
    sync.visitRoll += Math.hypot(pose.x - sync.last.x, pose.z - sync.last.z) - driven
  }
  const ground = roverSuspensionPose(pose, groundAt, liftFrom(rocks.bumps))
  group?.position.set(ground.position.x, ground.position.y, ground.position.z)
  group?.quaternion.set(ground.orientation.x, ground.orientation.y, ground.orientation.z, ground.orientation.w)
  world?.solids?.setRover(ground.position, ground.orientation)
  sync.body = { position: ground.position, orientation: ground.orientation }
  roverBodyNow = sync.body
  Object.assign(roverLive.percy, ground.position)
  roverLive.wheelOffsets = ground.wheelOffsets
  roverLive.distance = rover.distance + sync.visitRoll
  roverLive.curvature = rover.visit ? 0 : roverCurvature(rover.distance)
  sync.distance = rover.distance
  sync.visit = rover.visit
  sync.last = pose
  sync.world = world
  sync.group = group
  sync.bumps = rocks.version
  return pose
}

/** Landed on Percy's deck pad, by the rover's body as last placed. */
function onPadNow(state: FlightState, body: RoverBody | null): boolean {
  return body != null && onRoverPad(body, state.position)
}

/** Ginny's parked spot for a save or a restart; on the pad (`body` given and she is on it) it keeps her heading on Percy. */
function parkedPose(state: FlightState, body: RoverBody | null) {
  const pose = { x: state.position.x, y: state.position.y, z: state.position.z, yaw: state.yaw }
  return body && onPadNow(state, body) ? { ...pose, padYaw: yawOnPad(body, state.yaw) } : pose
}

/** Copies of a state's pose, for the render blend. */
function poseOf(state: FlightState): Pick<SimBag, 'prevPosition' | 'prevOrientation' | 'prevYaw'> {
  const { position: p, orientation: q } = state
  return { prevPosition: new Vector3(p.x, p.y, p.z), prevOrientation: new Quaternion(q.x, q.y, q.z, q.w), prevYaw: state.yaw }
}

function rememberPose(bag: SimBag, state: FlightState) {
  const { position: p, orientation: q } = state
  bag.prevPosition.set(p.x, p.y, p.z)
  bag.prevOrientation.set(q.x, q.y, q.z, q.w)
  bag.prevYaw = state.yaw
}

/**
 * Where to draw the craft: between the last two physics steps, by how far the
 * clock has run into the next one. The fixed 120 Hz step rarely lines up with
 * the display, so drawing the raw state moves it unevenly from frame to frame.
 */
function drawnPose(bag: SimBag): { position: Vector3; orientation: Quaternion; yaw: number } {
  const { position: p, orientation: q } = bag.state
  const blend = clamp(bag.accumulator / flightFixedDt, 0, 1)
  drawnPosition.set(p.x, p.y, p.z)
  stepOrientation.set(q.x, q.y, q.z, q.w)
  // A respawn or a wreck teleport is not motion: snap to it.
  if (drawnPosition.distanceToSquared(bag.prevPosition) > 9) {
    return { position: drawnPosition, orientation: drawnOrientation.copy(stepOrientation), yaw: bag.state.yaw }
  }
  drawnPosition.lerpVectors(bag.prevPosition, drawnPosition, blend)
  drawnOrientation.slerpQuaternions(bag.prevOrientation, stepOrientation, blend)
  const turn = Math.atan2(Math.sin(bag.state.yaw - bag.prevYaw), Math.cos(bag.state.yaw - bag.prevYaw))
  return { position: drawnPosition, orientation: drawnOrientation, yaw: bag.prevYaw + turn * blend }
}

/**
 * Keeps Ginny from ever being stuck (src/game/unstick.ts): checks a spot she has just been
 * put on, moves her on request, and watches for the rest. True while it is holding her.
 */
function keepFree(bag: SimBag, world: RescueWorld, dt: number, power: number, config: FlightConfig): boolean {
  const campaign = useCampaign.getState()
  if (bag.spawned) {
    bag.spawned = false
    const { rescue, spot } = rescueSpawn(bag.rescue, campaign.live.spawn, world)
    bag.rescue = rescue
    const lift = spot.how === 'pad' ? padSpawnLift : 0
    bag.state = createFlightState({ position: { ...spot.position, y: spot.position.y + lift }, yaw: spot.yaw })
    // Down on all four feet now, not with a jolt in the first moment of play.
    if (spot.how !== 'pad') world.solids.settle(bag.state, world.terrain, config)
    rememberPose(bag, bag.state)
    // A new game has no spot to correct; anything else moved is written back, so it stays moved.
    if (campaign.live.spawn && (spot.how === 'near' || spot.how === 'percy')) {
      campaign.moveSpawn({ ...spot.position, yaw: spot.yaw })
      campaign.notify(spot.how === 'percy' ? unstickText.besidePercy : unstickText.spawn)
    }
  }
  if (takeUnstickRequest()) {
    const { rescue, ok } = askRescue(bag.rescue, bag.state, world)
    bag.rescue = rescue
    // Wrecked, the restart is on its way already.
    if (!bag.state.crashed) campaign.notify(!ok ? unstickText.flying : rescue.move?.to.how === 'near' ? unstickText.asked : unstickText.besidePercy)
  }
  const step = stepRescue(bag.rescue, bag.state, { dt, power, padOut: bag.pad != null && padOpen(bag.pad) }, world)
  bag.rescue = step.rescue
  if (step.began) {
    const { reason, to } = step.began
    campaign.notify(reason === 'under-pad' ? unstickText.toPad : to === 'percy' ? unstickText.besidePercy : unstickText.freed)
  }
  if (!step.state) return false
  bag.state = step.state
  // Drawn exactly where it is: nothing to blend between physics steps while she is carried.
  rememberPose(bag, bag.state)
  return true
}

const lastMission = missions.find((def) => def.ending)?.id

function lastMissionOpen(): boolean {
  return useCampaign.getState().live.missions.some((item) => item.id === lastMission && (item.status === 'available' || item.status === 'active'))
}

/** The ending begins in the vent, once the player is far enough down it on the last mission. */
function endingNear(state: FlightState): boolean {
  if (terrain !== ventGround || !state.airborne || state.crashed) return false
  return lastMissionOpen() && ventAlong(state.position).along > ventFailAt
}

/**
 * Deep in the vent Ginny sparks, the lights and motors stutter, and then the power is gone: she
 * falls, turning over, off the walls and onto the floor, where the film takes over. True while it runs.
 */
function stepFailure(bag: SimBag, dt: number): boolean {
  if (!finaleOn() && endingNear(bag.state)) {
    startFailing()
    play('short')
    rumble('crash')
  }
  if (useFinale.getState().phase !== 'failing') return false
  const live = finaleLive
  const { state } = bag
  live.time += dt
  bag.autoLand = noAutoLand
  const spent = Math.min(1, live.time / endingTuning.stutter)
  finaleSparks(state, dt, live.dead ? 0.25 : 0.5 + spent)
  // Whatever is in the rock flares as it draws the power out of her.
  veinGlow.value = 1 + 2.6 * Math.min(1, live.time / endingTuning.stutter) * Math.exp(-Math.max(0, live.time - endingTuning.stutter) / 2.5)
  const { batteryWh } = useCampaign.getState().live
  if (!live.dead) {
    live.lamp = Math.random() < 0.35 + 0.5 * spent ? 0.05 : 1
    useCampaign.setState({ live: { ...useCampaign.getState().live, batteryWh: batteryWh * Math.exp(-dt * (0.6 + 5 * spent)) } })
    if (spent < 1) return true
    live.dead = true
    live.lamp = 0
    useCampaign.setState({ live: { ...useCampaign.getState().live, batteryWh: 0 } })
    play('short')
    play('batteryDead')
    // Down like a wreck, tumbling, but in one piece.
    state.crashed = true
    state.crashReason = 'leg'
    state.spin = { x: 1.5, y: 0.7, z: -1.1 }
    return true
  }
  const fallen = live.time - endingTuning.stutter
  const down = state.position.y < ventFloor + 3.4 && Math.abs(state.velocity.y) < 5
  if ((fallen > 1 && down) || fallen > endingTuning.longestFall) {
    play('crash')
    rumble('crash')
    startFilm()
  }
  return true
}

function resetCraft(bag: SimBag) {
  // Not the vent Ginny may have been in until now, or the spawn would be put at its depth.
  terrain = surface
  bag.state = craftAtSpawn()
  bag.spawned = true
  rememberPose(bag, bag.state)
  bag.accumulator = 0
  bag.load = null
  bag.boost = coldBoost
  bag.crashTimer = 0
  bag.efficiency = createEfficiencyMeter()
  bag.terminated = -1
  bag.explored = null
  bag.lookYaw = 0
  bag.lookPitch = 0
  bag.lookIdle = Number.POSITIVE_INFINITY
  bag.cameraHeadingDeg = 0
  resetGimbal(bag)
  setWorkshopOpen(false)
}

function resetGimbal(bag: SimBag) {
  bag.cameraTilt = cameraTuning.droneTilt
  bag.cameraPan = 0
  bag.zoom = 1
}

/** Ginny as the landing laser needs her (LaserCraft). */
function landingCraft(state: SimBag['state']) {
  return {
    airborne: state.airborne,
    crashed: state.crashed,
    speed: Math.hypot(state.velocity.x, state.velocity.z),
  }
}

/**
 * Swing the chase camera back behind the craft only while a flight control is held,
 * so forward always tips away from view. After a mouse orbit it waits
 * `recenterDelay` seconds, so looking around is not immediately pulled back.
 * With no stick input it stays where the mouse put it.
 */
function recenterLook(
  bag: SimBag,
  frame: {
    lookX: number
    lookY: number
    stick: { pitch: number; roll: number; yaw: number; collective: number }
  },
  dt: number,
) {
  if (frame.lookX !== 0 || frame.lookY !== 0) return
  if (bag.lookIdle < cameraTuning.recenterDelay) return
  const { stick } = frame
  const steering = stick.pitch !== 0 || stick.roll !== 0 || stick.yaw !== 0 || stick.collective !== 0
  if (!steering) return
  // Take the short way round after a long orbit.
  bag.lookYaw = Math.atan2(Math.sin(bag.lookYaw), Math.cos(bag.lookYaw))
  const keep = Math.exp(-dt * cameraTuning.recenterRate)
  bag.lookYaw *= keep
  bag.lookPitch *= keep
}

/**
 * Where the view camera is looking on the ground plane. Straight up or down
 * has no horizontal look: the onboard gimbal uses yaw and pan, chase uses the
 * orbit, and free fly keeps the last heading.
 */
function viewHeadingDeg(camera: Camera, bag: SimBag, yaw: number): number {
  camera.getWorldDirection(lookDir)
  if (Math.hypot(lookDir.x, lookDir.z) >= 0.08) return headingFromLook(lookDir.x, lookDir.z)
  if (cameraDetached()) return bag.cameraHeadingDeg
  if (bag.cameraMode === 'drone') return wrapDegrees(headingFromYaw(yaw) + (bag.cameraPan * 180) / Math.PI)
  return headingFromYaw(yaw + bag.lookYaw)
}

function placeCamera(
  camera: Camera,
  state: { orientation: { x: number; y: number; z: number; w: number }; yaw: number; damage: { apart: boolean } },
  focus: { x: number; y: number; z: number },
  mode: CameraMode,
  dt: number,
  chaseDistance: number,
  chaseHeight: number,
  /** How far below Ginny to aim, for the load on the winch or the spot she is landing on. */
  lower: number,
  lookYaw: number,
  lookPitch: number,
  cameraTilt: number,
  cameraPan: number,
) {
  const view = state.damage.apart ? 'chase' : mode
  if (view === 'drone') {
    // Gimbal on the nose: tilt turns the view from straight ahead to straight down.
    // On screen it is exactly the camera photos come from.
    aimOnboard(camera, focus, state.orientation, cameraTilt, cameraPan)
    return
  }

  const aimY = placeChase(focus, state.yaw + lookYaw, lookPitch, chaseDistance, chaseHeight, lower)
  camera.up.set(0, 1, 0)
  camera.position.lerp(desiredCam, 1 - Math.exp(-dt * cameraTuning.follow))
  // Never below the ground, even while catching up.
  const floor = cameraFloor(camera.position.x, camera.position.z)
  if (camera.position.y < floor) camera.position.y = floor
  if (terrain === ventGround) camera.position.copy(keepInVent(camera.position))
  camera.lookAt(focus.x, aimY, focus.z)
}

/** Puts `desiredCam` where the chase orbit has the camera, held up by the ground, and returns the height it looks at over Ginny. */
function placeChase(
  focus: { x: number; y: number; z: number },
  orbitYaw: number,
  lookPitch: number,
  chaseDistance: number,
  chaseHeight: number,
  lower: number,
): number {
  const horizontal = chaseDistance * Math.cos(lookPitch)
  desiredCam.set(
    focus.x + Math.sin(orbitYaw) * horizontal,
    focus.y + chaseHeight + Math.sin(lookPitch) * chaseDistance,
    focus.z + Math.cos(orbitYaw) * horizontal,
  )
  // Where the orbit would put the camera, before the ground holds it up.
  aimFrom.copy(desiredCam)
  if (terrain === ventGround) {
    // The walls press it in toward Ginny instead.
    desiredCam.copy(keepInVent(desiredCam))
    return focus.y + cameraTuning.lookHeight - lower
  }
  const sunk = cameraFloor(desiredCam.x, desiredCam.z) - desiredCam.y
  if (sunk > 0) {
    // Pressed into the ground: slide in toward Ginny along the ground, and look up past her.
    const pulled = Math.max(cameraTuning.minChaseDistance, horizontal - sunk * cameraTuning.groundPull)
    const keep = horizontal > 0 ? Math.min(1, pulled / horizontal) : 1
    desiredCam.x = focus.x + (desiredCam.x - focus.x) * keep
    desiredCam.z = focus.z + (desiredCam.z - focus.z) * keep
    desiredCam.y = cameraFloor(desiredCam.x, desiredCam.z)
  }
  // Held up by the ground, the aim rises by as much as the camera was lifted: looking up past Ginny.
  return focus.y + cameraTuning.lookHeight - lower + Math.max(0, desiredCam.y - aimFrom.y)
}
