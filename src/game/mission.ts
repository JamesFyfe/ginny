/**
 * Mission definitions (src/content/missions.json), their per-save state, and the
 * pure rules for availability and for judging a shot. See docs/missions.md.
 */
import missionsJson from '../content/missions.json'
import { siteById } from '../config/sites.ts'
import { resolveBriefing } from './briefing.ts'

/**
 * locked: not offered yet. available: on the board, no shots yet. active: some
 * shots taken. captured: every shot taken, files still sending. complete: the
 * rover has them all. Any available or active mission can take shots; there is
 * no accept step.
 */
export type MissionStatus = 'locked' | 'available' | 'active' | 'captured' | 'complete'

/** "rover" means Percy (Perseverance) itself, wherever it is parked. */
export const roverSite = 'rover'

export type ShotDef = {
  label: string
  /** A site id from src/config/sites.ts, or "rover". Absent means anywhere. */
  site?: string
  /** Horizontal metres from the site. Required when site is set. */
  radius?: number
  minAgl?: number
  maxAgl?: number
  /** Grounded and not crashed. Otherwise the shot is taken in the air. */
  landed: boolean
  /** Something that has to be in the picture. Only "rover" so far. */
  frame?: string
  /** The framed subject has to be seen from above, looking steeply down at it. */
  overhead?: boolean
  /** Percy has to be parked at a science stop with its arm at work. */
  roverWorking?: boolean
  /**
   * No picture: landing inside the site's radius completes the shot by itself,
   * and there is no file to send. Always landed.
   */
  arrive?: boolean
  /** File size of the picture. 0 for an arrive shot. */
  bytes: number
  /**
   * Landed inside the circle, Ginny takes a sample with this tool and carries it
   * until the hand-over at Percy's arm. Always landed; no file (bytes 0).
   * The mission's `sample` names what Percy analyses.
   */
  sample?: SampleTool
  /** An instrument reading instead of a picture. Needs the instrument owned. */
  instrument?: InstrumentKind
  /** Only after sunset, before sunrise (sun below the horizon). */
  night?: boolean
  /** Only with the landing light switched on. */
  light?: boolean
}

/** How Ginny takes a sample: the scoop from the start, the drill with the Drill sampler. */
export type SampleTool = 'scoop' | 'drill'
/** Instruments that read instead of photograph. */
export type InstrumentKind = 'spectrometer' | 'radar'

/**
 * What Percy's lab makes of a mission's sample. The mission completes, and pays,
 * when the analysis returns; the analysed sample stays in Percy's store as a
 * material for upgrades (src/content/upgrades.json `material`).
 */
export type SampleDef = {
  /** Material id, unique across missions. Upgrades name it as their material. */
  id: string
  /** "Spherule glass", for the board and the workshop. */
  name: string
  /** Game hours the analysis takes, 1–4. */
  hours: number
  /** The result text, in the science team's voice. Carries the story. */
  result: string
}

export type MissionDef = {
  id: string
  title: string
  briefing: string
  objective: string
  /** Campaign stop index where the board offers it. 0 is the pad. */
  stop: number
  /** Mission ids that must be complete. */
  requires: string[]
  /** Upgrade ids that must be owned. */
  upgrades: string[]
  /** Percy's finds (src/content/finds.json ids) that must have happened. */
  finds: string[]
  /** On the main path: a departure mission or one that leads to one. Defaults to false; missions.json states it on every mission. */
  required: boolean
  /** Sample missions: what Percy analyses. Completion waits on the analysis. */
  sample?: SampleDef
  /** Completing it plays the ending. */
  ending?: boolean
  /** Shots must be taken in list order. */
  ordered: boolean
  shots: ShotDef[]
  insight: number
  bonusInsight: number
  /** Bonus is paid when the last file arrives by sol (unlock sol + bonusSols). */
  bonusSols: number
}

export type MissionState = {
  id: string
  status: MissionStatus
  /** Indices into the def's shots that are stored, in the order taken. */
  taken: number[]
  /** Campaign absSeconds when it became available. Null while locked. */
  availableAt: number | null
}

/** What the shutter knows about the craft at the moment P is pressed. Pictures always come from the onboard camera. */
export type ShutterContext = {
  x: number
  z: number
  yaw: number
  agl: number
  airborne: boolean
  grounded: boolean
  crashed: boolean
  /** `y` is the rover's middle; only shots with a frame need it. */
  rover: { x: number; z: number; y?: number }
  /** The onboard camera's position and unit view direction. Only shots with a frame need it. */
  view?: CameraView
  /** Percy is parked at a science stop, working. Only shots with roverWorking need it. */
  roverWorking?: boolean
  /** Sun elevation, radians. Only shots with night need it; absent counts as day. */
  sunElevation?: number
  /** The landing light is on. Only shots with light need it. */
  lightOn?: boolean
  /** Instruments owned. Only instrument shots need it. */
  instruments?: readonly InstrumentKind[]
  /** Sample tools owned (the scoop always). Only sample shots need it. */
  tools?: readonly SampleTool[]
  /** Samples Ginny can still carry. Only sample shots need it; absent counts as room. */
  freeSlots?: number
  /**
   * Multiplies the radius of photos taken in the air (Camera II's zoom,
   * shotRadiusScaleFor). Landed shots, arrivals, samples and readings keep theirs. Absent is 1.
   */
  radiusScale?: number
}

export type CameraView = {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
}

/**
 * How the frame check reads the onboard camera. The cone is a little inside
 * the 50° lens, so the subject is properly in the picture, not on its edge.
 */
export const framing = {
  /** Radians off the view axis that still counts as in the picture. */
  halfAngle: (21 * Math.PI) / 180,
  /** Overhead: the line to the subject must drop at least this far below level. */
  minDownAngle: (50 * Math.PI) / 180,
  /** Rover centre above the ground under it, m. */
  roverMiddle: 1,
} as const

export type ShotRefusal =
  | 'crashed'
  | 'land'
  | 'lift-off'
  | 'too-far'
  | 'too-low'
  | 'too-high'
  | 'not-in-frame'
  | 'not-overhead'
  | 'rover-idle'
  | 'arrive'
  | 'need-night'
  | 'need-light'
  | 'need-instrument'
  | 'need-tool'
  | 'hands-full'

export type ShotVerdict = { ok: true } | { ok: false; reason: ShotRefusal; message: string }

export type LockReason =
  | { kind: 'stop'; stop: number }
  | { kind: 'mission'; id: string }
  | { kind: 'upgrade'; id: string }
  | { kind: 'find'; id: string }

// ---------------------------------------------------------------------------
// Parsing

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(obj: Record<string, unknown>, key: string, label: string): string {
  const value = obj[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label}: "${key}" must be a non-empty string`)
  }
  return value
}

function requireNumber(obj: Record<string, unknown>, key: string, label: string): number {
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label}: "${key}" must be a number`)
  }
  return value
}

function optionalNumber(obj: Record<string, unknown>, key: string, label: string): number | undefined {
  if (obj[key] === undefined) return undefined
  return requireNumber(obj, key, label)
}

function stringList(obj: Record<string, unknown>, key: string, label: string): string[] {
  const value = obj[key]
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`${label}: "${key}" must be a list of strings`)
  }
  return [...(value as string[])]
}

function parseShot(raw: unknown, label: string): ShotDef {
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  if (raw.arrive !== undefined && typeof raw.arrive !== 'boolean') {
    throw new Error(`${label}: "arrive" must be true or false`)
  }
  const arrive = raw.arrive === true
  // A sample shot takes no picture, so it has no file either.
  const noFile = arrive || raw.sample !== undefined
  const shot: ShotDef = {
    label: requireString(raw, 'label', label),
    landed: arrive,
    bytes: noFile ? 0 : requireNumber(raw, 'bytes', label),
  }
  if (arrive) {
    shot.arrive = true
    if (raw.site === undefined) throw new Error(`${label}: "arrive" needs a "site"`)
    if (raw.bytes !== undefined) throw new Error(`${label}: an arrive shot has no file, so no "bytes"`)
    if (raw.frame !== undefined) throw new Error(`${label}: an arrive shot takes no picture, so no "frame"`)
  } else if (raw.sample !== undefined) {
    if (raw.bytes !== undefined) throw new Error(`${label}: a sample shot has no file, so no "bytes"`)
  } else if (shot.bytes <= 0) throw new Error(`${label}: "bytes" must be positive`)
  if (raw.landed !== undefined) {
    if (arrive && raw.landed !== true) throw new Error(`${label}: an arrive shot is always landed`)
    if (typeof raw.landed !== 'boolean') throw new Error(`${label}: "landed" must be true or false`)
    shot.landed = raw.landed
  }
  if (raw.site !== undefined) {
    const site = requireString(raw, 'site', label)
    if (site !== roverSite && !siteById(site)) {
      throw new Error(`${label}: unknown site "${site}"`)
    }
    shot.site = site
    const radius = requireNumber(raw, 'radius', label)
    if (radius <= 0) throw new Error(`${label}: "radius" must be positive`)
    shot.radius = radius
  } else if (raw.radius !== undefined) {
    throw new Error(`${label}: "radius" needs a "site"`)
  }
  const minAgl = optionalNumber(raw, 'minAgl', label)
  const maxAgl = optionalNumber(raw, 'maxAgl', label)
  if ((minAgl !== undefined || maxAgl !== undefined) && shot.landed) {
    throw new Error(`${label}: a landed shot has no height band`)
  }
  if (minAgl !== undefined && maxAgl !== undefined && minAgl >= maxAgl) {
    throw new Error(`${label}: "minAgl" must be below "maxAgl"`)
  }
  if (raw.frame !== undefined) {
    const frame = requireString(raw, 'frame', label)
    if (frame !== roverSite) throw new Error(`${label}: "frame" can only be "${roverSite}"`)
    shot.frame = frame
  }
  if (raw.overhead !== undefined) {
    if (typeof raw.overhead !== 'boolean') throw new Error(`${label}: "overhead" must be true or false`)
    if (raw.overhead && shot.frame === undefined) throw new Error(`${label}: "overhead" needs a "frame"`)
    if (raw.overhead) shot.overhead = true
  }
  if (raw.roverWorking !== undefined) {
    if (typeof raw.roverWorking !== 'boolean') throw new Error(`${label}: "roverWorking" must be true or false`)
    if (arrive) throw new Error(`${label}: an arrive shot takes no picture, so no "roverWorking"`)
    if (raw.roverWorking) shot.roverWorking = true
  }
  if (minAgl !== undefined) shot.minAgl = minAgl
  if (maxAgl !== undefined) shot.maxAgl = maxAgl
  if (raw.sample !== undefined) {
    if (raw.sample !== 'scoop' && raw.sample !== 'drill') throw new Error(`${label}: "sample" must be "scoop" or "drill"`)
    if (arrive) throw new Error(`${label}: a sample shot is not an arrive shot`)
    if (shot.site === undefined) throw new Error(`${label}: a sample shot needs a "site"`)
    if (!shot.landed) throw new Error(`${label}: a sample is taken on the ground, so "landed": true`)
    shot.sample = raw.sample
  }
  if (raw.instrument !== undefined) {
    if (raw.instrument !== 'spectrometer' && raw.instrument !== 'radar') {
      throw new Error(`${label}: "instrument" must be "spectrometer" or "radar"`)
    }
    if (arrive || shot.sample) throw new Error(`${label}: an instrument shot is a reading, not an arrival or a sample`)
    shot.instrument = raw.instrument
  }
  for (const key of ['night', 'light'] as const) {
    if (raw[key] === undefined) continue
    if (typeof raw[key] !== 'boolean') throw new Error(`${label}: "${key}" must be true or false`)
    if (raw[key]) shot[key] = true
  }
  return shot
}

function parseSample(raw: unknown, label: string): SampleDef {
  if (!isRecord(raw)) throw new Error(`${label}: "sample" must be an object`)
  const hours = requireNumber(raw, 'hours', label)
  if (hours < 1 || hours > 4) throw new Error(`${label}: sample "hours" must be 1–4`)
  return {
    id: requireString(raw, 'id', label),
    name: requireString(raw, 'name', label),
    hours,
    result: requireString(raw, 'result', label),
  }
}

function parseMissionDef(raw: unknown, index: number): MissionDef {
  const label = `missions[${index}]`
  if (!isRecord(raw)) {
    throw new Error(`${label} must be an object`)
  }
  const id = requireString(raw, 'id', label)
  const where = `${label} (${id})`
  const stop = raw.stop === undefined ? 0 : requireNumber(raw, 'stop', where)
  if (!Number.isInteger(stop) || stop < 0) throw new Error(`${where}: "stop" must be a whole number >= 0`)
  if (raw.ordered !== undefined && typeof raw.ordered !== 'boolean') {
    throw new Error(`${where}: "ordered" must be true or false`)
  }
  if (!Array.isArray(raw.shots) || raw.shots.length === 0) {
    throw new Error(`${where}: "shots" must be a non-empty list`)
  }
  const bonusSols = requireNumber(raw, 'bonusSols', where)
  if (bonusSols < 0) throw new Error(`${where}: "bonusSols" must be >= 0`)
  if (raw.required !== undefined && typeof raw.required !== 'boolean') throw new Error(`${where}: "required" must be true or false`)
  if (raw.ending !== undefined && typeof raw.ending !== 'boolean') throw new Error(`${where}: "ending" must be true or false`)
  const shots = raw.shots.map((shot, i) => parseShot(shot, `${where}.shots[${i}]`))
  const sample = raw.sample === undefined ? undefined : parseSample(raw.sample, where)
  if (sample && !shots.some((shot) => shot.sample)) throw new Error(`${where}: a "sample" needs a shot that takes it`)
  if (!sample && shots.some((shot) => shot.sample)) throw new Error(`${where}: a sample shot needs the mission's "sample"`)
  return {
    id,
    title: requireString(raw, 'title', where),
    briefing: resolveBriefing(requireString(raw, 'briefing', where), stop, where),
    objective: resolveBriefing(requireString(raw, 'objective', where), stop, where),
    stop,
    requires: stringList(raw, 'requires', where),
    upgrades: stringList(raw, 'upgrades', where),
    finds: stringList(raw, 'finds', where),
    required: raw.required === true,
    ...(sample ? { sample } : {}),
    ...(raw.ending ? { ending: true } : {}),
    ordered: raw.ordered === undefined ? true : raw.ordered,
    shots,
    insight: requireNumber(raw, 'insight', where),
    bonusInsight: requireNumber(raw, 'bonusInsight', where),
    bonusSols,
  }
}

export function parseMissions(raw: unknown): MissionDef[] {
  if (!Array.isArray(raw)) {
    throw new Error('missions must be an array')
  }
  const defs = raw.map((entry, index) => parseMissionDef(entry, index))
  const ids = new Set<string>()
  for (const def of defs) {
    if (ids.has(def.id)) throw new Error(`missions: duplicate id "${def.id}"`)
    ids.add(def.id)
  }
  const sampleIds = new Set<string>()
  for (const def of defs) {
    if (!def.sample) continue
    if (sampleIds.has(def.sample.id)) throw new Error(`missions: duplicate sample id "${def.sample.id}"`)
    sampleIds.add(def.sample.id)
  }
  for (const def of defs) {
    for (const required of def.requires) {
      if (required === def.id) throw new Error(`missions (${def.id}): requires itself`)
      if (!ids.has(required)) throw new Error(`missions (${def.id}): requires unknown mission "${required}"`)
    }
  }
  return defs
}

export const missions: readonly MissionDef[] = Object.freeze(parseMissions(missionsJson))

export function missionById(defs: readonly MissionDef[], id: string): MissionDef | undefined {
  return defs.find((def) => def.id === id)
}

// ---------------------------------------------------------------------------
// State

export function initialMissions(defs: readonly MissionDef[]): MissionState[] {
  return defs.map((def) => ({ id: def.id, status: 'locked', taken: [], availableAt: null }))
}

const statuses: readonly MissionStatus[] = ['locked', 'available', 'active', 'captured', 'complete']

/**
 * One state per def, in def order, from whatever an older save holds.
 * Unknown ids are dropped, missing ones start locked, bad fields are repaired.
 */
export function normalizeMissions(
  saved: readonly Partial<MissionState>[],
  defs: readonly MissionDef[],
): MissionState[] {
  return defs.map((def) => {
    const found = saved.find((state) => state?.id === def.id)
    const status = found && statuses.includes(found.status as MissionStatus) ? (found.status as MissionStatus) : 'locked'
    const taken = Array.isArray(found?.taken)
      ? found.taken.filter(
          (index, i, all) =>
            Number.isInteger(index) && index >= 0 && index < def.shots.length && all.indexOf(index) === i,
        )
      : []
    const availableAt = typeof found?.availableAt === 'number' ? found.availableAt : null
    return { id: def.id, status, taken: status === 'available' || status === 'locked' ? [] : taken, availableAt }
  })
}

function copyStates(states: readonly MissionState[]): MissionState[] {
  return states.map((state) => ({ ...state, taken: [...state.taken] }))
}

/** Why a mission is not on the board yet. Empty when it can be offered. */
export function lockReasons(
  def: MissionDef,
  states: readonly MissionState[],
  roverStop: number,
  owned: readonly string[],
  finds: readonly string[] = [],
): LockReason[] {
  const reasons: LockReason[] = []
  if (roverStop < def.stop) reasons.push({ kind: 'stop', stop: def.stop })
  for (const id of def.finds) {
    if (!finds.includes(id)) reasons.push({ kind: 'find', id })
  }
  for (const id of def.requires) {
    if (states.find((state) => state.id === id)?.status !== 'complete') reasons.push({ kind: 'mission', id })
  }
  for (const id of def.upgrades) {
    if (!owned.includes(id)) reasons.push({ kind: 'upgrade', id })
  }
  return reasons
}

/**
 * Moves locked missions whose conditions are met to available, stamping `now`.
 * At most `maxOpen` missions sit on the board; the rest wait, in def order, for a
 * slot. Returns the same array when nothing changed, so it is cheap to call every tick.
 */
export function refreshAvailability(
  states: MissionState[],
  defs: readonly MissionDef[],
  roverStop: number,
  owned: readonly string[],
  now: number,
  finds: readonly string[] = [],
  maxOpen = Number.POSITIVE_INFINITY,
): { states: MissionState[]; unlocked: MissionDef[] } {
  let next: MissionState[] | null = null
  const unlocked: MissionDef[] = []
  let open = states.filter(isOpen).length
  for (let i = 0; i < states.length; i += 1) {
    const state = states[i]
    if (state.status !== 'locked') {
      if (state.availableAt == null) {
        next ??= copyStates(states)
        next[i] = { ...next[i], availableAt: now }
      }
      continue
    }
    const def = missionById(defs, state.id)
    if (!def) continue
    // Read through `next` so a chain of requirements opens in one pass in def order.
    if (lockReasons(def, next ?? states, roverStop, owned, finds).length > 0) continue
    if (open >= maxOpen) continue
    open += 1
    next ??= copyStates(states)
    next[i] = { ...next[i], status: 'available', availableAt: now }
    unlocked.push(def)
  }
  return { states: next ?? states, unlocked }
}

/** Stores shot `index`; once every shot is in, the mission waits on its files. */
export function recordShot(states: readonly MissionState[], def: MissionDef, index: number): MissionState[] {
  return copyStates(states).map((state) => {
    if (state.id !== def.id || !takesShots(state) || state.taken.includes(index)) return state
    const taken = [...state.taken, index]
    return { ...state, taken, status: taken.length >= def.shots.length ? 'captured' : 'active' }
  })
}

export function markComplete(states: readonly MissionState[], id: string): MissionState[] {
  return copyStates(states).map((state) =>
    state.id === id && state.status === 'captured' ? { ...state, status: 'complete' } : state,
  )
}

/** Offered or under way: the shutter can still add pictures to it. */
export function takesShots(state: MissionState): boolean {
  return state.status === 'available' || state.status === 'active'
}

/** On the board: offered, under way, or waiting on its files. */
export function isOpen(state: MissionState): boolean {
  return takesShots(state) || state.status === 'captured'
}

/** Missions on the board, with their defs, in def order. */
export function openMissions(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
): { state: MissionState; def: MissionDef }[] {
  const list: { state: MissionState; def: MissionDef }[] = []
  for (const state of states) {
    if (!isOpen(state)) continue
    const def = missionById(defs, state.id)
    if (def) list.push({ state, def })
  }
  return list
}

/**
 * The mission the board shows and the shutter tries first: `focus` when it is
 * still open, else the first one under way, else the first on offer.
 */
export function focusedMission(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
  focus: string | null,
): { state: MissionState; def: MissionDef } | undefined {
  const open = openMissions(states, defs)
  return (
    open.find((item) => item.def.id === focus) ??
    open.find((item) => item.state.status === 'active' || item.state.status === 'captured') ??
    open[0]
  )
}

/** Shot indices that may be taken next: the first untaken when ordered, else all untaken. */
export function openShots(def: MissionDef, state: MissionState): number[] {
  if (!takesShots(state)) return []
  const open = def.shots.map((_, index) => index).filter((index) => !state.taken.includes(index))
  return def.ordered ? open.slice(0, 1) : open
}

// ---------------------------------------------------------------------------
// Judging a shot

export type ShotTarget = { x: number; z: number; label: string }

/** Where a shot has to be taken from, or null for anywhere. */
export function shotTarget(shot: ShotDef, rover: { x: number; z: number }): ShotTarget | null {
  if (!shot.site) return null
  if (shot.site === roverSite) return { x: rover.x, z: rover.z, label: 'The rover' }
  const site = siteById(shot.site)
  return site ? { x: site.x, z: site.z, label: site.label } : null
}

export function shotDistance(shot: ShotDef, ctx: Pick<ShutterContext, 'x' | 'z' | 'rover'>): number | null {
  const target = shotTarget(shot, ctx.rover)
  return target ? Math.hypot(ctx.x - target.x, ctx.z - target.z) : null
}

function metres(value: number): string {
  return value < 10 ? value.toFixed(1) : String(Math.round(value))
}

/**
 * Whether the craft, right now, satisfies one shot. Checks run in the order the
 * player can fix them: air or ground, range, height, then what is in the picture.
 */
export function judgeShot(shot: ShotDef, ctx: ShutterContext): ShotVerdict {
  if (ctx.crashed) return { ok: false, reason: 'crashed', message: 'The helicopter is down.' }
  if (shot.arrive) {
    const target = shotTarget(shot, ctx.rover)
    const where = target ? ` within ${shot.radius} m of ${target.label === 'The rover' ? 'the rover' : target.label}` : ''
    return { ok: false, reason: 'arrive', message: `No picture needed. Land${where}.` }
  }
  // What Ginny carries cannot be fixed out in the field, so say it first.
  if (shot.instrument && !(ctx.instruments ?? []).includes(shot.instrument)) {
    return { ok: false, reason: 'need-instrument', message: `Needs the ${instrumentName(shot.instrument)}: Percy can fit one at the workshop.` }
  }
  if (shot.sample) {
    if (!(ctx.tools ?? ['scoop']).includes(shot.sample)) {
      return { ok: false, reason: 'need-tool', message: 'Needs the drill: this rock is too hard for the scoop. Percy can fit the Drill sampler.' }
    }
    if ((ctx.freeSlots ?? 1) <= 0) {
      return { ok: false, reason: 'hands-full', message: 'Hands full: hand the sample to Percy first (land beside the rover).' }
    }
  }
  const what = shotNoun(shot)
  if (shot.landed && !ctx.grounded) {
    return { ok: false, reason: 'land', message: `Land first. ${what} is taken on the ground.` }
  }
  if (!shot.landed && !ctx.airborne) {
    return { ok: false, reason: 'lift-off', message: `Lift off first. ${what} is taken in the air.` }
  }
  const target = shotTarget(shot, ctx.rover)
  const radius = shotRadius(shot, ctx.radiusScale)
  if (target && radius !== undefined) {
    const distance = Math.hypot(ctx.x - target.x, ctx.z - target.z)
    if (distance > radius) {
      return {
        ok: false,
        reason: 'too-far',
        message: `${target.label} is ${metres(distance)} m away, get within ${metres(radius)} m.`,
      }
    }
  }
  if (!shot.landed) {
    if (shot.minAgl !== undefined && ctx.agl < shot.minAgl) {
      return { ok: false, reason: 'too-low', message: `Too low: ${metres(ctx.agl)} m, climb to ${shot.minAgl} m.` }
    }
    if (shot.maxAgl !== undefined && ctx.agl > shot.maxAgl) {
      return { ok: false, reason: 'too-high', message: `Too high: ${metres(ctx.agl)} m, stay under ${shot.maxAgl} m.` }
    }
  }
  if (shot.night && !isNight(ctx.sunElevation)) {
    return { ok: false, reason: 'need-night', message: 'This one is taken after dark. Wait for sunset (sleep until evening).' }
  }
  if (shot.light && !ctx.lightOn) {
    return { ok: false, reason: 'need-light', message: 'Too dark to see. Switch the landing light on (L).' }
  }
  if (shot.roverWorking && !ctx.roverWorking) {
    return {
      ok: false,
      reason: 'rover-idle',
      message: 'Percy is not doing science right now. Wait for it to stop at a rock on its drive.',
    }
  }
  if (shot.frame) return judgeFrame(shot, ctx)
  return { ok: true }
}

/** The sun is below the horizon. Absent counts as day. */
export function isNight(sunElevation: number | undefined): boolean {
  return (sunElevation ?? 1) <= 0
}

/**
 * The radius a shot is judged by: photos taken in the air scale with the camera's
 * zoom (Camera II); landed shots, arrivals, samples and instrument readings do not.
 */
export function shotRadius(shot: ShotDef, scale = 1): number | undefined {
  if (shot.radius === undefined) return undefined
  const photoInAir = !shot.landed && !shot.arrive && !shot.sample && !shot.instrument
  return photoInAir && scale > 0 ? shot.radius * scale : shot.radius
}

export function instrumentName(kind: InstrumentKind): string {
  return kind === 'radar' ? 'ground radar' : 'spectrometer'
}

/** "This picture", "This sample", "This reading", "This radar pass": for refusal lines. */
function shotNoun(shot: ShotDef): string {
  if (shot.sample) return 'This sample'
  if (shot.instrument === 'radar') return 'This radar pass'
  if (shot.instrument) return 'This reading'
  return 'This picture'
}

/** What a press of P does for this shot: "scoop", "drill", "spectrometer reading", "radar pass" or "picture". */
export function shotAction(shot: ShotDef): string {
  if (shot.sample) return shot.sample
  if (shot.instrument === 'radar') return 'radar pass'
  if (shot.instrument) return 'spectrometer reading'
  return 'picture'
}

/** Whether the onboard camera has the subject in the picture, and from above when asked. */
export function judgeFrame(shot: ShotDef, ctx: ShutterContext): ShotVerdict {
  const view = ctx.view
  const subject = { x: ctx.rover.x, y: ctx.rover.y ?? 0, z: ctx.rover.z }
  if (!view) return { ok: false, reason: 'not-in-frame', message: 'Put the rover in the picture.' }
  const tx = subject.x - view.x
  const ty = subject.y - view.y
  const tz = subject.z - view.z
  const length = Math.hypot(tx, ty, tz)
  if (length < 1e-6) return { ok: false, reason: 'not-in-frame', message: 'Too close to the rover.' }
  if (shot.overhead) {
    const down = Math.asin(Math.min(1, -ty / length))
    if (down < framing.minDownAngle) {
      return {
        ok: false,
        reason: 'not-overhead',
        message: 'Get above the rover: fly over it so the camera looks down on it.',
      }
    }
  }
  const cos = (tx * view.dx + ty * view.dy + tz * view.dz) / length
  if (cos < Math.cos(framing.halfAngle)) {
    return {
      ok: false,
      reason: 'not-in-frame',
      message: shot.overhead
        ? 'The rover is not in the picture. Aim the camera down at it (move the mouse).'
        : 'The rover is not in the picture. Point the camera at it.',
    }
  }
  return { ok: true }
}

/** Arrive shots on the board that a landing at (x, z) completes, by mission. */
export function arrivalsAt(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
  x: number,
  z: number,
  rover: { x: number; z: number },
): { def: MissionDef; index: number }[] {
  const found: { def: MissionDef; index: number }[] = []
  for (const { def, state } of openMissions(states, defs)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      if (!shot.arrive) continue
      const distance = shotDistance(shot, { x, z, rover })
      if (distance != null && shot.radius !== undefined && distance <= shot.radius) found.push({ def, index })
    }
  }
  return found
}

/**
 * Judges the mission's open shots. Returns the first that passes, else the
 * refusal for the nearest one (which is the only one when ordered).
 */
export function judgeMissionShot(
  def: MissionDef,
  state: MissionState,
  ctx: ShutterContext,
): { ok: true; index: number } | { ok: false; reason: ShotRefusal; message: string } | null {
  const open = openShots(def, state)
  if (open.length === 0) return null
  let refusal: { reason: ShotRefusal; message: string; distance: number } | null = null
  for (const index of open) {
    const shot = def.shots[index]
    const verdict = judgeShot(shot, ctx)
    if (verdict.ok) return { ok: true, index }
    const distance = shotDistance(shot, ctx) ?? 0
    if (!refusal || distance < refusal.distance) {
      refusal = { reason: verdict.reason, message: verdict.message, distance }
    }
  }
  return refusal ? { ok: false, reason: refusal.reason, message: refusal.message } : null
}
