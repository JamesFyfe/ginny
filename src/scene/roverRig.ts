import { create } from 'zustand'
import { cleanTiming, gripperTuning, roverTuning } from '../config/rover.ts'
import { gripPose, type ArmReport, type GripPose } from '../game/collect.ts'
import { upgradeById, type UpgradePart } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'

/**
 * What the rover model needs each frame that only FlightWorld knows. Written there,
 * read by Rover.tsx. Plain mutable data: nothing renders from it through React.
 */
export const roverLive = {
  /** Per wheel, in roverWheels order: travel above (+) the body's plane, metres. */
  wheelOffsets: [0, 0, 0, 0, 0, 0] as number[],
  /** Metres along the route, for wheel spin. */
  distance: 0,
  /** Yaw change per metre along the route here, for steering the corner wheels. */
  curvature: 0,
  /** Radians turned in place on visits to Ginny, for each wheel's roll; when it last turned, seconds (performance clock). */
  turnSpin: 0,
  turnAt: -Infinity,
  /** Ginny's solar panel in world space, for the cleaning arm. */
  panel: { x: 0, y: 0, z: 0 },
  /** Percy's place on the ground in world space, for its shadow (MarsSky.tsx). */
  percy: { x: 0, y: 0, z: 0 },
  /** Ginny's feet (craft origin) and attitude in world space, for the install arm. */
  craft: { x: 0, y: 0, z: 0 },
  craftQuat: { x: 0, y: 0, z: 0, w: 1 },
  /** Where the gripper has the part being fitted, in Ginny's frame. Written by Rover.tsx. */
  partHeld: { x: 0, y: 0, z: 0 },
  /** How much dust is on Ginny's panel, 0..1, for the dust it blows off. */
  panelDust: 0,
  /** How fast the arm's busiest joint is turning, rad/s, for the servo sound. */
  armSpeed: 0,
  /** Ginny is parked in reach, rotors stopped, and not full: the charge arm reaches over to plug in. */
  charging: false,
  /** How far the charge arm is through plugging in, 0..1 (the campaign's charge link). */
  chargeLink: 0,
  /** Watts flowing from Percy through the charge arm; 0 until it is plugged in. */
  percyWatts: 0,
  /** Percy's deck pad, 0 folded away .. 1 open (src/game/padDeploy.ts). Written by FlightWorld. */
  padShare: 0,
  /** Ginny is on the ground: the pad's green landing lights go out. */
  ginnyLanded: true,
  /** How fast the pad's busiest joint is turning, rad/s, for the servo sound. Written by deckPad.ts. */
  padSpeed: 0,
  /** Percy has the sample tube in its gripper: it shows until the arm is folded away. */
  tubeHeld: false,
  /** The arm model is folded away. For show only: drive permission never waits on it. */
  armStowed: true,
  /** How fast the mast head (and high-gain antenna) is turning, rad/s, for its servo sound. */
  mastSpeed: 0,
  /** Ginny is close enough for the mast to notice her. */
  mastWatching: false,
  /** Goes up by one each time Percy chirps at having Ginny back (Rover.tsx). */
  chirps: 0,
  /** Set by roverPace: the head should face straight ahead as Percy sets off, until it is up to speed. */
  mastFaceAhead: false,
  /** Written by Rover.tsx: the head is facing straight ahead (true when there is no head to turn). */
  mastAhead: true,
}

/** Real seconds Percy counts as driving after it last moved: the campaign moves it in small steps. */
const drivingHoldSeconds = 0.6
let movedAt = -Infinity
let lastDistance: number | null = null

/** FlightWorld, each frame: where Percy is along its route, so a picture can tell whether it is driving. */
export function noteRoverDistance(distance: number, at = now()) {
  if (lastDistance != null && distance > lastDistance + 1e-4) movedAt = at
  lastDistance = distance
}

/** Percy is rolling along its route right now (not parked, not at a science stop). */
export function roverDriving(at = now()): boolean {
  return at - movedAt < drivingHoldSeconds
}

/**
 * Percy's arm working on Ginny: blowing the panel clean, or collecting her sample.
 * `reachedAt` is when the tool got to her (or the reach timed out); the puff or the
 * grab only starts then, so the arm is always seen to get there first, however long
 * the unfold takes. Times are on the arm's own clock, which the menu stops.
 */
type ArmJob = { kind: 'clean' | 'handover'; started: number; applied: boolean; reachedAt: number | null } | null

/**
 * Percy's arm cleaning Ginny's panel or taking a sample. Science stops come from the
 * campaign's rover state instead. `queued` is an upgrade bought while the arm was
 * busy cleaning: the workshop fits it as soon as the arm is free.
 */
export const useRoverArm = create<{ job: ArmJob; queued: string | null }>(() => ({ job: null, queued: null }))

/** Buy this upgrade once the arm's current job is done. */
export function queueUpgrade(id: string | null) {
  useRoverArm.setState({ queued: id })
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() / 1000 : performance.now() / 1000
}

let armClock = 0

/** FlightWorld, each frame the world runs: the arm's jobs are timed on this, so a pause holds them. */
export function tickArmClock(dt: number) {
  armClock += Math.min(Math.max(dt, 0), 0.1)
}

export function startCleaning() {
  roverLive.tubeHeld = false
  useRoverArm.setState({ job: { kind: 'clean', started: armClock, applied: false, reachedAt: null } })
}

/** The arm reaches over to collect the sample. It stays Ginny's until the gripper has it (armReport). */
export function startHandOverArm() {
  roverLive.tubeHeld = false
  useRoverArm.setState({ job: { kind: 'handover', started: armClock, applied: false, reachedAt: null } })
}

/** The campaign has moved the sample to Percy: the arm folds away with the tube. */
export function finishHandOverArm() {
  if (armJobKind() !== 'handover') return
  roverLive.tubeHeld = true
  useRoverArm.setState({ job: null })
}

/** The grab under way (collect.ts), waiting drawn in until the arm is in place; null with no hand-over. */
export function handOverGrip(): GripPose | null {
  const job = useRoverArm.getState().job
  if (job?.kind !== 'handover') return null
  if (job.reachedAt != null) return gripPose(armClock - job.reachedAt)
  if (armClock - job.started >= gripperTuning.reachTimeout) markArmReached()
  return gripPose(0)
}

/** What the arm is doing for the hand-over, for the campaign's tick. */
export function armReport(): ArmReport {
  const grip = handOverGrip()
  return !grip ? 'busy' : grip.done ? 'taken' : 'reaching'
}

export function cancelCleaning() {
  if (useRoverArm.getState().job) useRoverArm.setState({ job: null })
}

/** Rover.tsx: the tool is at Ginny (or as close as it will get). Starts the puff or the grab. */
export function markArmReached() {
  const job = useRoverArm.getState().job
  if (job && job.reachedAt == null) useRoverArm.setState({ job: { ...job, reachedAt: armClock } })
}

/**
 * Seconds into the cleaning on cleanTiming's timeline, or null when the arm is not cleaning. The reach
 * holds just short of blowStart until the tool gets there (or reachTimeout passes);
 * from then on it runs at the clock's pace.
 */
export function cleaningElapsed(): number | null {
  const job = useRoverArm.getState().job
  if (job?.kind !== 'clean') return null
  const t = armClock
  if (job.reachedAt == null) {
    if (t - job.started < cleanTiming.reachTimeout) return Math.min(t - job.started, cleanTiming.blowStart - 0.01)
    markArmReached()
    return cleanTiming.blowStart
  }
  return cleanTiming.blowStart + (t - job.reachedAt)
}

/** The arm job under way, or null. */
export function armJobKind(): 'clean' | 'handover' | null {
  return useRoverArm.getState().job?.kind ?? null
}

/** How much of the panel's dust the puff has taken off so far, 0..1, for drawing it. */
export function cleaningRemoved(): number {
  if (armJobKind() !== 'clean') return 0
  const t = cleaningElapsed()
  if (t == null) return 0
  const span = cleanTiming.blowEnd - cleanTiming.blowStart
  return Math.min(1, Math.max(0, (t - cleanTiming.blowStart) / span))
}

export function markCleaningApplied() {
  const job = useRoverArm.getState().job
  if (job && !job.applied) useRoverArm.setState({ job: { ...job, applied: true } })
}

let resumeAt = 0

/**
 * Percy sets its own work aside while an upgrade is being fitted or the arm is
 * cleaning Ginny, and for a few seconds after that is done. The workshop window
 * itself does not hold it.
 */
export function roverTaskHeld(): boolean {
  const fitting = installing()
  const busy = (fitting != null && !fitting.software) || useRoverArm.getState().job != null
  const t = now()
  if (busy) resumeAt = t + roverTuning.resumeSeconds
  return busy || t < resumeAt
}

let startup: { phase: 'face'; since: number } | { phase: 'ramp'; since: number } | null = null
let stopping: { since: number; from: number } | null = null
let lastPace = 1

/**
 * Percy's drive speed this frame as a share of full, 0..1. Held for Ginny (a job for
 * the arm, `waiting` for her beside it, or the pad out for her: `padHold`) it eases down
 * to a stop over stopRampSeconds. After that it does not jump straight back to speed: it
 * turns its head to face ahead, then eases up to full over startRampSeconds. At a science
 * stop it already stands still: its work just stops and resumes.
 */
export function roverPace(atScienceStop: boolean, waiting = false, padHold = false): number {
  const t = now()
  const held = roverTaskHeld() || waiting
  if (held && atScienceStop) {
    stopping = null
    startup = null
    lastPace = 0
    roverLive.mastFaceAhead = false
    return 0
  }
  if (held || padHold) {
    startup = atScienceStop ? null : { phase: 'face', since: t }
    roverLive.mastFaceAhead = false
    if (!stopping) stopping = { since: t, from: lastPace }
    const share = Math.min(1, (t - stopping.since) / roverTuning.stopRampSeconds)
    lastPace = stopping.from * (1 - share * share * (3 - 2 * share))
    if (share >= 1) lastPace = 0
    return lastPace
  }
  stopping = null
  if (startup?.phase === 'face') {
    if (atScienceStop) startup = null
    else if (roverLive.mastAhead || t - startup.since >= roverTuning.faceAheadMaxSeconds) {
      startup = { phase: 'ramp', since: t }
    } else {
      roverLive.mastFaceAhead = true
      return 0
    }
  }
  if (startup?.phase !== 'ramp') {
    roverLive.mastFaceAhead = false
    lastPace = 1
    return 1
  }
  const share = (t - startup.since) / roverTuning.startRampSeconds
  // Keep looking where it is going until it is up to speed.
  roverLive.mastFaceAhead = share < 1
  if (share >= 1) {
    startup = null
    lastPace = 1
    return 1
  }
  // Ease in: gentle off the mark, a starting crawl so it visibly moves.
  lastPace = Math.max(0.05, share * share * (3 - 2 * share))
  return lastPace
}

/**
 * The upgrade Percy's arm is fitting and how far along it is, 0..1, or null. A leg
 * repair works on the legs (`repair`), with nothing new to grow on the model.
 * `waiting`: the arm is still on its way to her, and the fitting has not begun.
 * `software`: it comes over the radio, and the arm has nothing to do.
 */
export function installing(): { id: string; part: UpgradePart; progress: number; waiting: boolean; repair?: boolean; software?: boolean } | null {
  const run = useCampaign.getState().sleep
  if (run?.goal !== 'install') return null
  const waiting = run.reaching != null
  const progress = run.seconds > 0 ? Math.min(1, run.elapsed / run.seconds) : 1
  if (run.repair) return { id: 'repair-legs', part: 'legs', progress, waiting, repair: true }
  if (!run.upgradeId) return null
  const def = upgradeById(run.upgradeId)
  if (!def) return null
  return { id: def.id, part: def.part, progress, waiting, software: run.software }
}
