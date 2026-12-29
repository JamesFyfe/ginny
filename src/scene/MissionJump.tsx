import { useEffect, useRef } from 'react'
import { areaName } from '../config/holds.ts'
import { focusedMission, missions } from '../game/mission.ts'
import { useCampaign } from '../state/campaign.ts'
import { keepFlightKeys, urgentClass } from './ui.ts'

/**
 * Sandbox: every mission in order, to jump to (src/game/missionJump.ts). The one on the board is
 * marked and in view; picking it starts it again. `onPick` goes back to flying.
 */
export function MissionJump({ onPick }: { onPick: () => void }) {
  const live = useCampaign((state) => state.live)
  const current = focusedMission(live.missions, missions, live.focus)?.def.id
  const here = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // In braces: newer browsers return a promise, which React would take for a clean-up.
    void here.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <>
      <p className="menu-text mission-jump-note">
        Missions before the one you pick count as done. It and the ones after it start again.
      </p>
      <ol className="mission-jump">
        {missions.map((def, index) => {
          const area = def.stop !== missions[index - 1]?.stop ? areaName(def.stop) : null
          const done = live.missions.find((state) => state.id === def.id)?.status === 'complete'
          return (
            <li key={def.id}>
              {area ? <h3 className="label">{area.charAt(0).toUpperCase() + area.slice(1)}</h3> : null}
              <button
                type="button"
                ref={def.id === current ? here : undefined}
                aria-current={def.id === current ? 'step' : undefined}
                onMouseDown={keepFlightKeys}
                onClick={() => {
                  useCampaign.getState().jumpTo(def.id)
                  onPick()
                }}
              >
                <span className={done ? 'check done' : 'check'} aria-hidden="true" />
                <span>{def.title}</span>
                {def.urgent ? <small className={urgentClass(def, 'mission-urgent')}>{def.tag ?? 'Urgent'}</small> : null}
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}
