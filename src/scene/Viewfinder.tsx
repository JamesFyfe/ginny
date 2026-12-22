import { shutterHit } from '../game/campaign.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { useCampaign } from '../state/campaign.ts'
import { hasMineralFilter } from '../game/upgrades.ts'
import { roverDriving } from './roverRig.ts'
import { hudShutterContext, shutterVerb, useFlightHud } from './hud.ts'

/**
 * Onboard camera frame: corner brackets, a REC tag, the camera tilt, and the
 * shutter hint. The hint lights up when a press would count for a mission, by
 * the shutter's rule (the focused mission first, then any other one on the
 * board), with the campaign's equipment, light and sun, and says what it does:
 * a picture, a scoop or drill sample, or an instrument reading.
 */
export function Viewfinder() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  if (hud.cameraMode !== 'drone' || hud.crashed) return null

  const ctx = hudShutterContext(hud, roverPose(live.rover), roverActivity(live.rover) != null, roverDriving())
  // Any picture can be taken; the hint only says when one would count, and for what.
  const hit = shutterHit(live, ctx)
  const ready = hit != null
  const hint = hit ? `${shutterVerb(hit.def.shots[hit.index])} · counts for ${hit.def.title}` : 'P to capture'
  const tilt = Math.round(hud.cameraTiltDeg)
  const pan = Math.round(hud.cameraPanDeg)
  const filter = hasMineralFilter(live.owned)

  return (
    <div className="viewfinder" aria-hidden="true">
      <span className="vf-corner tl" />
      <span className="vf-corner tr" />
      <span className="vf-corner bl" />
      <span className="vf-corner br" />
      <span className="vf-cross" />
      <span className="vf-tag">
        <i className="vf-dot" />
        REC · Nav cam · tilt {tilt <= 0 ? `${-tilt}° up` : `${tilt}° down`}
        {pan !== 0 ? ` · pan ${Math.abs(pan)}° ${pan > 0 ? 'right' : 'left'}` : ''}
        {` · ${hud.cameraZoom.toFixed(1)}× of ${hud.maxZoom}×`}
        {filter ? ' · Multispectral' : ''}
      </span>
      <span className={ready ? 'vf-hint ready' : 'vf-hint'}>
        {hint} · T sets a waypoint
      </span>
    </div>
  )
}
