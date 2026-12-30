import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { Key } from './Key.tsx'
import { requestAutoLand, useMenu } from './menu.ts'
import { keepFlightKeys } from './ui.ts'

/** Percy's pad seen from the side and a little above, with arrows coming down onto it. From straight above it looked like a gamepad's ○. */
function PadIcon() {
  return (
    <svg className="land-pad" viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
      <path className="land-pad-legs" d="M9 27l-3 6M27 27l3 6M18 29v5" />
      <path className="land-pad-side" d="M2 23v3c0 3.3 7.2 6 16 6s16-2.7 16-6v-3z" />
      <ellipse className="land-pad-top" cx="18" cy="23" rx="16" ry="6" />
      <ellipse className="land-pad-ring" cx="18" cy="23" rx="10" ry="3.5" />
      <path className="land-pad-arrow" d="M12.5 3l5.5 5 5.5-5" />
      <path className="land-pad-arrow" d="M12.5 10.5l5.5 5 5.5-5" />
    </svg>
  )
}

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
      <PadIcon />
      <span className="sleep-card-lines">
        {landing ? <span className="land-card-status">Auto landing</span> : <span className="sleep-card-action">Land on Percy's pad</span>}
        {landing ? <span className="sleep-card-note">Hands off the controls. Move any to take over.</span> : null}
      </span>
      <Key k="F" className="sleep-card-key" />
      {landing ? <span className="land-card-run" aria-hidden="true" /> : null}
    </button>
  )
}
