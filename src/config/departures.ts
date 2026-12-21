/** Departure prerequisites for tools, playthrough checks and custom routes. */
import { holdAreas, holdOrder, percyHolds } from './holds.ts'

export const departures = holdAreas.map((_, stop) =>
  stop === holdAreas.length - 1
    ? null
    : holdOrder.filter((id) => percyHolds[id].required && percyHolds[id].stop === stop),
)
