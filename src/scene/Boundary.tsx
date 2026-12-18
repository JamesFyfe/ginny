import { useFlightHud } from './hud.ts'

/** Warns near the edge of the world, and says why the flight ended past it. */
export function Boundary() {
  const boundary = useFlightHud((state) => state.boundary)
  if (boundary === 'clear') return null
  if (boundary === 'warn') {
    return (
      <div className="boundary boundary-warn" role="status">
        <strong>Leaving the mission area</strong>
        <span>Turn back. JPL will not let Ginny fly any further out.</span>
      </div>
    )
  }
  return (
    <div className="boundary boundary-terminated" role="alert">
      <strong>Flight terminated by NASA</strong>
      <span>
        Ginny flew outside the approved mission area against flight instructions. Mission control has cut power to the
        rotors. Going back to before this flight…
      </span>
    </div>
  )
}
