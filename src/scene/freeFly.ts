import { create } from 'zustand'
import { useSandbox } from '../state/sandbox.ts'
import { useSurvey } from './survey.ts'

/**
 * Free fly: a sandbox camera that leaves Ginny behind and flies anywhere, with
 * the fog lifted so the whole map shows. Ginny holds still while it is on.
 */
export const useFreeFly = create<{ on: boolean }>(() => ({ on: false }))

export function setFreeFly(on: boolean) {
  if (on && !useSandbox.getState().on) return
  if (on) useSurvey.setState({ on: false })
  useFreeFly.setState({ on })
}

export function toggleFreeFly() {
  setFreeFly(!useFreeFly.getState().on)
}

// Free fly belongs to sandbox mode: turning sandbox off lands the camera back on Ginny.
useSandbox.subscribe((state) => {
  if (!state.on && useFreeFly.getState().on) useFreeFly.setState({ on: false })
})

// The survey view and free fly both take the camera; the newer one wins.
useSurvey.subscribe((state) => {
  if (state.on && useFreeFly.getState().on) useFreeFly.setState({ on: false })
})

/** The camera has left Ginny: the survey view or free fly. The craft holds still meanwhile. */
export function cameraDetached(): boolean {
  return useSurvey.getState().on || useFreeFly.getState().on
}

export const freeFlyTuning = {
  /** Metres per second at the start. The mouse wheel scales it. */
  speed: 40,
  minSpeed: 2,
  maxSpeed: 2000,
  /** Each wheel notch multiplies or divides the speed by this. */
  wheelStep: 1.2,
  /** Held Shift multiplies the speed by this. */
  boost: 5,
  /** Radians per pixel of mouse movement. */
  lookSensitivity: 0.0025,
  /** Far plane while free flying, metres, so the far side of the map is drawn. */
  far: 20000,
  /** Fog distances while free flying: far enough that there is none. */
  fogNear: 1e7,
  fogFar: 1e8,
} as const
