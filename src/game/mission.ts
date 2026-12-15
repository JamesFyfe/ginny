import missionsJson from '../content/missions.json'

export type MissionStatus = 'available' | 'active' | 'captured' | 'complete'

export type MissionDef = {
  id: string
  title: string
  briefing: string
  objective: string
  kind: 'photo'
  minAgl: number
  photoBytes: number
  insight: number
  bonusInsight: number
  targetSol: number
}

export type MissionState = {
  id: string
  status: MissionStatus
}

export type ShutterReason = 'not-active' | 'already' | 'grounded' | 'wrong-camera' | 'too-low'

export type ShutterResult =
  | { ok: true; bytes: number; agl: number }
  | { ok: false; reason: ShutterReason }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(obj: Record<string, unknown>, key: string, label: string): string {
  const value = obj[key]
  if (typeof value !== 'string') {
    throw new Error(`${label}: "${key}" must be a string`)
  }
  return value
}

function requireNumber(obj: Record<string, unknown>, key: string, label: string): number {
  const value = obj[key]
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new Error(`${label}: "${key}" must be a number`)
  }
  return value
}

function parseMissionDef(raw: unknown, index: number): MissionDef {
  const label = `missions[${index}]`
  if (!isRecord(raw)) {
    throw new Error(`${label} must be an object`)
  }
  const kind = raw.kind
  if (kind !== 'photo') {
    throw new Error(`${label}: "kind" must be "photo"`)
  }
  return {
    id: requireString(raw, 'id', label),
    title: requireString(raw, 'title', label),
    briefing: requireString(raw, 'briefing', label),
    objective: requireString(raw, 'objective', label),
    kind: 'photo',
    minAgl: requireNumber(raw, 'minAgl', label),
    photoBytes: requireNumber(raw, 'photoBytes', label),
    insight: requireNumber(raw, 'insight', label),
    bonusInsight: requireNumber(raw, 'bonusInsight', label),
    targetSol: requireNumber(raw, 'targetSol', label),
  }
}

function parseMissions(raw: unknown): MissionDef[] {
  if (!Array.isArray(raw)) {
    throw new Error('missions must be an array')
  }
  return raw.map((entry, index) => parseMissionDef(entry, index))
}

export const missions: readonly MissionDef[] = Object.freeze(parseMissions(missionsJson))

export function initialMissions(defs: readonly MissionDef[]): MissionState[] {
  return defs.map((def) => ({ id: def.id, status: 'available' }))
}

function copyStates(states: readonly MissionState[]): MissionState[] {
  return states.map((state) => ({ ...state }))
}

export function acceptMission(states: readonly MissionState[], id: string): MissionState[] {
  const next = copyStates(states)
  if (next.some((state) => state.status === 'active' || state.status === 'captured')) {
    return next
  }
  const index = next.findIndex((state) => state.id === id)
  if (index < 0 || next[index].status !== 'available') {
    return next
  }
  next[index] = { ...next[index], status: 'active' }
  return next
}

export function judgePhoto(
  def: MissionDef,
  status: MissionStatus,
  agl: number,
  airborne: boolean,
  onboardCamera: boolean,
): ShutterResult {
  if (status === 'available' || status === 'complete') {
    return { ok: false, reason: 'not-active' }
  }
  if (status === 'captured') {
    return { ok: false, reason: 'already' }
  }
  if (!airborne) {
    return { ok: false, reason: 'grounded' }
  }
  if (!onboardCamera) {
    return { ok: false, reason: 'wrong-camera' }
  }
  if (agl < def.minAgl) {
    return { ok: false, reason: 'too-low' }
  }
  return { ok: true, bytes: def.photoBytes, agl }
}

export function markCaptured(states: readonly MissionState[], id: string): MissionState[] {
  return copyStates(states).map((state) =>
    state.id === id && state.status === 'active' ? { ...state, status: 'captured' } : state,
  )
}

export function markComplete(states: readonly MissionState[], id: string): MissionState[] {
  return copyStates(states).map((state) =>
    state.id === id && state.status === 'captured' ? { ...state, status: 'complete' } : state,
  )
}

export function missionById(defs: readonly MissionDef[], id: string): MissionDef | undefined {
  return defs.find((def) => def.id === id)
}

export function activeMission(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
): { state: MissionState; def: MissionDef } | undefined {
  for (const state of states) {
    if (state.status !== 'active' && state.status !== 'captured') continue
    const def = missionById(defs, state.id)
    if (!def) continue
    return { state, def }
  }
  return undefined
}