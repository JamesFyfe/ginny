/**
 * Percy's arm collecting a sample from Ginny: the timeline of the gripper on its
 * turret (gripperTuning), and the rule for when the sample changes hands. Plain
 * numbers in and out; the scene poses the arm and gripper from it.
 */

import { campaignTuning } from '../config/campaign.ts'
import { gripperTuning } from '../config/rover.ts'

type GripTuning = Pick<typeof gripperTuning, 'extendSeconds' | 'gripSeconds' | 'retractSeconds'>

export type GripPose = {
  /** The rod, 0 drawn in .. 1 out at the sample box. */
  reach: number
  /** The fingers, 0 open .. 1 closed on the tube. */
  closed: number
  /** The tube is in the fingers. */
  holding: boolean
  /** Drawn back in with the tube: the sample is Percy's now. */
  done: boolean
}

/** Where the gripper is `seconds` after the arm got in place; before that (negative) it waits, drawn in and open. */
export function gripPose(seconds: number, tuning: GripTuning = gripperTuning): GripPose {
  const closing = seconds - tuning.extendSeconds
  const back = closing - tuning.gripSeconds
  return {
    reach: back > 0 ? 1 - smooth(back / tuning.retractSeconds) : smooth(seconds / tuning.extendSeconds),
    closed: smooth(closing / tuning.gripSeconds),
    holding: back >= 0,
    done: back >= tuning.retractSeconds,
  }
}

/**
 * What the arm is doing for the hand-over, told to each tick by the scene: `busy` with
 * another job, `reaching` for the sample, or `taken`: the gripper has it back at the turret.
 */
export type ArmReport = 'busy' | 'reaching' | 'taken'

/**
 * One tick of a collection. `ready`: parked on the pad, rotors stopped, a sample aboard
 * that fits the store. `seconds` counts how long the arm has been at it, back to 0
 * whenever Ginny is not ready, so leaving early keeps the sample. The hand-over is due
 * when the arm has taken it, or after collectTimeoutSeconds in case it never does.
 */
export function stepCollect(
  seconds: number,
  input: { ready: boolean; arm: ArmReport; dt: number },
  timeout: number = campaignTuning.collectTimeoutSeconds,
): { seconds: number; due: boolean } {
  if (!input.ready || input.arm === 'busy') return { seconds: 0, due: false }
  const next = seconds + Math.max(0, input.dt)
  return input.arm === 'taken' || next >= timeout ? { seconds: 0, due: true } : { seconds: next, due: false }
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
