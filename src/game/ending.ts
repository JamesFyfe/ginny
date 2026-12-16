/**
 * The ending's timeline as plain maths (docs/story.md "The ending"): which
 * phase is on screen at time t, how far through it, and when skipping is
 * allowed. The scene in src/scene/Ending.tsx draws from this.
 */

import { endingPhases, endingTuning } from '../config/ending.ts'

export type EndingPhaseId = (typeof endingPhases)[number]['id']

export type EndingPhase = { readonly id: EndingPhaseId; readonly seconds: number }

export type EndingMoment = {
  phase: EndingPhaseId
  index: number
  /** Seconds into this phase. */
  local: number
  /** 0..1 through this phase; 0 on the card, which has no end. */
  progress: number
}

/** Seconds from the start to the end card. */
export function endingLength(phases: readonly EndingPhase[] = endingPhases): number {
  let total = 0
  for (const phase of phases) if (Number.isFinite(phase.seconds)) total += phase.seconds
  return total
}

/** Where the sequence is at `t` seconds. Before 0 is the start; past every timed phase is the last one. */
export function endingAt(t: number, phases: readonly EndingPhase[] = endingPhases): EndingMoment {
  let start = 0
  const time = Number.isFinite(t) ? Math.max(0, t) : t > 0 ? Infinity : 0
  for (let index = 0; index < phases.length; index += 1) {
    const phase = phases[index]!
    const end = start + phase.seconds
    const last = index === phases.length - 1
    if (time < end || last) {
      const local = Math.max(0, time - start)
      const progress = Number.isFinite(phase.seconds) && phase.seconds > 0 ? Math.min(1, local / phase.seconds) : 0
      return { phase: phase.id, index, local: Number.isFinite(local) ? local : 0, progress }
    }
    start = end
  }
  // Only reached with no phases.
  return { phase: 'card', index: 0, local: 0, progress: 0 }
}

/** Seconds from the start to where `id` begins. */
export function phaseStart(id: EndingPhaseId, phases: readonly EndingPhase[] = endingPhases): number {
  let start = 0
  for (const phase of phases) {
    if (phase.id === id) return start
    start += phase.seconds
  }
  return start
}

/** The skip key works once the opening has had a few seconds, and not on the card itself. */
export function canSkip(t: number, phases: readonly EndingPhase[] = endingPhases): boolean {
  return t >= endingTuning.skipAfter && endingAt(t, phases).phase !== 'card'
}

/** Play the ending when the last mission has just been completed, not on loading a save already past it. */
export function endingStarts(wasEnded: boolean, isEndedNow: boolean): boolean {
  return !wasEnded && isEndedNow
}
