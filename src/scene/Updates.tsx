import { useEffect } from 'react'
import { updateTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import type { Campaign } from '../game/campaign.ts'
import { clockAt, formatLocalTime } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useMenu } from './menu.ts'
import { keepFlightKeys } from './ui.ts'

/** Unread updates on screen at once; the rest wait behind a "+N more" line. */
const visibleUpdates = 3

/** Real seconds each update has been on screen, by line key. */
const onScreen = new Map<string, number>()
const expiryTick = 0.25

/** Seconds a hint stays: about 15 characters a second, never under 6 s. */
function hintSeconds(text: string): number {
  return Math.max(6, Math.min(20, 3 + text.length / 15))
}

/** One line of the log: an update, or a message from the science team. */
type LogLine = { key: string; text: string; at: number; read: boolean; team: boolean; dismiss: () => void }

/** Updates and team messages together, oldest first. */
function logLines(live: Campaign): LogLine[] {
  const { dismiss, readMessage } = useCampaign.getState()
  const updates = live.log.map((item) => ({
    key: `u${item.id}`,
    text: item.text,
    at: item.at,
    read: item.read,
    team: false,
    dismiss: () => dismiss(item.id),
  }))
  const team = live.messages.map((item) => ({
    key: `m${item.id}`,
    text: item.text,
    at: item.at,
    read: item.read,
    team: true,
    dismiss: () => readMessage(item.id),
  }))
  // Stable: an update and the message it triggered share a time; the update goes first.
  return [...updates, ...team].sort((a, b) => a.at - b.at)
}

/** "Sol 3 · 14:20". */
function stamp(absSeconds: number): string {
  const clock = clockAt(absSeconds, timeTuning)
  return `Sol ${clock.sol} · ${formatLocalTime(clock)}`
}

function dismissAll(live: Campaign) {
  const state = useCampaign.getState()
  state.dismiss('all')
  if (live.messages.some((item) => !item.read)) state.readMessages()
}

/**
 * Updates (awards, Percy's news, results, the science team) show bottom left until
 * dismissed (× on each, or X for the oldest) or until updateTuning.expireSeconds
 * on screen. Every one stays in the log (menu).
 */
export function Updates() {
  const live = useCampaign((state) => state.live)
  const menuOpen = useMenu((state) => state.page != null)
  const unread = logLines(live).filter((line) => !line.read)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'KeyX' || event.repeat || useMenu.getState().page != null) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      const oldest = logLines(useCampaign.getState().live).find((line) => !line.read)
      oldest?.dismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Each card on screen counts its own time and clears itself when it is up. Hidden behind the menu, it waits.
  useEffect(() => {
    const handle = window.setInterval(() => {
      if (useMenu.getState().page != null) return
      const shown = logLines(useCampaign.getState().live)
        .filter((line) => !line.read)
        .slice(0, visibleUpdates)
      for (const line of shown) {
        const seconds = (onScreen.get(line.key) ?? 0) + expiryTick
        onScreen.set(line.key, seconds)
        if (seconds >= updateTuning.expireSeconds) {
          onScreen.delete(line.key)
          line.dismiss()
        }
      }
    }, expiryTick * 1000)
    return () => window.clearInterval(handle)
  }, [])

  if (unread.length === 0 || menuOpen) return null
  const shown = unread.slice(0, visibleUpdates)
  const more = unread.length - shown.length
  return (
    <section className="updates" aria-label="Updates" aria-live="polite">
      {shown.map((line, index) => (
        <article key={line.key} className={line.team ? 'update team' : 'update'}>
          <header>
            <span className="label">{line.team ? 'Science team' : 'Update'}</span>
            <span className="update-time">{stamp(line.at)}</span>
            <button
              type="button"
              className="update-close quiet"
              aria-label="Dismiss"
              onMouseDown={keepFlightKeys}
              onClick={line.dismiss}
            >
              ×
            </button>
          </header>
          <p>{line.text}</p>
          {index === 0 ? <span className="update-key">X to dismiss</span> : null}
        </article>
      ))}
      {more > 0 || unread.length > 1 ? (
        <footer className="updates-foot">
          {more > 0 ? <span>+{more} more</span> : <span />}
          <button type="button" className="update-all quiet" onMouseDown={keepFlightKeys} onClick={() => dismissAll(live)}>
            Dismiss all
          </button>
        </footer>
      ) : null}
    </section>
  )
}

/** A short answer to a key press, bottom centre, gone after a few seconds. Not logged. */
export function Hint() {
  const text = useCampaign((state) => state.live.hint)
  const id = useCampaign((state) => state.live.hintId)

  useEffect(() => {
    if (!text) return
    const handle = window.setTimeout(() => {
      const live = useCampaign.getState().live
      if (live.hintId === id) useCampaign.setState({ live: { ...live, hint: '' } })
    }, hintSeconds(text) * 1000)
    return () => window.clearTimeout(handle)
  }, [id, text])

  if (!text) return null
  return (
    <div className="toast" role="status" key={id}>
      {text}
    </div>
  )
}

/** Menu page: every update and message so far, newest first. */
export function UpdateLog() {
  const live = useCampaign((state) => state.live)
  const lines = logLines(live).reverse()
  if (lines.length === 0) return <p className="menu-text">Nothing yet. Updates land here as they happen.</p>
  return (
    <ul className="update-log">
      {lines.map((line) => (
        <li key={line.key} className={line.team ? 'team' : undefined}>
          <span className="update-time">
            {stamp(line.at)}
            {line.team ? ' · Science team' : ''}
          </span>
          <p>{line.text}</p>
        </li>
      ))}
    </ul>
  )
}
