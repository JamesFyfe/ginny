import { create } from 'zustand'
import type { ControlMode, FlightReadout } from '../game/flight.ts'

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
}))
