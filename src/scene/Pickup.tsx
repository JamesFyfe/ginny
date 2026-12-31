import { materialFound } from '../game/lab.ts'
import { useCampaign } from '../state/campaign.ts'
import { MaterialArt } from './MaterialArt.tsx'
import { clearPickup, usePickup } from './pickup.ts'

/** The sample just taken. A second pickup restarts the animation, even for the same material. */
export function Pickup() {
  const show = usePickup((state) => state.show)
  const known = useCampaign((state) => show && materialFound(state.live, show.material.id))
  if (!show) return null
  return (
    <div className="pickup panel" role="status" key={show.id} onAnimationEnd={() => clearPickup(show.id)}>
      <MaterialArt def={show.material} found />
      <span className="pickup-name">{known ? show.material.name : show.fieldName}</span>
    </div>
  )
}
