import { create } from 'zustand'

/**
 * What has to be ready before the game is first shown, in the order the loading
 * screen names it. Weights are rough shares of the wait, for the bar only.
 */
export const loadingSteps = [
  { id: 'renderer', label: 'Starting graphics', weight: 1 },
  { id: 'ginny', label: 'Unpacking Ginny', weight: 2 },
  { id: 'percy', label: 'Unpacking Percy', weight: 4 },
  { id: 'skycrane', label: 'Unpacking the skycrane', weight: 1 },
  { id: 'collision', label: 'Preparing the landing site', weight: 1 },
  { id: 'sites', label: 'Preparing the landing site', weight: 1 },
  { id: 'ground', label: 'Shaping the ground', weight: 5 },
  { id: 'rocks', label: 'Scattering rocks', weight: 6 },
  { id: 'frames', label: 'Final checks', weight: 1 },
] as const

export type LoadingStep = (typeof loadingSteps)[number]['id']

type Loading = {
  /** How far each step has got, 0..1. */
  progress: Readonly<Record<LoadingStep, number>>
  /** Everything is ready and the game is on screen. Stays true for the rest of the visit. */
  open: boolean
  /** Something needed could not be loaded; only a reload helps. */
  failed: boolean
}

const nothingYet = () => Object.fromEntries(loadingSteps.map((step) => [step.id, 0])) as Record<LoadingStep, number>

export const useLoading = create<Loading>(() => ({ progress: nothingYet(), open: false, failed: false }))

/** Note how far a step has got. It never goes back, and the last step to finish opens the game. */
export function reportLoading(step: LoadingStep, share = 1) {
  const { progress, open, failed } = useLoading.getState()
  if (open || failed || !(share > progress[step])) return
  const next = { ...progress, [step]: Math.min(1, share) }
  useLoading.setState({ progress: next, open: loadingSteps.every(({ id }) => next[id] >= 1) })
}

/** Something needed for the first picture failed. Does nothing once the game is open. */
export function failLoading() {
  if (!useLoading.getState().open) useLoading.setState({ failed: true })
}

/** Everything but the first frames is in place, so the frames being drawn now are the real scene. */
export function sceneLoaded(): boolean {
  const { progress } = useLoading.getState()
  return loadingSteps.every(({ id }) => id === 'frames' || progress[id] >= 1)
}

/** The whole bar, 0..1. */
export function loadingShare(progress: Loading['progress']): number {
  let done = 0
  let total = 0
  for (const { id, weight } of loadingSteps) {
    done += progress[id] * weight
    total += weight
  }
  return done / total
}

/** What is being waited on: the first step not finished. */
export function loadingLabel(progress: Loading['progress']): string {
  return (loadingSteps.find(({ id }) => progress[id] < 1) ?? loadingSteps[loadingSteps.length - 1]).label
}
