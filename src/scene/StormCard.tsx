import { stormTuning } from '../config/storm.ts'
import { pressingStorm } from '../game/campaign.ts'
import { compassPoint } from '../game/compass.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { useMenu } from './menu.ts'

/**
 * A dust storm on its way or overhead, top middle: where it comes from, how long until
 * it hits or passes, and what to do. Parked, the sleep card under it offers to sleep through it.
 */
export function StormCard() {
  const live = useCampaign((state) => state.live)
  const sleeping = useCampaign((state) => state.sleep != null)
  const storm = sleeping ? null : pressingStorm(live)
  const airborne = useFlightHud((state) => state.airborne && !state.crashed)
  const crashed = useFlightHud((state) => state.crashed)
  const onPad = useFlightHud((state) => state.onPad)
  const sheltered = useFlightHud((state) => state.shelter >= stormTuning.shelteredFrom)
  const menu = useMenu((state) => state.page != null)
  if (!storm || crashed || menu) return null
  const coming = storm.phase === 'approaching'
  const left = Math.ceil(coming ? storm.hitsIn : storm.left)
  const spot = sheltered ? 'Sheltered here' : 'In the open here'
  const advice = airborne
    ? coming
      ? `Land behind shelter: a ridge, a crater wall or a boulder. ${spot}.`
      : 'Too windy to fly. Get down now.'
    : onPad
      ? 'Stay parked until it passes. Percy can clean the panel after.'
      : sheltered
        ? 'Sheltered here. Stay parked until it passes.'
        : 'In the open here: safe while parked, but the dust will coat the panel.'
  return (
    <div className={coming ? 'storm-card' : 'storm-card overhead'} role="alert">
      <span className="storm-card-head">
        <strong>{coming ? `Dust storm approaching from the ${compassPoint(storm.fromDeg)}` : 'Dust storm'}</strong>
        <span className="storm-card-time">{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}${coming ? '' : ' left'}`}</span>
      </span>
      <span className="storm-card-advice">{advice}</span>
    </div>
  )
}
