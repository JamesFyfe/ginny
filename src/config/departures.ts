/** Departure prerequisites for tools, playthrough checks and custom routes. */
import { holdAreas, holdOrder, percyHolds } from './holds.ts'

export const departures = holdAreas.map((_, stop) =>
  stop === holdAreas.length - 1
    ? null
    // Missions that keep Percy at the stop itself; a timed hold out on the leg lets it go.
    : holdOrder.filter((id) => {
      const hold = percyHolds[id]
      return hold.required && hold.stop === stop && (hold.at == null || hold.at === 0)
    }),
)
