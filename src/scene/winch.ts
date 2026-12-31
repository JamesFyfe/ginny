/**
 * The winch in the live game: steps the load (src/game/winchLoad.ts) with the flight, and
 * holds what the scene draws of it. Also the sandbox's "Try the winch", which hangs a load
 * on Ginny anywhere and never reaches the campaign.
 */
import { create } from 'zustand'
import type { RoverBody } from '../game/roverPad.ts'
import { padCentre } from '../game/roverPad.ts'
import { roverPadTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { updraftTuning, winchTuning, type WinchTuning } from '../config/winch.ts'
import type { Campaign } from '../game/campaign.ts'
import type { FlightConfig, FlightState } from '../game/flight.ts'
import { loadGround } from '../game/loadGround.ts'
import { isNight } from '../game/mission.ts'
import { axesFromQuat } from '../game/quat.ts'
import { sunAt } from '../game/time.ts'
import { updraftAt } from '../game/updraft.ts'
import { hasWinch } from '../game/upgrades.ts'
import type { Vec3 } from '../game/vec.ts'
import { cargoMass, type Cargo, type WinchReport } from '../game/winch.ts'
import { advanceLoad, loadSpeed, stowedLoad, winchAnchor, withLoad, type WinchLoad } from '../game/winchLoad.ts'
import type { HudState } from './hud.ts'
import { sandboxOn } from '../state/sandbox.ts'

/** The sandbox load is on. */
export const useWinchTrial = create<{ on: boolean }>(() => ({ on: false }))

export function toggleWinchTrial() {
  useWinchTrial.setState((state) => ({ on: !state.on }))
}

const trialOn = () => useWinchTrial.getState().on && sandboxOn()

/** What the sandbox hangs on: the weather station, the heaviest single load. */
const trialCargo: Pick<Cargo, 'kind' | 'left'> = { kind: 'station', left: 1 }

/** What the scene draws, set each frame. */
export const winchLive: {
  load: WinchLoad | null
  cargo: Pick<Cargo, 'kind' | 'left'> | null
  /** Height of the ground straight under the load. */
  floor: number
  /** Wind at Ginny, m/s, for the line. */
  wind: { x: number; z: number }
  /** The trial's load after the button let it go: it falls, lies there a while and is gone. */
  dropped: { x: number; y: number; z: number; vy: number; age: number } | null
} = { load: null, cargo: null, floor: 0, wind: { x: 0, z: 0 }, dropped: null }

const hookTuning: WinchTuning = { ...winchTuning, stowed: winchTuning.stowedHook }

/** What hangs on the hook now, the trial's load over the campaign's. */
function hanging(live: Campaign): Pick<Cargo, 'kind' | 'left'> | null {
  return trialOn() ? trialCargo : (live.cargo ?? null)
}

export type WinchFrame = {
  state: FlightState
  lower: boolean
  dt: number
  live: Campaign
  gravity: number
  /** Wind at Ginny, m/s, and what gusts and storms add on her, m/s². */
  wind: { x: number; z: number }
  shove: Vec3
  /** Percy's body, when its pad is open. */
  pad: RoverBody | null
}

/** Moves the load on after a flight step. Null with no winch fitted. */
export function stepWinchLoad(load: WinchLoad | null, frame: WinchFrame): WinchLoad | null {
  const { state, live, dt } = frame
  const cargo = hanging(live)
  if (winchLive.cargo && trialWas && !trialOn()) dropTrial(load)
  trialWas = trialOn()
  stepDropped(dt)
  winchLive.cargo = cargo
  if ((!hasWinch(live.owned) && !trialOn()) || state.damage.apart) return (winchLive.load = null)
  const tuning = cargo ? winchTuning : hookTuning
  const anchor = winchAnchor(state, axesFromQuat(state.orientation).up, tuning)
  const centre = frame.pad ? padCentre(frame.pad) : null
  const ground = loadGround(terrainTuning, anchor, centre ? { ...centre, radius: roverPadTuning.radius } : null)
  // Wound in with nothing on it, the hook just rides along.
  const idle = !cargo && !frame.lower && (!load || load.length <= tuning.stowed + 0.02)
  const at = load ?? stowedLoad(anchor, tuning)
  const next = idle
    ? { ...stowedLoad(anchor, tuning), carry: at.carry }
    : advanceLoad(at, anchor, frame.lower, dt, frame.gravity, { ground, wind: frame.wind, push: loadPush(at, frame) }, tuning)
  winchLive.floor = ground(next.position.x, next.position.y, next.position.z).floor
  winchLive.wind = frame.wind
  winchLive.load = next
  return next
}

let trialWas = false

const share = winchTuning.gustShare

function loadPush(load: WinchLoad, { shove, live }: WinchFrame): Vec3 {
  const rising = airOver(load.position, live)
  const k = updraftTuning.loadShare
  return {
    x: shove.x * share + (rising?.x ?? 0) * k,
    y: shove.y * share + (rising?.y ?? 0) * k,
    z: shove.z * share + (rising?.z ?? 0) * k,
  }
}

/** The warm air rising from the tube, at a place now. */
export function airOver(at: Vec3, live: Campaign): Vec3 | null {
  return updraftAt(at, live.absSeconds, isNight(sunAt(live.absSeconds, timeTuning).elevation), terrainTuning)
}

/** Ginny's flight config with the load's weight and pull. */
export function loadedFlight(flight: FlightConfig, load: WinchLoad | null, live: Campaign): FlightConfig {
  const cargo = hanging(live)
  return cargo ? withLoad(flight, load, cargoMass(cargo)) : flight
}

/** For the campaign's tick: where the load is. Nothing while the sandbox's own load hangs there. */
export function winchReport(load: WinchLoad | null): WinchReport | undefined {
  if (!load || trialOn()) return undefined
  return { ...load.position, length: load.length, speed: loadSpeed(load), resting: load.resting, wall: load.wall }
}

/** For the HUD: the same and the load's height, with something hanging or the line out. */
export function winchHud(load: WinchLoad | null): HudState['winch'] {
  if (!load) return null
  return {
    ...load.position,
    length: load.length,
    speed: loadSpeed(load),
    resting: load.resting,
    wall: load.wall,
    height: Math.max(0, load.position.y - winchLive.floor),
    cargo: winchLive.cargo,
  }
}

/** Loud knocks since the last call, m/s, for the sound. */
export function takeKnock(): number {
  const load = winchLive.load
  if (!load) return 0
  const { knock } = load
  load.knock = 0
  return knock
}

function dropTrial(load: WinchLoad | null) {
  if (load) winchLive.dropped = { ...load.position, vy: load.velocity.y, age: 0 }
}

/** How long a dropped trial load lies there, seconds. */
const liesFor = 20

function stepDropped(dt: number) {
  const item = winchLive.dropped
  if (!item) return
  item.age += dt
  item.vy -= 3.72 * dt
  const floor = loadGround(terrainTuning, item)(item.x, item.y, item.z).floor
  item.y = Math.max(floor, item.y + item.vy * dt)
  if (item.y <= floor) item.vy = 0
  if (item.age > liesFor) winchLive.dropped = null
}
