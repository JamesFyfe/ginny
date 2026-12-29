import { create } from 'zustand'
import { landingLook } from '../config/landing.ts'
import { timeTuning } from '../config/time.ts'
import { startSeconds } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { readResume } from '../state/save.ts'

/**
 * The opening scene, before a new game's clock starts (Landing.tsx). `waiting`: loaded, and
 * waiting for the player to begin, since browsers allow no sound before a click or a key.
 * `leaving`: going dark, to come back on Ginny.
 */
export type LandingPhase = 'waiting' | 'playing' | 'leaving' | 'done'

/** Nothing has been flown or saved yet. */
function newGame(): boolean {
  const { live } = useCampaign.getState()
  return live.spawn === null && live.absSeconds <= startSeconds(timeTuning) && readResume() === null
}

export const useLanding = create<{ phase: LandingPhase }>(() => ({ phase: typeof window !== 'undefined' && newGame() ? 'waiting' : 'done' }))

/** The opening scene has the view, and the game waits behind it. */
export function landingOn(): boolean {
  return useLanding.getState().phase !== 'done'
}

export function beginLanding() {
  if (useLanding.getState().phase === 'waiting') useLanding.setState({ phase: 'playing' })
}

/** Go dark, then hand over to the game. */
export function leaveLanding() {
  if (useLanding.getState().phase !== 'playing') return
  useLanding.setState({ phase: 'leaving' })
  window.setTimeout(() => useLanding.setState({ phase: 'done' }), landingLook.fade * 1000)
}

/** The player wants to get on with it. */
export function skipLanding() {
  if (landingLive.time >= landingLook.skipAfter) leaveLanding()
}

/** What the scene is doing this frame, for the parts of Percy, the sun and the sound that follow it. */
export const landingLive = {
  /** Seconds since it began. */
  time: 0,
  /** How far Percy's wheels hang with no weight on them, metres. */
  hang: 0,
  /** Percy's mast, 0 folded .. 1 up. */
  mast: 1,
  /** Middle and half-width of the box Percy's shadow map covers, and its height over the ground, or null for the usual one. */
  shadow: null as { x: number; y: number; z: number; halfSize: number; height: number } | null,
}
