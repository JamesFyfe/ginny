import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { Key } from './Key.tsx'
import { requestAutoLand, useMenu } from './menu.ts'
import { keepFlightKeys } from './ui.ts'

/**
 * The automatic landing's button, top middle: up while Ginny flies close to Percy's pad
 * and has turned back to it (src/game/autoLand.ts). F or a click starts it. While it flies the
 * card lights up and stops it, as does any flight control.
 */
export function AutoLandPrompt() {
  const state = useFlightHud((hud) => hud.autoLand)
  const menu = useMenu((each) => each.page != null)
  const sleeping = useCampaign((each) => each.sleep != null)
  if (state === 'off' || menu || sleeping) return null
  const landing = state === 'landing'
  return (
    <button
      type="button"
      className={landing ? 'sleep-card land-card running' : 'sleep-card land-card'}
      onMouseDown={keepFlightKeys}
      onClick={requestAutoLand}
    >
      <span className="land-target" aria-hidden="true" />
      <span className="sleep-card-lines">
        {landing ? <span className="land-card-status">Auto landing</span> : <span className="sleep-card-action">Land on Percy's pad</span>}
        {landing ? <span className="sleep-card-note">Hands off the controls. Move any to take over.</span> : null}
      </span>
      <Key k="F" className="sleep-card-key" />
      {landing ? <span className="land-card-run" aria-hidden="true" /> : null}
    </button>
  )
}
