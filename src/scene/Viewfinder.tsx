import { planets } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import { currentStorm, shutterHit, type Campaign } from '../game/campaign.ts'
import { groundInView } from '../game/groundInView.ts'
import { bodyInView } from '../game/skyBodies.ts'
import { craterPartInView, craterPartName, missions, openMissions, openShots, type CameraView } from '../game/mission.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { useCampaign } from '../state/campaign.ts'
import { hasMineralFilter } from '../game/upgrades.ts'
import { Key } from './Key.tsx'
import { useControlText } from './pad.ts'
import { roverDriving } from './roverRig.ts'
import { hudShutterContext, shutterVerb, useFlightHud } from './hud.ts'
import { clockText, filmHint } from './readoutFilm.ts'
import { useRecording } from './recording.ts'

/** While a mission wants the crater's edge: which part the middle of the picture is on, and how far off. */
function craterLabel(live: Campaign, view: CameraView | null): string | null {
  const wanted = openMissions(live.missions, missions).some(({ def, state }) => openShots(def, state).some((index) => def.shots[index].part))
  const seen = wanted ? craterPartInView(view ?? undefined) : null
  if (!seen) return null
  const name = craterPartName[seen.part]
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} · ${Math.ceil(seen.metres)} m`
}

/** The moon or planet in the middle of the picture, unless the ground or a storm is in the way. `named`: the planets already carry their names (starChart.ts). */
function skyLabel(live: Campaign, view: CameraView | null, named: boolean): string | null {
  if (!view || (currentStorm(live)?.haze ?? 0) > 0.3) return null
  const name = bodyInView(view, live.absSeconds, timeTuning)
  if (named && planets.some((planet) => planet.name === name)) return null
  return name && !groundInView(view) ? name : null
}

/**
 * Onboard camera frame: corner brackets, the camera tilt, a red REC light with the time while it
 * records, the keys, and over them the shutter hint. The hint lights up when a press would count for a mission, by
 * the shutter's rule (the focused mission first, then any other one on the
 * board), with the campaign's equipment, light and sun, and says what it does:
 * a picture, a scoop or drill sample, or an instrument reading.
 */
export function Viewfinder() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const recording = useRecording()
  const words = useControlText()
  if (hud.cameraMode !== 'drone' || hud.crashed) return null

  const ctx = hudShutterContext(hud, roverPose(live.rover), roverActivity(live.rover) != null, roverDriving())
  // Any picture can be taken; the hint only says when one would count, and for what. Film steps speak for themselves.
  const film = filmHint(live, hud)
  const still = shutterHit(live, ctx, 'shutter') ?? shutterHit(live, ctx, 'sample')
  const ready = film?.good || (still != null && !recording.on)
  const hint =
    film && (film.good || !still || recording.on)
      ? film.text
      : still
        ? `${shutterVerb(still.def.shots[still.index])} · counts for ${still.def.title}`
        : (craterLabel(live, hud.view) ?? skyLabel(live, hud.view, !recording.on))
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
        {recording.on ? (
          <span className="vf-rec">
            <i className="vf-dot" />
            REC {clockText(recording.seconds)}
          </span>
        ) : null}
        Nav cam · {tilt === 0 ? 'level' : `tilt ${Math.abs(tilt)}° ${tilt < 0 ? 'up' : 'down'}`}
        {pan !== 0 ? ` · pan ${Math.abs(pan)}° ${pan > 0 ? 'right' : 'left'}` : ''}
        {` · ${hud.cameraZoom.toFixed(1)}×`}
        {filter ? ' · Mineral filter' : ''}
      </span>
      <span className="vf-foot">
        {hint ? <span className={ready ? 'vf-hint ready' : 'vf-hint'}>{words(hint)}</span> : null}
        <span className="vf-keys">
          {recording.on ? null : (
            <span>
              <Key k="P" /> Photo
            </span>
          )}
          <span>
            <Key k="V" /> {recording.on ? 'Stop' : 'Video'}
          </span>
          <span>
            <Key k="T" /> Waypoint
          </span>
        </span>
      </span>
    </div>
  )
}
