import { useEffect, useMemo } from 'react'
import { shortestOffer, sleepOffers } from '../game/sleep.ts'
import { pressingStorm, type SleepGoal } from '../game/campaign.ts'
import { upgradeById } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { useSandbox } from '../state/sandbox.ts'
import { useFlightHud } from './hud.ts'
import { useEscapeLayer } from './escape.ts'
import { Key } from './Key.tsx'
import { usePadPress } from './pad.ts'
import { keepFlightKeys } from './ui.ts'
import { useMenu } from './menu.ts'
import { useWorkshop } from './workshop.ts'

/**
 * The sleep prompt, top middle. The clock already runs fast awake, so there is no
 * sleep button: the prompt appears only when waiting would be long or there is
 * nothing to do (src/game/sleep.ts sleepOffers): once Percy has stopped for the day, while a charge or a send
 * has a while to go, or while Ginny waits on Percy with no mission to fly. None comes up in a dust storm. In the
 * sandbox it is always up while parked. Only one sleep is ever shown: the shortest.
 * Z or a click takes it. While a sleep plays the same card says what she sleeps
 * toward, and Z, Escape or a click wakes her where she is. An install shows only
 * its progress.
 */
export function SleepPrompt() {
  const hud = useFlightHud()
  const live = useCampaign((state) => state.live)
  const sleeping = useCampaign((state) => state.sleep)
  const workshop = useWorkshop((state) => state.open)
  const menu = useMenu((state) => state.page != null)
  const anytime = useSandbox((state) => state.on)
  const parked = hud.grounded && !hud.crashed && hud.rotor <= 0
  // Offers move slowly; work them out once a game minute, not every frame.
  const minute = Math.floor(live.absSeconds / 60)
  const craftX = Math.round(hud.craftX)
  const craftZ = Math.round(hud.craftZ)
  const distance = Math.round(hud.roverDistance * 2) / 2
  const asleep = sleeping != null
  // A storm's warning takes the offer down at once.
  const stormy = pressingStorm(live) != null
  const onPad = hud.onPad
  const { outbound, analyses, missions, owned, carried, cargo, placed, focus, finds, meteorite } = live
  const offers = useMemo(
    () =>
      parked && !asleep && !stormy && minute >= 0
        ? sleepOffers(
            { ...useCampaign.getState().live, outbound, analyses, missions, owned, carried, cargo, placed, focus, finds, meteorite },
            { roverDistance: distance, onPad, craft: { x: craftX, z: craftZ }, anytime },
          )
        : [],
    [parked, asleep, stormy, minute, distance, onPad, craftX, craftZ, outbound, analyses, missions, owned, carried, cargo, placed, focus, finds, meteorite, anytime],
  )
  const first = workshop || menu ? null : shortestOffer(offers)

  const wake = () => {
    const { roverDistance, onPad } = useFlightHud.getState()
    useCampaign.getState().wake(roverDistance, onPad)
  }
  useEscapeLayer(sleeping != null && sleeping.goal !== 'install', wake)

  // The gamepad's ○ does the same, but says nothing with no offer up: in flight it is the winch.
  usePadPress((button) => {
    if (button !== 'circle') return
    if (asleep) {
      if (sleeping.goal !== 'install') wake()
    } else if (first) useCampaign.getState().startSleep(first.goal, hud.roverDistance, hud.onPad)
  })

  // Z: take the first offer, or wake.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyZ' || event.repeat || isTyping(event)) return
      const state = useCampaign.getState()
      if (state.sleep) {
        if (state.sleep.goal !== 'install') wake()
        return
      }
      const { roverDistance, onPad, grounded, crashed, rotor } = useFlightHud.getState()
      if (first) state.startSleep(first.goal, roverDistance, onPad)
      // Never a silent key: she sleeps only with the rotors stopped, and only when there is a wait.
      else if (!workshop && !menu && !crashed) {
        state.notify(!grounded ? 'Land to sleep.' : rotor > 0 ? 'The rotors are still turning.' : 'Nothing to sleep for right now.')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [first, workshop, menu])

  if (sleeping?.goal === 'install') {
    // An install runs at the normal clock: just say what is going on and how far along it is.
    const fitting = upgradeById(sleeping.upgradeId ?? '')
    const progress = sleeping.seconds > 0 ? Math.min(1, sleeping.elapsed / sleeping.seconds) : 1
    return (
      <div className="sleep-prompt installing" role="status">
        <span className="install-icon" aria-hidden="true" />
        <span className="sleep-prompt-text">{sleeping.reaching != null ? 'Percy is reaching for Ginny' : `${sleeping.software ? 'Receiving' : 'Fitting'} ${fitting?.name ?? 'the upgrade'}`}</span>
        <span className="install-bar" aria-hidden="true">
          <span style={{ width: `${progress * 100}%` }} />
        </span>
      </div>
    )
  }

  if (sleeping) {
    return (
      <button
        type="button"
        className="sleep-card running"
        onMouseDown={keepFlightKeys}
        onClick={wake}
        aria-label="Wake up"
      >
        <span className="sleep-moon" aria-hidden="true" />
        <span className="sleep-card-action">{sleepingToward[sleeping.goal]}</span>
        <Key k="Z" className="sleep-card-key" />
      </button>
    )
  }

  if (!first) return null
  return (
    <button
      type="button"
      className="sleep-card"
      key={first.goal}
      onMouseDown={keepFlightKeys}
      onClick={() => useCampaign.getState().startSleep(first.goal, hud.roverDistance, hud.onPad)}
    >
      <span className="sleep-moon" aria-hidden="true" />
      <span className="sleep-card-lines">
        <span className="sleep-card-action">{first.action}</span>
        {first.note ? <span className="sleep-card-note">{first.note}</span> : null}
      </span>
      <Key k="Z" className="sleep-card-key" />
    </button>
  )
}

const sleepingToward: Record<SleepGoal, string> = {
  sunrise: 'Sleeping until morning',
  dark: 'Sleeping until dark',
  charge: 'Sleeping until charged',
  send: 'Sleeping until the files are sent',
  parked: 'Sleeping while Percy drives',
  analysis: "Sleeping until Percy's analysis is done",
  crossing: 'Sleeping until Phobos is near the sun',
  earth: 'Sleeping until Earth is up',
  install: 'Fitting the upgrade',
}

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
}

/** A soft dusk over the view while a sleep plays, so the fast-forward reads as time passing. */
export function SleepVeil() {
  // Not for an install: the arm's work is the thing to watch.
  const sleeping = useCampaign((state) => state.sleep != null && state.sleep.goal !== 'install')
  return sleeping ? <div className="sleep-veil" aria-hidden="true" /> : null
}
