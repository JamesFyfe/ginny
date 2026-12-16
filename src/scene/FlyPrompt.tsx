import { useCampaign } from '../state/campaign.ts'
import { useGallery } from '../state/gallery.ts'
import { useFreeFly } from './freeFly.ts'
import { useFlightHud } from './hud.ts'
import { useMenu } from './menu.ts'
import { usePointer } from './pointer.ts'
import { useSurvey } from './survey.ts'
import { useWorkshop } from './workshop.ts'

/**
 * What to do with a free cursor: a small line at the top says how to fly again.
 * Only the menu pauses; with a free cursor the world runs on and the sticks are idle.
 * Clicks pass through to the view, which captures the mouse.
 */
export function FlyPrompt() {
  const live = usePointer((state) => state.locked || state.pad)
  const menu = useMenu((state) => state.page != null)
  const workshop = useWorkshop((state) => state.open)
  const surveying = useSurvey((state) => state.on)
  const sleeping = useCampaign((state) => state.sleep != null)
  const crashed = useFlightHud((state) => state.crashed)
  const freeFly = useFreeFly((state) => state.on)
  if (freeFly && !menu) {
    return (
      <p className="fly-hint panel" role="status">
        Free fly{live ? '' : ' · click the view to move'} · <kbd>WASD</kbd> move · <kbd>Space</kbd>/<kbd>Q</kbd> up/down ·{' '}
        <kbd>Shift</kbd> faster · wheel sets speed · <kbd>V</kbd> back to Ginny
      </p>
    )
  }
  if (live || menu || workshop || surveying || sleeping || crashed) return null
  return (
    <p className="fly-hint panel" role="status">
      Click the view to fly · <kbd>Esc</kbd> for the menu
    </p>
  )
}

/** A quick white flash on every picture taken. A new key replays the fade; it ends invisible. */
export function ShutterFlash() {
  const shots = useGallery((state) => state.shots)
  return shots ? <div key={shots} className="shutter-flash" aria-hidden="true" /> : null
}
