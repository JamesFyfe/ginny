import { create } from 'zustand'
import { landingLook } from '../config/landing.ts'
import { useCampaign } from '../state/campaign.ts'
import { isNewGame } from '../state/newGame.ts'

/**
 * The opening scene, before a new game's clock starts (Landing.tsx). `waiting`: loaded, and
 * waiting for the player to begin, since browsers allow no sound before a click or a key; or, as is
 * usual, for the video of its first part to come to the cut (openingVideo.ts).
 * `leaving`: skipped, and going dark, to come back on Ginny.
 */
export type LandingPhase = 'waiting' | 'playing' | 'leaving' | 'done'

/** The stored game says so, and the one that came of it agrees. */
function newGame(): boolean {
  return isNewGame() && useCampaign.getState().live.spawn === null
}

export const useLanding = create<{ phase: LandingPhase }>(() => ({ phase: typeof window !== 'undefined' && newGame() ? 'waiting' : 'done' }))

/** The opening scene has the view, and the game waits behind it. */
export function landingOn(): boolean {
  return useLanding.getState().phase !== 'done'
}

export function beginLanding() {
  if (useLanding.getState().phase === 'waiting') useLanding.setState({ phase: 'playing' })
}

/** Go dark, then hand over to the game. From the video too, once the game is there to go to. */
export function leaveLanding() {
  const { phase } = useLanding.getState()
  if (phase !== 'playing' && phase !== 'waiting') return
  useLanding.setState({ phase: 'leaving' })
  window.setTimeout(() => useLanding.setState({ phase: 'done' }), landingLook.fade * 1000)
}

/** The scene has run to its end, on the view the game starts with: hand over with no dark between. */
export function finishLanding() {
  if (useLanding.getState().phase === 'playing') useLanding.setState({ phase: 'done' })
}

/** Any of these skips the scene. */
export const skipKeys: readonly string[] = ['Space', 'Enter', 'NumpadEnter', 'Escape']

/** The player wants to get on with it. */
export function skipLanding() {
  if (landingLive.time >= landingLook.skipAfter) leaveLanding()
}

/** What the scene is doing this frame, for the parts of Percy and Ginny, the sun and the sound that follow it. */
export const landingLive = {
  /** Seconds since it began. */
  time: 0,
  /** How far Percy's wheels hang with no weight on them, metres. */
  hang: 0,
  /** Percy's mast, 0 folded .. 1 up. */
  mast: 1,
  /** Percy's wheel travel where it stands in the scene, or null for its parked spot's. */
  wheels: null as readonly number[] | null,
  /** Metres its wheels have rolled in the scene. Stays after it, so they do not jump. */
  rolled: 0,
  driving: false,
  /** How fast the mast hinge or Ginny's arm turns, rad/s, for the servo sound. */
  servo: 0,
  /** Percy's head may look for Ginny. */
  watching: false,
  /** Ginny's legs folded up and blades lined up along Percy, 0..1, and a knock for her legs to take, m/s. */
  fold: 0,
  blades: 0,
  knock: 0,
  /** The black bars round a 16 by 9 picture: 1 there, 0 drawn back off the screen. */
  bars: 0,
  /** Middle and half-width of the box Percy's shadow map covers, and its height over the ground, or null for the usual one. */
  shadow: null as { x: number; y: number; z: number; halfSize: number; height: number } | null,
}
