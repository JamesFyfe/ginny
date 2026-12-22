import { create } from 'zustand'
import { presentation } from '../config/tuning.ts'

/**
 * The moment after a mission completes. Most open the debrief window: the counter
 * at the top left holds the Insight back (`pending`) until the window closes, then
 * it flies from the window to the counter, which counts it in on arrival and pulses
 * (`bump`). A completion with no debrief (the ending) keeps the board's finished
 * card for a few seconds instead, and the Insight flies from that card.
 */
type Held = { ids: string[]; amount: number; until: number }
/** `from` is the screen point the chip starts at; absent, the board's finished card. */
type Flight = { key: number; amount: number; from?: { x: number; y: number } }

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

/** A debrief opened for `amount`: the counter holds it back until the window closes. */
export function holdInsight(amount: number) {
  if (amount > 0) useInsightFlight.setState((state) => ({ pending: state.pending + amount }))
}

/** The debrief window closed: its Insight flies from `from` to the counter. */
export function flyInsight(amount: number, from?: { x: number; y: number }) {
  if (amount <= 0) return
  const key = nextKey++
  useInsightFlight.setState((state) => ({ flights: [...state.flights, { key, amount, from }] }))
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
