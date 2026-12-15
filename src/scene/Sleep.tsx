import { useEffect, useState } from 'react'
import { radioTuning } from '../config/radio.ts'
import { formatDuration } from '../game/campaign.ts'
import { transferRemainingSeconds } from '../game/transfer.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { keepFlightKeys } from './ui.ts'

type Option = { key: string; label: string; time: string; run: () => void }

/**
 * Time skip for when Ginny is parked. One control under the battery opens a short
 * list of things worth waiting for, each with how long it takes.
 */
export function Sleep({ full, fillSeconds }: { full: boolean; fillSeconds: number | null }) {
  const hud = useFlightHud()
  const sending = useCampaign((state) => state.live.outbound[0])
  const [open, setOpen] = useState(false)
  const parked = hud.grounded && !hud.crashed

  useEffect(() => {
    if (!parked) setOpen(false)
  }, [parked])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!parked) return null

  const store = useCampaign.getState()
  const pick = (run: () => void) => () => {
    run()
    setOpen(false)
  }
  const options: Option[] = []
  if (!full) {
    options.push({
      key: 'charge',
      label: 'Until charged',
      time: fillSeconds == null ? 'after sunrise' : formatDuration(fillSeconds),
      run: () => store.waitForCharge(hud.roverDistance, hud.horizontalToRover),
    })
  }
  const remaining = sending ? transferRemainingSeconds(sending.transfer, hud.roverDistance, radioTuning) : null
  if (remaining != null && remaining > 0) {
    options.push({
      key: 'send',
      label: 'Until the image is sent',
      time: formatDuration(remaining),
      run: () => store.skipSend(hud.roverDistance, hud.horizontalToRover),
    })
  }
  options.push({
    key: 'hour',
    label: 'One hour',
    time: '1h',
    run: () => store.waitHour(hud.roverDistance, hud.horizontalToRover),
  })

  return (
    <div className="sleep">
      <button
        type="button"
        className={open ? 'sleep-toggle open' : 'sleep-toggle'}
        aria-expanded={open}
        onMouseDown={keepFlightKeys}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="sleep-icon" aria-hidden="true" />
        Sleep
        <span className="sleep-caret" aria-hidden="true" />
      </button>
      {open ? (
        <ul className="sleep-options">
          {options.map((option) => (
            <li key={option.key}>
              <button type="button" onMouseDown={keepFlightKeys} onClick={pick(option.run)}>
                <span>{option.label}</span>
                <span className="sleep-time">{option.time}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
