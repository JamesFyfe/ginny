import { shutterHit } from '../game/campaign.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { useCampaign } from '../state/campaign.ts'
import { roverDriving } from './roverRig.ts'
import { useGallery } from '../state/gallery.ts'
import { useFreeFly } from './freeFly.ts'
import { hudShutterContext, shutterVerb, useFlightHud } from './hud.ts'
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
  if (menu || workshop || surveying || sleeping || crashed) return null
  if (live) return <ReadingHint />
  return (
    <p className="fly-hint panel" role="status">
      Click the view to fly · <kbd>Esc</kbd> for the menu
    </p>
  )
}

/**
 * Keys that do something right now and are not on screen elsewhere: F to open the
 * sample box beside Percy, F to scoop or drill on a sample site, and (in the chase
 * view) P for instrument readings, which take no picture.
 */
function ReadingHint() {
  const hud = useFlightHud()
  const campaign = useCampaign((state) => state.live)
  const grounded = hud.grounded && !hud.crashed
  if (grounded && hud.nearRover && campaign.carried.length > 0) {
    return (
      <p className="fly-hint panel" role="status">
        <kbd>F</kbd> open the sample box for Percy{hud.rotor > 0 ? ' (once the rotors stop)' : ''}
      </p>
    )
  }
  const ctx = hudShutterContext(hud, roverPose(campaign.rover), roverActivity(campaign.rover) != null, roverDriving())
  // The side arm reaches the ground landed or from a low hover.
  const sample = !hud.crashed ? shutterHit(campaign, ctx, 'sample') : null
  const sampleShot = sample?.def.shots[sample.index]
  if (sample && sampleShot) {
    return (
      <p className="fly-hint panel" role="status">
        <kbd>F</kbd> {shutterVerb(sampleShot).replace(/^F /, '')} · {sample.def.title}
      </p>
    )
  }
  if (hud.cameraMode !== 'chase') return null
  const hit = shutterHit(campaign, ctx, 'shutter')
  const shot = hit?.def.shots[hit.index]
  if (!hit || !shot || !shot.instrument) return null
  return (
    <p className="fly-hint panel" role="status">
      <kbd>P</kbd> {shutterVerb(shot).replace(/^P /, '')} · {hit.def.title}
    </p>
  )
}

/** A quick white flash on every picture taken. A new key replays the fade; it ends invisible. */
export function ShutterFlash() {
  const shots = useGallery((state) => state.shots)
  return shots ? <div key={shots} className="shutter-flash" aria-hidden="true" /> : null
}
