import { useFrame, useThree } from '@react-three/fiber'
import { Suspense, useLayoutEffect, useRef } from 'react'
import { Vector3, type Camera, type Group, type Mesh } from 'three'
import {
  cameraTuning,
  presentation,
  roverPlacement,
  terrainTuning,
  type FlightViewConfig,
} from '../config/tuning.ts'
import {
  advanceFlight,
  bodyAxes,
  createFlightState,
  flightReadout,
  type ControlMode,
  type FlightState,
} from '../game/flight.ts'
import { terrainHeight, createTerrain } from '../game/terrain.ts'
import { clamp } from '../game/vec.ts'
import { Drone } from './Drone.tsx'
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
  const camera = useThree((state) => state.camera)

  useLayoutEffect(() => {
    camera.position.set(0, cameraTuning.chaseHeight, cameraTuning.chaseDistance)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, cameraTuning.lookHeight, 0)
  }, [camera])

  useFrame((_, dt) => {
    const bag = sim.current
    const frame = readInput.current()
    if (frame.cameraEdge) bag.cameraMode = bag.cameraMode === 'chase' ? 'drone' : 'chase'
    if (frame.modeEdge) bag.controlMode = bag.controlMode === 'assisted' ? 'manual' : 'assisted'
    if (frame.resetEdge) resetCraft(bag)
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
      if (bag.crashTimer >= presentation.crashHoldSeconds) resetCraft(bag)
    } else {
      bag.crashTimer = 0
      const advanced = advanceFlight(
        bag.state,
        { ...frame.stick, controlMode: bag.controlMode },
        dt,
        bag.accumulator,
        config,
        terrain,
      )
      bag.state = advanced.state
      bag.accumulator = advanced.accumulator
    }

    const state = bag.state
    const group = drone.current
    if (group) {
      group.position.set(state.position.x, state.position.y, state.position.z)
      group.rotation.set(state.pitch, state.yaw, state.roll, 'YXZ')
    }
    rotorSpeed.current = state.crashed ? 0 : state.rotorSpeed
    placeShadow(shadow.current, state)
    placeCamera(
      camera,
      state,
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
    })
  })

  return (
    <>
      <Terrain color={groundColor} />
      <group ref={drone}>
        <Suspense fallback={null}>
          <Drone rotorSpeed={rotorSpeed} />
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

function resetCraft(bag: SimBag) {
  bag.state = createFlightState()
  bag.accumulator = 0
  bag.crashTimer = 0
  bag.lookYaw = 0
  bag.lookPitch = 0
}

function placeShadow(shadow: Mesh | null, state: FlightState) {
  if (!shadow) return
  const ground = terrainHeight(state.position.x, state.position.z, terrainTuning)
  const agl = Math.max(0, state.position.y - ground)
  const fade = Math.min(1, agl / 22)
  shadow.position.set(state.position.x, ground + 0.06, state.position.z)
  shadow.scale.setScalar(1 + fade * 1.6)
  const material = shadow.material
  if (!Array.isArray(material)) material.opacity = 0.42 * (1 - fade * 0.85)
}

function placeCamera(
  camera: Camera,
  state: FlightState,
  mode: CameraMode,
  dt: number,
  chaseDistance: number,
  chaseHeight: number,
  lookYaw: number,
  lookPitch: number,
) {
  const axes = bodyAxes(state.pitch, state.roll, state.yaw)
  if (mode === 'drone') {
    desiredCam.set(
      state.position.x + axes.up.x * cameraTuning.droneHeight + axes.forward.x * cameraTuning.droneForward,
      state.position.y + axes.up.y * cameraTuning.droneHeight + axes.forward.y * cameraTuning.droneForward,
      state.position.z + axes.up.z * cameraTuning.droneHeight + axes.forward.z * cameraTuning.droneForward,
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
    state.position.x + Math.sin(orbitYaw) * horizontal,
    state.position.y + chaseHeight + Math.sin(lookPitch) * chaseDistance,
    state.position.z + Math.cos(orbitYaw) * horizontal,
  )
  const minY = terrainHeight(desiredCam.x, desiredCam.z, terrainTuning) + 0.55
  if (desiredCam.y < minY) desiredCam.y = minY
  camera.up.set(0, 1, 0)
  camera.position.lerp(desiredCam, 1 - Math.exp(-dt * cameraTuning.follow))
  camera.lookAt(state.position.x, state.position.y + cameraTuning.lookHeight, state.position.z)
}
