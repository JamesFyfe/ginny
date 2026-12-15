import { useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { Vector3, type Camera, type Group, type Mesh } from 'three'
import { rockAssets } from '../config/rocks.ts'
import { campaignTuning } from '../config/campaign.ts'
import {
  cameraTuning,
  presentation,
  roverPlacement,
  spawnKeepOuts,
  terrainTuning,
  type FlightViewConfig,
} from '../config/tuning.ts'
import {
  advanceFlight,
  createFlightState,
  flightFixedDt,
  flightReadout,
  rotorPowerWatts,
  zeroFlightInput,
  type ControlMode,
  type FlightState,
} from '../game/flight.ts'
import { createWorldObstacles, type ObstacleIndex } from '../game/obstacles.ts'
import { axesFromQuat } from '../game/quat.ts'
import { terrainHeight, createTerrain } from '../game/terrain.ts'
import { clamp } from '../game/vec.ts'
import { focusPoint } from '../game/wreck.ts'
import { Drone } from './Drone.tsx'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud, type CameraMode } from './hud.ts'
import { Rover } from './Rover.tsx'
import { Terrain } from './Terrain.tsx'
import { useFlightInput } from './useFlightInput.ts'

type SimBag = {
  state: FlightState
  accumulator: number
  controlMode: ControlMode
  cameraMode: CameraMode
  lookYaw: number
  lookPitch: number
  crashTimer: number
}

const terrain = createTerrain(terrainTuning)
const desiredCam = new Vector3()

type FlightWorldProps = {
  groundColor: string
  view: FlightViewConfig
}

export function FlightWorld({ groundColor, view }: FlightWorldProps) {
  const sim = useRef<SimBag>({
    state: createFlightState(),
    accumulator: 0,
    controlMode: 'assisted',
    cameraMode: 'chase',
    lookYaw: 0,
    lookPitch: 0,
    crashTimer: 0,
  })
  const readInput = useFlightInput()
  const drone = useRef<Group>(null)
  const shadow = useRef<Mesh>(null)
  const rotorSpeed = useRef(0)
  const flight = useRef(createFlightState())
  const obstacles = useRef<ObstacleIndex | null>(null)
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    let live = true
    void createWorldObstacles(terrainTuning, rockAssets, roverPlacement, spawnKeepOuts).then((index) => {
      if (!live) {
        index.solids?.free()
        return
      }
      obstacles.current = index
    })
    return () => {
      live = false
      obstacles.current?.solids?.free()
      obstacles.current = null
    }
  }, [])

  useLayoutEffect(() => {
    camera.position.set(0, cameraTuning.chaseHeight, cameraTuning.chaseDistance)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, cameraTuning.lookHeight, 0)
  }, [camera])

  useFrame((_, dt) => {
    const bag = sim.current
    const frame = readInput.current()
    const campaign = useCampaign.getState()
    if (frame.cameraEdge) bag.cameraMode = bag.cameraMode === 'chase' ? 'drone' : 'chase'
    if (frame.modeEdge) bag.controlMode = bag.controlMode === 'assisted' ? 'manual' : 'assisted'
    if (frame.resetEdge) {
      campaign.restore()
      resetCraft(bag)
    }
    if (useCampaign.getState().spoolDown) {
      bag.state.collective = 0
      bag.state.rotorSpeed = 0
      bag.state.assistedClimb = 0
      useCampaign.setState({ spoolDown: false })
    }
    if (bag.cameraMode === 'chase') {
      bag.lookYaw -= frame.lookX * cameraTuning.lookSensitivity
      bag.lookPitch = clamp(
        bag.lookPitch + frame.lookY * cameraTuning.lookSensitivity,
        cameraTuning.lookPitchMin,
        cameraTuning.lookPitchMax,
      )
    }

    const config = view.flight
    if (bag.state.crashed) {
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
    const stick = bag.state.crashed
      ? zeroFlightInput()
      : {
          ...frame.stick,
          controlMode: bag.controlMode,
          collective: batteryDead ? -1 : frame.stick.collective,
        }
    const world = obstacles.current
    if (!world) return
    const advanced = advanceFlight(bag.state, stick, dt, bag.accumulator, config, terrain, world)
    bag.state = advanced.state
    bag.accumulator = advanced.accumulator

    const state = bag.state
    const range = roverRange(state.position)
    if (!state.crashed) {
      const simulatedDt = Math.min(Math.max(dt, 0), flightFixedDt * 8)
      useCampaign.getState().tick({
        dt: simulatedDt,
        drawWatts: rotorPowerWatts(state.rotorSpeed, config),
        roverDistance: range.radio,
      })
      if (frame.photoEdge) {
        const readout = flightReadout(state, config, terrain)
        useCampaign.getState().shutter(readout.agl, state.airborne, bag.cameraMode === 'drone')
      }
      useCampaign.getState().noteVisit(range.horizontal, !state.airborne)
    }

    flight.current = state
    const focus = focusPoint(state)
    const group = drone.current
    if (group) {
      group.position.set(state.position.x, state.position.y, state.position.z)
      group.quaternion.set(state.orientation.x, state.orientation.y, state.orientation.z, state.orientation.w)
    }
    rotorSpeed.current = state.crashed ? 0 : state.rotorSpeed
    placeShadow(shadow.current, state, focus)
    placeCamera(
      camera,
      state,
      focus,
      bag.cameraMode,
      dt,
      view.chaseDistance,
      view.chaseHeight,
      bag.lookYaw,
      bag.lookPitch,
    )
    useFlightHud.setState({
      ...flightReadout(state, config, terrain),
      cameraMode: bag.cameraMode,
      controlMode: bag.controlMode,
      gamepad: frame.gamepad,
      grounded: !state.airborne && !state.crashed,
      nearRover: range.horizontal <= campaignTuning.roverRadius,
      roverDistance: range.radio,
      horizontalToRover: range.horizontal,
    })
  })

  return (
    <>
      <Terrain color={groundColor} />
      <group ref={drone}>
        <Suspense fallback={null}>
          <Drone rotorSpeed={rotorSpeed} flight={flight} />
        </Suspense>
      </group>
      <Suspense fallback={null}>
        <group
          position={[
            roverPlacement.x,
            terrainHeight(roverPlacement.x, roverPlacement.z, terrainTuning),
            roverPlacement.z,
          ]}
          rotation={[0, roverPlacement.yaw, 0]}
        >
          <Rover />
        </group>
      </Suspense>
      {/* Blob until shadow maps exist. Rotor dust can read this same height and rotorSpeed. */}
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.75, 24]} />
        <meshBasicMaterial color="#2c2c2c" transparent opacity={0.4} depthWrite={false} />
      </mesh>
    </>
  )
}

function roverRange(position: { x: number; y: number; z: number }) {
  const x = position.x - roverPlacement.x
  const z = position.z - roverPlacement.z
  const y = position.y - terrainHeight(roverPlacement.x, roverPlacement.z, terrainTuning)
  return { radio: Math.hypot(x, y, z), horizontal: Math.hypot(x, z) }
}

function resetCraft(bag: SimBag) {
  bag.state = createFlightState()
  bag.accumulator = 0
  bag.crashTimer = 0
  bag.lookYaw = 0
  bag.lookPitch = 0
}

function placeShadow(shadow: Mesh | null, state: FlightState, focus: { x: number; y: number; z: number }) {
  if (!shadow) return
  const ground = terrainHeight(focus.x, focus.z, terrainTuning)
  const agl = Math.max(0, focus.y - ground)
  const fade = Math.min(1, agl / 22)
  shadow.position.set(focus.x, ground + 0.06, focus.z)
  shadow.scale.setScalar(1 + fade * 1.6)
  const material = shadow.material
  if (!Array.isArray(material)) material.opacity = state.damage.apart ? 0 : 0.42 * (1 - fade * 0.85)
}

function placeCamera(
  camera: Camera,
  state: FlightState,
  focus: { x: number; y: number; z: number },
  mode: CameraMode,
  dt: number,
  chaseDistance: number,
  chaseHeight: number,
  lookYaw: number,
  lookPitch: number,
) {
  const axes = axesFromQuat(state.orientation)
  const view = state.damage.apart ? 'chase' : mode
  if (view === 'drone') {
    desiredCam.set(
      focus.x + axes.up.x * cameraTuning.droneHeight + axes.forward.x * cameraTuning.droneForward,
      focus.y + axes.up.y * cameraTuning.droneHeight + axes.forward.y * cameraTuning.droneForward,
      focus.z + axes.up.z * cameraTuning.droneHeight + axes.forward.z * cameraTuning.droneForward,
    )
    camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 16))
    camera.up.set(axes.up.x, axes.up.y, axes.up.z)
    camera.lookAt(
      camera.position.x + axes.forward.x * 4 - axes.up.x * 0.2,
      camera.position.y + axes.forward.y * 4 - axes.up.y * 0.2,
      camera.position.z + axes.forward.z * 4 - axes.up.z * 0.2,
    )
    return
  }

  const orbitYaw = state.yaw + lookYaw
  const horizontal = chaseDistance * Math.cos(lookPitch)
  desiredCam.set(
    focus.x + Math.sin(orbitYaw) * horizontal,
    focus.y + chaseHeight + Math.sin(lookPitch) * chaseDistance,
    focus.z + Math.cos(orbitYaw) * horizontal,
  )
  const minY = terrainHeight(desiredCam.x, desiredCam.z, terrainTuning) + 0.55
  if (desiredCam.y < minY) desiredCam.y = minY
  camera.up.set(0, 1, 0)
  camera.position.lerp(desiredCam, 1 - Math.exp(-dt * cameraTuning.follow))
  camera.lookAt(focus.x, focus.y + cameraTuning.lookHeight, focus.z)
}
