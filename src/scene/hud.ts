import { create } from 'zustand'
import type { ControlMode, FlightReadout } from '../game/flight.ts'
import type { CameraView, ShotDef, ShutterContext } from '../game/mission.ts'
import type { BoostState } from '../game/boost.ts'
import type { Cargo, WinchReport } from '../game/winch.ts'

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
  /** The automatic landing on Percy's pad: its button is up, or it is flying her (src/game/autoLand.ts). */
  autoLand: 'off' | 'offered' | 'landing'
  roverDistance: number
  horizontalToRover: number
  /** Craft position on the ground plane, world metres. Mission readouts use it. */
  craftX: number
  craftZ: number
  /** Where the view camera is looking, degrees clockwise from north. The compass uses this. */
  cameraHeadingDeg: number
  /** Onboard camera tilt below the nose, degrees. */
  cameraTiltDeg: number
  /** Onboard camera pan right of the nose, degrees. */
  cameraPanDeg: number
  /** Onboard camera zoom, ×, and the most the fitted camera allows. */
  cameraZoom: number
  maxZoom: number
  /** Campaign time Ginny was last in the air, s. -Infinity until she flies. */
  lastAirborneAt: number
  /** Ginny's onboard camera, whichever view is on screen, for checking what is in the picture. */
  view: CameraView | null
  /** Height of the rover's middle, world metres. */
  roverY: number
  /** In a dust storm, coming or overhead: how sheltered Ginny is from it, 0..1. */
  shelter: number
  /** The flight is paused: the menu is open. */
  paused: boolean
  /** Near the edge of the world, or shut down for flying past it. */
  boundary: 'clear' | 'warn' | 'terminated'
  /** The Boost motors and how long their burst is, with them fitted (src/game/boost.ts). */
  boost: { state: BoostState; seconds: number } | null
  /** The load on the winch, or the bare hook, with the winch fitted (src/game/winch.ts). */
  winch: (WinchReport & { height: number; cargo: Pick<Cargo, 'kind' | 'left'> | null }) | null
  /** Smoothed energy per distance, Wh/km, or null while hovering or parked (src/game/efficiency.ts). */
  whPerKm: number | null
  /** The best steady-cruise Wh/km for the fitted upgrades. */
  bestWhPerKm: number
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
  autoLand: 'off',
  roverDistance: 4,
  horizontalToRover: 4,
  craftX: 0,
  craftZ: 0,
  cameraHeadingDeg: 0,
  cameraTiltDeg: 0,
  cameraPanDeg: 0,
  cameraZoom: 1,
  maxZoom: 2,
  lastAirborneAt: Number.NEGATIVE_INFINITY,
  view: null,
  roverY: 0,
  shelter: 0,
  paused: false,
  boundary: 'clear',
  winch: null,
  boost: null,
  whPerKm: null,
  bestWhPerKm: 0,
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
    onPad: hud.onPad,
    crashed: hud.crashed,
    rover: { ...rover, y: hud.roverY },
    view: hud.view ?? undefined,
    roverWorking,
    roverDriving,
  }
}

/** "V to film", "P to take a spectrometer reading": which key counts for `shot`, and what it does. */
export function shutterVerb(shot: ShotDef): string {
  if (shot.work?.kind === 'film') return 'V to film'
  if (shot.sample === 'scoop') return 'F to scoop'
  if (shot.sample === 'drill') return 'F to drill'
  if (shot.instrument === 'spectrometer') return 'P to take a spectrometer reading'
  if (shot.instrument === 'radar') return 'P to record a radar pass'
  return 'P to capture'
}
