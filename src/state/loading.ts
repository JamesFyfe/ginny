import { create } from 'zustand'

/**
 * What has to be ready before the game is first shown, in the order the loading
 * screen names it. The bar goes by time instead (src/scene/loadingBar.ts).
 */
export const loadingSteps = [
  { id: 'renderer', label: 'Starting graphics' },
  { id: 'ginny', label: 'Unpacking Ginny' },
  { id: 'percy', label: 'Unpacking Percy' },
  { id: 'skycrane', label: 'Unpacking the skycrane' },
  { id: 'collision', label: 'Preparing the landing site' },
  { id: 'sites', label: 'Preparing the landing site' },
  { id: 'ground', label: 'Shaping the ground' },
  { id: 'rocks', label: 'Scattering rocks' },
  { id: 'frames', label: 'Final checks' },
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

/** What is being waited on: the first step not finished. */
export function loadingLabel(progress: Loading['progress']): string {
  return (loadingSteps.find(({ id }) => progress[id] < 1) ?? loadingSteps[loadingSteps.length - 1]).label
}
