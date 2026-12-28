import { shutterHit } from '../game/campaign.ts'
import { sampleTip } from '../game/sampleTip.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { useCampaign } from '../state/campaign.ts'
import { roverDriving } from './roverRig.ts'
import { useGallery } from '../state/gallery.ts'
import { useFreeFly } from './freeFly.ts'
import { hudShutterContext, shutterVerb, useFlightHud } from './hud.ts'
import { Key } from './Key.tsx'
import { useMenu } from './menu.ts'
import { useControlText } from './pad.ts'
import { usePointer } from './pointer.ts'
import { useMapView } from './mapView.ts'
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
  const mapOpen = useMapView((state) => state.open)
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
  if (menu || workshop || mapOpen || sleeping || crashed) return null
  if (live) return <ReadingHint />
  return (
    <p className="fly-hint panel" role="status">
      Click the view to fly · <kbd>Esc</kbd> for the menu
    </p>
  )
}

/**
 * Keys that do something right now and are not on screen elsewhere: F to collect at a
 * mission's sample or a deposit (or why not: no tool, a full box), and (in the chase view) P for instrument readings, which
 * take no picture. On Percy's pad a carried sample goes over once the rotors stop.
 */
function ReadingHint() {
  const hud = useFlightHud()
  const campaign = useCampaign((state) => state.live)
  const words = useControlText()
  const grounded = hud.grounded && !hud.crashed
  if (grounded && hud.onPad && campaign.carried.length > 0 && hud.rotor > 0) {
    return (
      <p className="fly-hint panel" role="status">
        Stop the rotors so Percy can take the sample
      </p>
    )
  }
  const ctx = hudShutterContext(hud, roverPose(campaign.rover), roverActivity(campaign.rover) != null, roverDriving())
  // On a mission's sample or a deposit: F, or what is missing.
  const tip = sampleTip(campaign, ctx)
  if (tip) {
    return (
      <p className="fly-hint panel" role="status">
        {tip.ready ? (
          <>
            Press <Key k="F" /> to {tip.tool === 'drill' ? 'drill' : 'collect'} · {tip.name}
          </>
        ) : (
          words(`${tip.name} · ${tip.message}`)
        )}
      </p>
    )
  }
  if (hud.cameraMode !== 'chase') return null
  const hit = shutterHit(campaign, ctx, 'shutter')
  const shot = hit?.def.shots[hit.index]
  if (!hit || !shot || !shot.instrument) return null
  return (
    <p className="fly-hint panel" role="status">
      <Key k="P" /> {shutterVerb(shot).replace(/^P /, '')} · {hit.def.title}
    </p>
  )
}

/** A quick white flash the moment the shutter is pressed. A new key replays the fade; it ends invisible. */
export function ShutterFlash() {
  const shots = useGallery((state) => state.shots)
  return shots ? <div key={shots} className="shutter-flash" aria-hidden="true" /> : null
}
