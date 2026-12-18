import { create } from 'zustand'
import type { ControlMode, FlightReadout } from '../game/flight.ts'
import type { CameraView, ShotDef, ShutterContext } from '../game/mission.ts'

export type CameraMode = 'chase' | 'drone'

export type HudState = FlightReadout & {
  cameraMode: CameraMode
  controlMode: ControlMode
  gamepad: boolean
  backend: string
  /** Skids down and not wrecked. The mission board uses this. */
  grounded: boolean
  /** Parked on Percy's deck pad: the workshop, hand-over, charge, cleaning and the save work only here. */
  onPad: boolean
  roverDistance: number
  horizontalToRover: number
  /** Craft position on the ground plane, world metres. Mission readouts use it. */
  craftX: number
  craftZ: number
  /** Onboard camera tilt below the nose, degrees. */
  cameraTiltDeg: number
  /** Onboard camera pan right of the nose, degrees. */
  cameraPanDeg: number
  /** Campaign time Ginny was last in the air, s. -Infinity until she flies. */
  lastAirborneAt: number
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
  onPad: false,
  roverDistance: 4,
  horizontalToRover: 4,
  craftX: 0,
  craftZ: 0,
  cameraTiltDeg: 0,
  cameraPanDeg: 0,
  lastAirborneAt: Number.NEGATIVE_INFINITY,
  view: null,
  roverY: 0,
  paused: false,
  boundary: 'clear',
}))

/**
 * The shutter context the HUD can see: enough for the hints to judge a press of
 * P the way the shutter will (the campaign fills in equipment, light and sun).
 */
export function hudShutterContext(
  hud: HudState,
  rover: { x: number; z: number },
  roverWorking: boolean,
  roverDriving = false,
): ShutterContext {
  return {
    x: hud.craftX,
    z: hud.craftZ,
    yaw: 0,
    agl: hud.agl,
    airborne: hud.airborne,
    grounded: hud.grounded,
    crashed: hud.crashed,
    rover: { ...rover, y: hud.roverY },
    view: hud.view ?? undefined,
    roverWorking,
    roverDriving,
  }
}

/** "P to scoop", "P to take a spectrometer reading": what a counting press of P does for `shot`. */
export function shutterVerb(shot: ShotDef): string {
  if (shot.sample === 'scoop') return 'F to scoop'
  if (shot.sample === 'drill') return 'F to drill'
  if (shot.instrument === 'spectrometer') return 'P to take a spectrometer reading'
  if (shot.instrument === 'radar') return 'P to record a radar pass'
  return 'P to capture'
}
