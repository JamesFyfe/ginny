import { create } from 'zustand'

/**
 * Survey view: an orbit camera high over the whole map, clear air and labels.
 * A layout check for the blocked-out map, toggled with M.
 */
export const useSurvey = create<{ on: boolean; toggle: () => void }>((set) => ({
  on: false,
  toggle: () => set((state) => ({ on: !state.on })),
}))

export const surveyTuning = {
  /** Fog while surveying, metres. Wide enough to see the whole map. */
  fogNear: 2500,
  fogFar: 9000,
  /** Near plane while surveying, so the route ribbon does not z-fight from km away. */
  near: 2,
  /** Start position relative to the map centre. */
  offset: [0, 2100, 1500] as const,
} as const
