/** Percy parks by the current mission. Driving pictures have a rendezvous along the route. */
import content from '../content/missions.json' with { type: 'json' }
import { routeStops } from './map.ts'

export type PercyHold = {
  area: string
  stop: number
  /** The mission holds Percy at its starting area until complete. */
  required: boolean
  /** A drive that should pause for Ginny's photo before it reaches the next area. */
  rendezvous?: string
  canyon?: 'mouth' | 'rim'
}

export const holdAreas = [
  'the landing pad',
  ...routeStops.map(({ name }) => name.replace(/^\d+\s*·\s*/, '')),
]
holdAreas[2] = 'the Knolls'
holdAreas[6] = 'the canyon mouth'
holdAreas[7] = 'the canyon rim'
holdAreas[10] = 'the foothills'

export function areaName(stop: number): string {
  return holdAreas[stop] ?? ''
}

export const canyonFloorMissions = [
  'the-gate', 'canyon-section', 'gypsum-veins', 'the-temple',
  'alcove-organics', 'night-frost', 'narrows',
]

/** Mission data owns both chain order and departure gates. Urgent events have their own triggers. */
export const holdOrder = content.filter((mission) => !mission.urgent).map((mission) => mission.id)
export const percyHolds: Readonly<Record<string, PercyHold>> = Object.fromEntries(
  content.map((mission) => {
    const stop = mission.stop
    const required = !mission.urgent && mission.percyHold !== false
    const hold: PercyHold = { area: areaName(stop), stop, required }
    if (canyonFloorMissions.includes(mission.id)) hold.canyon = stop === 6 ? 'mouth' : 'rim'
    if (!required && !mission.urgent) {
      const photo = mission.shots.find((shot) => 'frame' in shot && shot.frame === 'rover' && 'site' in shot && shot.site !== 'rover')
      if (photo && 'site' in photo && photo.site) hold.rendezvous = photo.site
    }
    return [mission.id, hold]
  }),
)

export function holdForMission(id: string): PercyHold | undefined {
  return percyHolds[id]
}
