import { focusedMission, judgeMissionShot, missions, openMissions, type ShutterContext } from '../game/mission.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'

/**
 * Onboard camera frame: corner brackets, a REC tag, the camera tilt, and the
 * shutter hint. The hint lights up when a picture would count for a mission,
 * by the shutter's rule: the focused mission first, then any other one on the board.
 */
export function Viewfinder() {
  const hud = useFlightHud()
  const states = useCampaign((state) => state.live.missions)
  const focus = useCampaign((state) => state.live.focus)
  const rover = useCampaign((state) => state.live.rover)
  if (hud.cameraMode !== 'drone' || hud.crashed) return null

  const ctx: ShutterContext = {
    x: hud.craftX,
    z: hud.craftZ,
    yaw: 0,
    agl: hud.agl,
    airborne: hud.airborne,
    grounded: hud.grounded,
    crashed: hud.crashed,
    rover: { ...roverPose(rover), y: hud.roverY },
    view: hud.view ?? undefined,
    roverWorking: roverActivity(rover) != null,
  }
  // Any picture can be taken; the hint only says when one would count, and for what.
  const focused = focusedMission(states, missions, focus)
  const open = openMissions(states, missions)
  const ordered = focused ? [focused, ...open.filter((item) => item.def.id !== focused.def.id)] : open
  const counts = ordered.find((item) => judgeMissionShot(item.def, item.state, ctx)?.ok)
  const ready = counts != null
  const hint = counts ? `P to capture · counts for ${counts.def.title}` : 'P to capture'
  const tilt = Math.round(hud.cameraTiltDeg)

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
      </span>
      <span className={ready ? 'vf-hint ready' : 'vf-hint'}>{hint}</span>
    </div>
  )
}
