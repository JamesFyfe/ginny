import { MaterialArt } from './Resources.tsx'
import { clearPickup, usePickup } from './pickup.ts'

/** The sample just taken. A second pickup restarts the animation, even for the same material. */
export function Pickup() {
  const show = usePickup((state) => state.show)
  if (!show) return null
  return (
    <div className="pickup panel" role="status" key={show.id} onAnimationEnd={() => clearPickup(show.id)}>
      <MaterialArt def={show.material} found />
      <span className="pickup-name">{show.material.name}</span>
    </div>
  )
}
