import { activeMission, missions } from '../game/mission.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'

/** Onboard camera frame: corner brackets, a REC tag, and the shutter hint while a photo is wanted. */
export function Viewfinder() {
  const cameraMode = useFlightHud((state) => state.cameraMode)
  const agl = useFlightHud((state) => state.agl)
  const airborne = useFlightHud((state) => state.airborne)
  const crashed = useFlightHud((state) => state.crashed)
  const states = useCampaign((state) => state.live.missions)
  if (cameraMode !== 'drone' || crashed) return null

  const open = activeMission(states, missions)
  const wanted = open?.state.status === 'active' ? open.def : undefined
  const ready = wanted != null && airborne && agl >= wanted.minAgl
  let hint = ''
  if (wanted) {
    hint = ready ? 'P to capture' : `Climb to ${wanted.minAgl} m to capture`
  }

  return (
    <div className="viewfinder" aria-hidden="true">
      <span className="vf-corner tl" />
      <span className="vf-corner tr" />
      <span className="vf-corner bl" />
      <span className="vf-corner br" />
      <span className="vf-cross" />
      <span className="vf-tag">
        <i className="vf-dot" />
        REC · Nav cam
      </span>
      {hint ? <span className={ready ? 'vf-hint ready' : 'vf-hint'}>{hint}</span> : null}
    </div>
  )
}
