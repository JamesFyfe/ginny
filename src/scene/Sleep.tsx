import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { campaignTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { formatDuration, sendRemainingSeconds, sunriseWakeSeconds } from '../game/campaign.ts'
import { roverEta } from '../game/rover.ts'
import { upgradeById } from '../game/upgrades.ts'
import { clockAt, formatLocalTime } from '../game/time.ts'
import { sleepPlaySeconds, useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { useEscapeLayer } from './escape.ts'
import { keepFlightKeys } from './ui.ts'

type Option = { key: string; label: string; time: string; run: () => void }

/** Where the button that started the sleep sat, relative to the sleep panel, so Wake can take its place. */
type Anchor = { top: number; height: number }

/**
 * Time skip for when Ginny is parked. One control under the battery opens a
 * short list: sleep until fully charged, until half an hour after sunrise, until every image is sent or the rover
 * arrives when those apply, and a slider for any time up to one sol. The sleep
 * then plays as a fast-forward; Wake (or Escape) stops it where it is. Wake sits
 * where the clicked button was, so it can be hit without moving the mouse.
 */
export function Sleep({ full }: { full: boolean }) {
  const hud = useFlightHud()
  const sendingCount = useCampaign((state) => state.live.outbound.length)
  const now = useCampaign((state) => state.live.absSeconds)
  const sleeping = useCampaign((state) => state.sleep)
  const [open, setOpen] = useState(false)
  const [seconds, setSeconds] = useState<number>(campaignTuning.sleepDefaultSeconds)
  const parked = hud.grounded && !hud.crashed
  const panel = useRef<HTMLDivElement>(null)
  const anchor = useRef<Anchor | null>(null)

  useEffect(() => {
    if (!parked || sleeping) setOpen(false)
    if (!sleeping) anchor.current = null
  }, [parked, sleeping])

  useEscapeLayer(open || sleeping != null, () => {
    if (useCampaign.getState().sleep) {
      const { roverDistance, horizontalToRover } = useFlightHud.getState()
      useCampaign.getState().wake(roverDistance, horizontalToRover)
    } else setOpen(false)
  })

  if (sleeping) {
    const speed = Math.round(sleeping.seconds / sleepPlaySeconds(sleeping.seconds, sleeping.goal))
    const fitting = sleeping.goal === 'install' ? upgradeById(sleeping.upgradeId ?? '') : undefined
    const progress = sleeping.seconds > 0 ? Math.min(1, sleeping.elapsed / sleeping.seconds) : 1
    const spot = anchor.current
    const wake = () => useCampaign.getState().wake(hud.roverDistance, hud.horizontalToRover)
    const wakeButton = (
      <button
        type="button"
        className={spot ? 'sleep-wake anchored' : 'sleep-wake'}
        style={spot ? { top: spot.top, height: Math.max(spot.height, 34) } : undefined}
        onMouseDown={keepFlightKeys}
        onClick={wake}
      >
        {fitting ? 'Skip' : 'Wake'}
      </button>
    )
    return (
      // Keep the panel as tall as it was, so the Wake button can sit where the clicked button did.
      <div className="sleep" ref={panel} style={spot ? { minHeight: spot.top + Math.max(spot.height, 34) } : undefined}>
        <div className={fitting ? 'sleep-running installing' : 'sleep-running'} role="status">
          <span className={fitting ? 'install-icon' : 'sleep-icon'} aria-hidden="true" />
          <span>{fitting ? `Fitting ${fitting.name}` : 'Sleeping'}</span>
          <span className="sleep-time">×{speed.toLocaleString()}</span>
          {spot ? null : wakeButton}
          {fitting ? (
            <span className="install-bar" aria-hidden="true">
              <span style={{ width: `${progress * 100}%` }} />
            </span>
          ) : null}
        </div>
        {spot ? wakeButton : null}
      </div>
    )
  }

  if (!parked) return null

  const store = useCampaign.getState()
  const pick = (run: () => void) => (event: MouseEvent<HTMLElement>) => {
    const box = panel.current?.getBoundingClientRect()
    const button = event.currentTarget.getBoundingClientRect()
    anchor.current = box ? { top: button.top - box.top, height: button.height } : null
    run()
    setOpen(false)
  }
  const options: Option[] = []
  if (!full) {
    options.push({
      key: 'charge',
      // No time estimate: the panel's output swings with the sun, so it just sleeps until the pack is full.
      label: 'Until fully charged',
      time: '',
      run: () => store.startSleep('charge', hud.roverDistance),
    })
  }
  const sunrise = sunriseWakeSeconds(now)
  if (sunrise != null) {
    options.push({
      key: 'sunrise',
      label: 'Until after sunrise',
      time: `${formatDuration(sunrise)} · ${formatLocalTime(clockAt(now + sunrise, timeTuning))}`,
      run: () => store.startSleep('sunrise', hud.roverDistance),
    })
  }
  const remaining = sendingCount > 0 ? sendRemainingSeconds(store.live, hud.roverDistance) : null
  if (remaining != null && remaining > 0) {
    options.push({
      key: 'send',
      label: sendingCount > 1 ? `Until ${sendingCount} images are sent` : 'Until the image is sent',
      time: formatDuration(remaining),
      run: () => store.startSleep('send', hud.roverDistance),
    })
  }
  const roverSeconds = roverEta(store.live)
  if (roverSeconds != null) {
    options.push({
      key: 'parked',
      label: 'Until the rover arrives',
      time: formatDuration(roverSeconds),
      run: () => store.startSleep('parked', hud.roverDistance),
    })
  }

  const step = campaignTuning.sleepStepSeconds
  const maxSeconds = timeTuning.solSeconds
  // The slider counts steps; the last one is a whole sol, which is not a whole number of steps.
  const steps = Math.ceil(maxSeconds / step)
  const amount = Math.min(seconds, maxSeconds)
  const wake = formatLocalTime(clockAt(now + amount, timeTuning))
  const amountLabel = amount >= maxSeconds ? '1 sol' : formatDuration(amount)

  return (
    <div className="sleep" ref={panel}>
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
          <li className="sleep-custom">
            <label className="sleep-slider">
              <span className="sleep-slider-head">
                <span>Sleep for</span>
                <span className="sleep-time">
                  {amountLabel} · wake {wake}
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={steps}
                step={1}
                value={Math.ceil(amount / step)}
                aria-label="Sleep time, up to one sol"
                onChange={(event) => setSeconds(Math.min(Number(event.currentTarget.value) * step, maxSeconds))}
                // Arrow keys and Space fly the craft; give focus back once the slider is let go.
                onPointerUp={(event) => event.currentTarget.blur()}
              />
            </label>
            <button
              type="button"
              className="sleep-go"
              onMouseDown={keepFlightKeys}
              onClick={pick(() => store.startSleep('time', hud.roverDistance, amount))}
            >
              Sleep
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  )
}

/** A soft dusk over the view while a sleep plays, so the fast-forward reads as time passing. */
export function SleepVeil() {
  // Not for an install: the arm's work is the thing to watch.
  const sleeping = useCampaign((state) => state.sleep != null && state.sleep.goal !== 'install')
  return sleeping ? <div className="sleep-veil" aria-hidden="true" /> : null
}
