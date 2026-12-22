import { useEffect } from 'react'
import { updateTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import type { Campaign } from '../game/campaign.ts'
import { waitsForDebrief } from '../game/debrief.ts'
import { missions } from '../game/mission.ts'
import { clockAt, formatLocalTime } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useMenu } from './menu.ts'
import { keepFlightKeys } from './ui.ts'

/** Real seconds each toast has been on screen, by line key. */
const onScreen = new Map<string, number>()
const expiryTick = 0.25

/** Seconds a hint stays: about 15 characters a second, never under 6 s. */
function hintSeconds(text: string): number {
  return Math.max(6, Math.min(20, 3 + text.length / 15))
}

/** Seconds a toast stays on screen: its reading time, within updateTuning's bounds. */
function toastSeconds(text: string): number {
  const { baseSeconds, charsPerSecond, minSeconds, maxSeconds } = updateTuning
  return Math.max(minSeconds, Math.min(maxSeconds, baseSeconds + text.length / charsPerSecond))
}

/** Finds that open a mission: their toast waits until dismissed. */
const missionFinds = new Set(missions.flatMap((def) => def.finds))

type LineKind = 'update' | 'team' | 'find' | 'lab'

/** One line of the log: an update, or a message from the science team or Percy. */
type LogLine = { key: string; text: string; at: number; read: boolean; kind: LineKind; sticky: boolean; dismiss: () => void }

/** Updates and messages together, oldest first. */
function logLines(live: Campaign): LogLine[] {
  const { dismiss, readMessage } = useCampaign.getState()
  const updates = live.log.map((item) => ({
    key: `u${item.id}`,
    text: item.text,
    at: item.at,
    read: item.read,
    kind: 'update' as const,
    sticky: false,
    dismiss: () => dismiss(item.id),
  }))
  const team = live.messages.map((item) => {
    const find = item.id.startsWith('find-') ? item.id.slice('find-'.length) : null
    return {
      key: `m${item.id}`,
      text: item.text,
      at: item.at,
      read: item.read,
      kind: (find ? 'find' : item.id.startsWith('analysis-') ? 'lab' : 'team') as LineKind,
      sticky: find != null && missionFinds.has(find),
      dismiss: () => readMessage(item.id),
    }
  })
  // Stable: an update and the message it triggered share a time; the update goes first.
  return [...updates, ...team].sort((a, b) => a.at - b.at)
}

/** Unread lines for the corner. A mission's analysis and story messages wait for its debrief window instead. */
function toastLines(live: Campaign): LogLine[] {
  return logLines(live).filter((line) => !line.read && !(line.key.startsWith('m') && waitsForDebrief(line.key.slice(1))))
}

/** "Sol 3 · 14:20". */
function stamp(absSeconds: number): string {
  const clock = clockAt(absSeconds, timeTuning)
  return `Sol ${clock.sol} · ${formatLocalTime(clock)}`
}

const labels: Record<LineKind, string> = { update: '', team: 'Science team', find: "Percy's find", lab: "Percy's lab" }

/**
 * Toasts, bottom left: Percy's news, finds, deposit results, new upgrades on offer
 * and the science team's messages between missions. Each fades after its reading
 * time on screen; a find that opens a mission waits until dismissed (× or X).
 * Mission completions go to the debrief window instead. Every line stays in
 * Menu · Log.
 */
export function Updates() {
  const live = useCampaign((state) => state.live)
  const menuOpen = useMenu((state) => state.page != null)
  const unread = toastLines(live)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'KeyX' || event.repeat || useMenu.getState().page != null) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      toastLines(useCampaign.getState().live)[0]?.dismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Each toast on screen counts its own time and clears itself when it is up. Hidden behind the menu, it waits.
  useEffect(() => {
    const handle = window.setInterval(() => {
      if (useMenu.getState().page != null) return
      const shown = toastLines(useCampaign.getState().live).slice(0, updateTuning.visible)
      for (const line of shown) {
        if (line.sticky) continue
        const seconds = (onScreen.get(line.key) ?? 0) + expiryTick
        onScreen.set(line.key, seconds)
        if (seconds >= toastSeconds(line.text)) {
          onScreen.delete(line.key)
          line.dismiss()
        }
      }
    }, expiryTick * 1000)
    return () => window.clearInterval(handle)
  }, [])

  if (unread.length === 0 || menuOpen) return null
  const shown = unread.slice(0, updateTuning.visible)
  const more = unread.length - shown.length
  return (
    <section className="updates" aria-label="Updates" aria-live="polite">
      {shown.map((line) => (
        <article
          key={line.key}
          className={['update', line.kind, line.sticky ? 'sticky' : ''].filter(Boolean).join(' ')}
          style={line.sticky ? undefined : { animationDuration: `0.2s, ${toastSeconds(line.text)}s` }}
          onMouseDown={keepFlightKeys}
          onClick={line.sticky ? undefined : line.dismiss}
        >
          {labels[line.kind] || line.sticky ? (
            <header>
              <span className="label">{labels[line.kind]}</span>
              {line.sticky ? (
                <button type="button" className="update-close quiet" aria-label="Dismiss" onMouseDown={keepFlightKeys} onClick={line.dismiss}>
                  ×
                </button>
              ) : null}
            </header>
          ) : null}
          <p>{line.text}</p>
          {line.sticky ? <span className="update-key">New mission on the board · X to dismiss</span> : null}
        </article>
      ))}
      {more > 0 ? (
        <footer className="updates-foot">
          <span>+{more} more</span>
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
        <li key={line.key} className={line.kind === 'update' ? undefined : 'team'}>
          <span className="update-time">
            {stamp(line.at)}
            {labels[line.kind] ? ` · ${labels[line.kind]}` : ''}
          </span>
          <p>{line.text}</p>
        </li>
      ))}
    </ul>
  )
}
