import { create } from 'zustand'
import type { ControlMode, FlightReadout } from '../game/flight.ts'
import type { CameraView } from '../game/mission.ts'

export type CameraMode = 'chase' | 'drone'

export type HudState = FlightReadout & {
  cameraMode: CameraMode
  controlMode: ControlMode
  gamepad: boolean
  backend: string
  /** Skids down and not wrecked. The mission board uses this. */
  grounded: boolean
  nearRover: boolean
  roverDistance: number
  horizontalToRover: number
  /** Craft position on the ground plane, world metres. Mission readouts use it. */
  craftX: number
  craftZ: number
  /** Onboard camera tilt below the nose, degrees. */
  cameraTiltDeg: number
  /** Ginny's onboard camera, whichever view is on screen, for checking what is in the picture. */
  view: CameraView | null
  /** Height of the rover's middle, world metres. */
  roverY: number
  /** The flight is paused: the menu is open. */
  paused: boolean
  /** Near the edge of the world, or shut down for flying past it. */
  boundary: 'clear' | 'warn' | 'terminated'
}

export const useFlightHud = create<HudState>(() => ({
  agl: 0,
  speed: 0,
  verticalSpeed: 0,
  distance: 0,
  headingDeg: 0,
  tiltDeg: 0,
  rotor: 0,
  collective: 0,
  powerWatts: 0,
  airborne: false,
  crashed: false,
  crashReason: 'none',
  crashCause: 'none',
  sinkWarning: false,
  slideWarning: false,
  tiltWarning: false,
  cameraMode: 'chase',
  controlMode: 'assisted',
  gamepad: false,
  backend: 'Starting renderer…',
  grounded: true,
  nearRover: true,
  roverDistance: 4,
  horizontalToRover: 4,
  craftX: 0,
  craftZ: 0,
  cameraTiltDeg: 0,
  view: null,
  roverY: 0,
  paused: false,
  boundary: 'clear',
}))
