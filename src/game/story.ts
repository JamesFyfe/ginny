/**
 * Messages from the science team at story beats (docs/story.md). They are rare,
 * arrive with the notice that caused them (never as a wait), and are kept in the
 * campaign's message log so the board can show them again.
 *
 * Content is src/content/messages.json: each entry names the event it follows.
 */
import messagesJson from '../content/messages.json'

/** What can trigger a message. Raised by campaign.ts. */
export type StoryEvent =
  | { kind: 'mission-complete'; id: string }
  | { kind: 'analysis-done'; sampleId: string; missionId: string }
  | { kind: 'find'; id: string }
  | { kind: 'stop-reached'; stop: number }

/** `on` matches an event: { "kind": "mission-complete", "id": "the-lakes-edge" }, { "kind": "stop-reached", "stop": 4 }. */
export type MessageDef = { id: string; on: StoryEvent; text: string }

/** A message received, as kept in the campaign and the save. */
export type TeamMessage = { id: string; text: string; at: number; read: boolean }

const kinds = ['mission-complete', 'analysis-done', 'find', 'stop-reached'] as const

export function parseMessages(raw: unknown): MessageDef[] {
  if (!Array.isArray(raw)) throw new Error('messages must be an array')
  const seen = new Set<string>()
  return raw.map((entry, index) => {
    const label = `messages[${index}]`
    if (typeof entry !== 'object' || entry === null) throw new Error(`${label} must be an object`)
    const { id, on, text } = entry as Record<string, unknown>
    if (typeof id !== 'string' || !id) throw new Error(`${label}: "id" must be a non-empty string`)
    if (typeof text !== 'string' || !text) throw new Error(`${label}: "text" must be a non-empty string`)
    if (typeof on !== 'object' || on === null) throw new Error(`${label}: "on" must be an object`)
    const event = on as Record<string, unknown>
    if (!kinds.includes(event.kind as (typeof kinds)[number])) throw new Error(`${label}: unknown "on.kind"`)
    if (seen.has(id)) throw new Error(`messages: duplicate id "${id}"`)
    seen.add(id)
    return { id, on: event as StoryEvent, text }
  })
}

export const messageDefs: readonly MessageDef[] = Object.freeze(parseMessages(messagesJson))

function matches(on: StoryEvent, event: StoryEvent): boolean {
  if (on.kind !== event.kind) return false
  switch (on.kind) {
    case 'mission-complete':
      return on.id === (event as typeof on).id
    case 'analysis-done':
      return on.sampleId === (event as typeof on).sampleId
    case 'find':
      return on.id === (event as typeof on).id
    case 'stop-reached':
      return on.stop === (event as typeof on).stop
  }
}

/** Messages an event triggers, skipping any already received. */
export function messagesFor(event: StoryEvent, received: readonly { id: string }[] = []): MessageDef[] {
  return messageDefs.filter((def) => matches(def.on, event) && !received.some((got) => got.id === def.id))
}
