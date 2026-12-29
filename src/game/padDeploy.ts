/**
 * Percy's deck pad folding away and fanning out (padDeployTuning, roverPadTuning).
 * Plain data in and out. `share` runs 0 folded away .. 1 open; Ginny can land on it
 * only at 1. The rendering reads the share for the arm, tube and fan (deckPad.ts).
 */

import { padDeployTuning } from '../config/rover.ts'
import type { MissionState } from './mission.ts'

export type PadDeploy = {
  /** 0 folded away .. 1 open. */
  share: number
  /** Opening (true) or folding away (false). */
  opening: boolean
}

export type PadDeployInput = {
  /** Ginny's distance from the pad's centre, metres, altitude included. */
  distance: number
  /** Ginny over the pad (a restart or a load puts her there): open at once. */
  overPad: boolean
  /** The pad is still locked away (padUnlocked): it stays folded however near she is, unless she loaded sitting on it. */
  locked?: boolean
  /** Real seconds since the last step. */
  dt: number
}

/** The mission that brings the pad into use. */
export const padMission = 'land-on-pad'

/** Percy keeps its pad folded until the mission to land on it has opened. */
export function padUnlocked(missions: readonly Pick<MissionState, 'id' | 'status'>[]): boolean {
  return missions.some((mission) => mission.id === padMission && mission.status !== 'locked')
}

type DeployTuning = Pick<typeof padDeployTuning, 'deployRadius' | 'stowRadius' | 'deploySeconds' | 'stowSeconds'>

type HoldTuning = Pick<typeof padDeployTuning, 'holdLeaveRadius' | 'holdReturnRadius' | 'turnBackRadius' | 'turnBackShare' | 'stowRadius'>

/** Whether Ginny has left the pad and turned back to it: Percy stops, and the automatic landing is offered. */
export type PadHold = {
  /** The farthest she has been from the pad since she was last on the ground, metres. */
  farthest: number
  /** She is coming back: Percy is holding for her. */
  holding: boolean
}

/** Where a session starts: open with Ginny near or on it, folded away otherwise. No animation. */
export function initialPadDeploy(input: Omit<PadDeployInput, 'dt'>, tuning: DeployTuning = padDeployTuning): PadDeploy {
  // An old save may have her parked on it already: then it stays out for her, locked or not.
  const opening = input.overPad || (!input.locked && input.distance <= tuning.deployRadius)
  return { share: opening ? 1 : 0, opening }
}

/** One step: opens as she comes within deployRadius, folds away past stowRadius, keeps going between. */
export function stepPadDeploy(deploy: PadDeploy, input: PadDeployInput, tuning: DeployTuning = padDeployTuning): PadDeploy {
  if (input.overPad && (!input.locked || deploy.share >= 1)) return { share: 1, opening: true }
  const opening =
    input.locked ? false : input.distance <= tuning.deployRadius ? true : input.distance >= tuning.stowRadius ? false : deploy.opening
  const dt = Math.max(0, input.dt)
  const share = opening
    ? Math.min(1, deploy.share + dt / tuning.deploySeconds)
    : Math.max(0, deploy.share - dt / tuning.stowSeconds)
  return { share, opening }
}

/** Open all the way: the pad's collision is on and she can land on it. */
export function padOpen(deploy: PadDeploy): boolean {
  return deploy.share >= 1
}

/** Where a session starts: not holding, and already away if she loaded far from the pad. */
export function initialPadHold(distance: number, overPad: boolean): PadHold {
  return { farthest: overPad ? 0 : distance, holding: false }
}

/**
 * Percy keeps driving after takeoff. Once she has gone past holdLeaveRadius and
 * comes back within holdReturnRadius, or turned back sooner (turnBackRadius) and halved her
 * distance, it holds while the pad is out, until she lands or goes far enough for the pad
 * to be put away. An automatic landing (`landing`,
 * autoLand.ts) holds it from the start.
 */
export function stepPadHold(
  hold: PadHold,
  input: { distance: number; grounded: boolean; deploy: PadDeploy; landing?: boolean },
  tuning: HoldTuning = padDeployTuning,
): PadHold {
  if (input.grounded) return { farthest: input.distance, holding: false }
  const farthest = Math.max(hold.farthest, input.distance)
  if (input.distance >= tuning.stowRadius) return { farthest, holding: false }
  const padOut = input.deploy.opening || input.deploy.share > 0
  const within =
    farthest > tuning.holdLeaveRadius ? tuning.holdReturnRadius
    : farthest >= tuning.turnBackRadius ? farthest * tuning.turnBackShare
    : 0
  const returning = padOut && input.distance <= within
  return { farthest, holding: hold.holding || returning || input.landing === true }
}

/** True while Percy should ease to a stop for Ginny's return. */
export function padHoldsRover(hold: PadHold): boolean {
  return hold.holding
}

/**
 * The share split into the three moves, each 0..1: the arm and tube rising from flat
 * to vertical, the tube swinging up level, and the fan (the turntable's turn, as a share
 * of the full circle).
 */
export function padDeployPhases(
  share: number,
  tuning: Pick<typeof padDeployTuning, 'riseShare' | 'swingShare'> = padDeployTuning,
): { rise: number; swing: number; fan: number } {
  const s = Math.min(1, Math.max(0, share))
  const fanStart = tuning.riseShare + tuning.swingShare
  return {
    rise: smooth(s / tuning.riseShare),
    swing: smooth((s - tuning.riseShare) / tuning.swingShare),
    fan: smooth((s - fanStart) / (1 - fanStart)),
  }
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
