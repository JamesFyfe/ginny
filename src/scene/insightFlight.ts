import { create } from 'zustand'
import { presentation } from '../config/tuning.ts'

/**
 * The moment after a mission completes: the board keeps the finished card for a
 * few seconds beside the missions still open, and the Insight it paid flies from
 * the card to the counter at the top left. The counter holds back `pending` until
 * the chip lands, then pulses (`bump`).
 */
type Held = { ids: string[]; amount: number; until: number }
type Flight = { key: number; amount: number }

type InsightFlightState = {
  held: Held | null
  pending: number
  flights: Flight[]
  bump: number
}

export const useInsightFlight = create<InsightFlightState>(() => ({
  held: null,
  pending: 0,
  flights: [],
  bump: 0,
}))

let nextKey = 1

/** Missions `ids` just completed, paying `amount` between them. */
export function celebrateCompletion(ids: string[], amount: number) {
  const until = performance.now() + presentation.completeHoldMs
  useInsightFlight.setState((state) => ({
    held: { ids, amount, until },
    pending: state.pending + Math.max(0, amount),
  }))
  if (amount > 0) {
    const key = nextKey++
    setTimeout(
      () => useInsightFlight.setState((state) => ({ flights: [...state.flights, { key, amount }] })),
      presentation.insightFlyDelayMs,
    )
  }
  setTimeout(() => {
    const held = useInsightFlight.getState().held
    // A later completion restarts the hold; only the last timer clears it.
    if (held && held.until <= performance.now() + 5) useInsightFlight.setState({ held: null })
  }, presentation.completeHoldMs)
}

/** The chip reached the counter: count it in and pulse. */
export function landInsight(key: number, amount: number) {
  useInsightFlight.setState((state) => ({
    flights: state.flights.filter((flight) => flight.key !== key),
    pending: Math.max(0, state.pending - amount),
    bump: state.bump + 1,
  }))
}

/** A restore or a new game: nothing in flight, nothing held. */
export function clearInsightFlight() {
  useInsightFlight.setState({ held: null, pending: 0, flights: [] })
}
