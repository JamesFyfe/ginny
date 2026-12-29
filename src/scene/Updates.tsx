import { useEffect } from 'react'
import { updateTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { urgentMissions, type Campaign } from '../game/campaign.ts'
import { missions } from '../game/mission.ts'
import { clockAt, formatLocalTime } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useMenu } from './menu.ts'
import { useControlText } from './pad.ts'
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

type LineKind = 'update' | 'team' | 'find' | 'lab'

/** One line of the log: an update, or a message from the science team or Percy. */
type LogLine = { key: string; text: string; at: number; read: boolean; kind: LineKind; dismiss: () => void }

/** Updates and messages together, oldest first. */
function logLines(live: Campaign): LogLine[] {
  const { dismiss, readMessage } = useCampaign.getState()
  const updates = live.log.map((item) => ({
    key: `u${item.id}`,
    text: item.text,
    at: item.at,
    read: item.read,
    kind: 'update' as const,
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
      dismiss: () => readMessage(item.id),
    }
  })
  // Stable: an update and the message it triggered share a time; the update goes first.
  return [...updates, ...team].sort((a, b) => a.at - b.at)
}

// The mission board covers routine finds. Only interrupt for a live urgent mission or an alert.
function toastLines(live: Campaign): LogLine[] {
  const urgent = urgentMissions(live).flatMap(({ def, state }) =>
    state.status === 'captured' ? [] : def.finds.map((id) => `mfind-${id}`),
  )
  const unread = logLines(live).filter((line) => !line.read)
  // A timed sighting can expire while other updates wait.
  return [...unread.filter((line) => urgent.includes(line.key)), ...unread.filter((line) => line.kind === 'update')]
}

/** What an urgent mission is called instead of urgent (MissionDef.tag), from the key of its find's line. */
function tagFor(key: string): string | undefined {
  return missions.find((def) => def.tag && def.finds.some((id) => key === `mfind-${id}`))?.tag
}

/** "Sol 3 · 14:20". */
function stamp(absSeconds: number): string {
  const clock = clockAt(absSeconds, timeTuning)
  return `Sol ${clock.sol} · ${formatLocalTime(clock)}`
}

const labels: Record<LineKind, string> = { update: '', team: 'Science team', find: "Percy's find", lab: "Percy's lab" }

/** Show one temporary alert at a time. Menu · Log retains the full history. */
export function Updates() {
  const live = useCampaign((state) => state.live)
  const menuOpen = useMenu((state) => state.page != null)
  const unread = toastLines(live)
  const words = useControlText()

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
          className={`update ${line.kind}${tagFor(line.key) ? ' calm' : ''}`}
          style={{ animationDuration: `0.2s, ${toastSeconds(line.text)}s` }}
          onMouseDown={keepFlightKeys}
          onClick={line.dismiss}
        >
          {line.kind === 'find' ? <header className="label">{tagFor(line.key) ?? 'Urgent mission'}</header> : null}
          <p>{words(line.text)}</p>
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
  const words = useControlText()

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
      {words(text)}
    </div>
  )
}

/** Menu page: every update and message so far, newest first. */
export function UpdateLog() {
  const live = useCampaign((state) => state.live)
  const lines = logLines(live).reverse()
  const words = useControlText()
  if (lines.length === 0) return <p className="menu-text">No updates yet.</p>
  return (
    <ul className="update-log">
      {lines.map((line) => (
        <li key={line.key} className={line.kind === 'update' ? undefined : 'team'}>
          <span className="update-time">
            {stamp(line.at)}
            {labels[line.kind] ? ` · ${labels[line.kind]}` : ''}
          </span>
          <p>{words(line.text)}</p>
        </li>
      ))}
    </ul>
  )
}
