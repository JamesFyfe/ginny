/**
 * Mission definitions (src/content/missions.json), their per-save state, and the
 * pure rules for availability and for judging a shot. See docs/missions.md.
 */
import missionsJson from '../content/missions.json'
import { missionTuning } from '../config/campaign.ts'
import { siteById, siteRocks, siteSize } from '../config/sites.ts'
import { dustDevilTuning } from '../config/urgent.ts'
import { terrainTuning } from '../config/tuning.ts'
import { resolveBriefing, roundLiveMetres } from './briefing.ts'
import { materialById } from './materials.ts'
import { groundInView } from './groundInView.ts'
import { craterPartAt, craterParts, type CraterPart } from './map.ts'
import { nearestOnTrack, trackForSite } from './siteGround.ts'
import { terrainHeight } from './terrain.ts'
import { parseWork, type WorkStep } from './workSteps.ts'
import { nextEarthEvening } from './earthSky.ts'
import { nextCrossing, skyHidden } from './phobosSun.ts'
import type { Vec3 } from './vec.ts'
import { zoomedOffAxis } from './zoom.ts'

/**
 * locked: not offered yet. available: on the board, no shots yet. active: some
 * shots taken. captured: every shot taken, files still sending. complete: the
 * rover has them all. expired: a fleeting event whose shots were not all in
 * before its short life ran out. Any available or active mission can take shots;
 * there is no accept step.
 */
export type MissionStatus = 'locked' | 'available' | 'active' | 'captured' | 'complete' | 'expired'

/** "rover" means Percy (Perseverance) itself, wherever it is parked. */
export const roverSite = 'rover'

/** The frame of a picture of the dust devil (src/config/urgent.ts), wherever it has drifted. */
export const dustDevilFrame = 'dust-devil'

/** The frame of a picture of a resource patch: any one of the mission's material. */
export const patchFrame = 'patch'

/** The frame of a clip of Phobos crossing the sun: the camera on the sun while it lasts. */
export const phobosFrame = 'phobos'

/** The frame of a picture of Earth in the evening sky. */
export const earthFrame = 'earth'

/**
 * Which side of Percy a picture is taken from, relative to its heading: where the
 * camera stands, not where it looks. Rescues need set views (the stuck wheel, the rear).
 */
export type RoverSide = 'front' | 'front-left' | 'left' | 'rear-left' | 'rear' | 'rear-right' | 'right' | 'front-right'

/** Bearing of each side, degrees from Percy's nose, positive to its left. */
export const roverSideBearing: Record<RoverSide, number> = {
  front: 0,
  'front-left': 45,
  left: 90,
  'rear-left': 135,
  rear: 180,
  'rear-right': -135,
  right: -90,
  'front-right': -45,
}

/**
 * Urgent missions (docs/missions.md): pinned at the top of the board with their own
 * colour. A rescue holds Percy where it is until done and pays nothing; a fleeting
 * event pays Insight and is gone after a short real timer; a lasting one pays Insight
 * and stays until it is done.
 */
export type UrgentKind = 'rescue' | 'fleeting' | 'lasting'

/** Why a mission is on the path (docs/missions.md). A mission may list more than one. */
export const missionPurposes = ['story', 'science', 'resource', 'percy', 'upgrade', 'capability'] as const
export type MissionPurpose = (typeof missionPurposes)[number]

export type ShotDef = {
  label: string
  /** A site id from src/config/sites.ts, or "rover". Absent means anywhere. */
  site?: string
  /**
   * Horizontal metres from the site Ginny must be in (landings, samples, readings,
   * photos with no subject). A picture of Percy at a site has it for where Percy must
   * be instead. Framed pictures have none: they are judged by `reach`.
   */
  radius?: number
  minAgl?: number
  maxAgl?: number
  /** Lowest height above the landing site (the pad datum), m, whatever the ground below does: high ground counts. */
  minAltitude?: number
  /** Grounded and not crashed. Otherwise the shot is taken in the air. */
  landed: boolean
  /** An air photo that also counts taken on the ground (the float rock). */
  orLanded?: boolean
  /**
   * A landed shot that also counts sitting on Percy's deck pad (Check on Percy: no flight).
   * On an arrive shot, the landing has to be on that pad (Land on Percy's pad).
   */
  fromPad?: boolean
  /**
   * What has to be in the picture: "rover" (Percy), or the site itself. Photos taken
   * in the air at a site frame the site by default; "none" turns that off (walls shot
   * at set heights). Landed photos frame nothing unless they say so.
   */
  frame?: 'rover' | 'site' | typeof dustDevilFrame | typeof patchFrame | typeof phobosFrame | typeof earthFrame
  /**
   * A part of the big crater's edge in the middle of the picture, anywhere round the
   * crater, within `reach` of the camera along its line of sight. Takes no site or frame.
   */
  part?: CraterPart
  /** With frame "rover": the side of Percy the camera must be on (roverSideBearing ± framing.sideHalfAngle). */
  side?: RoverSide
  /** The framed subject has to be seen from above, looking steeply down at it. */
  overhead?: boolean
  /**
   * Framed pictures: the farthest the camera may be from the subject, m. From the
   * subject's size (missionTuning.reachMetres) unless the content sets "maxRange".
   */
  reach?: number
  /**
   * Closest the camera may come to the site's solid rocks (the ventifact cluster), m,
   * measured to each rock's centre. Keeps Ginny clear of what she is shooting.
   */
  standOff?: number
  /**
   * The whole subject has to fit in the picture (a whole crater from above): close-ups
   * do not count. Otherwise either a close-up or the whole thing counts.
   */
  whole?: boolean
  /** Height above the ground at the site of the point to frame, m. Default missionTuning.subjectHeight. */
  subjectHeight?: number
  /** Percy has to be parked at a science stop with its arm at work. */
  roverWorking?: boolean
  /** Percy has to be driving along its route when the picture is taken. */
  roverDriving?: boolean
  /** A required driving picture can also be taken once Percy has reached this stop. */
  arrivalStop?: number
  /**
   * No picture: landing inside the site's radius completes the shot by itself,
   * and there is no file to send. Always landed.
   */
  arrive?: boolean
  /**
   * An arrive shot that first needs a climb: the flight that ends in the landing has
   * to reach this height above the ground, m. With no site, it lands anywhere.
   */
  climb?: number
  /** An arrive shot that refuses Percy's deck pad: the landing must be on the ground. */
  ground?: boolean
  /** An arrive shot done by sitting there with the rotors stopped, listening for the tone (toneTuning.listenSeconds). */
  listen?: boolean
  /**
   * A step with no picture and no landing: done the moment its condition holds.
   * `reach`: climb to `reachAgl` m above the ground. `charge`: the pack at or above
   * `chargeFraction`. `install`: the upgrade `installId` fitted. Stored as an arrive
   * shot (no file) that a landing never completes.
   */
  check?: 'reach' | 'charge' | 'install'
  reachAgl?: number
  chargeFraction?: number
  installId?: string
  /** File size of the picture. 0 for an arrive shot. */
  bytes: number
  /**
   * Inside the circle, Ginny's side arm takes a sample with this tool and she carries
   * it until the hand-over at Percy's arm: landed, or hovering low enough for the arm
   * to reach the ground: the scoop only landed, the drill from a low hover too
   * (missionTuning.sampleReachAgl). No file (bytes 0).
   * The mission's `sample` names what Percy gets.
   */
  sample?: SampleTool
  /**
   * Any deposit of this material will do (config/deposits.ts), for a sample or for a picture
   * of one. The step has no `site`: finding a patch is the player's job, with the Resource
   * scanner to help. "anyPatch" in the content.
   */
  patch?: string
  /** An instrument reading instead of a picture. Needs the instrument owned. */
  instrument?: InstrumentKind
  /** Only after sunset, before sunrise (sun below the horizon). */
  night?: boolean
  /** Only with the landing light switched on. */
  light?: boolean
  /**
   * A step worked at over time instead of a key press (workSteps.ts): dust cleared by the
   * rotor wash, a clip, a radar survey, or a winch job. P and F never count for it.
   */
  work?: WorkStep
}

/** How Ginny takes a sample: the scoop from the start, the drill with the Drill sampler. */
export type SampleTool = 'scoop' | 'drill'
/** Instruments that read instead of photograph. */
export type InstrumentKind = 'spectrometer' | 'radar'

/**
 * What Percy's lab makes of a mission's sample. The mission completes, and pays, when
 * the analysis returns; the sample adds a unit of its `material` to Percy's store, for
 * upgrades (src/content/materials.json). Samples from outside missions skip the analysis.
 */
export type SampleDef = {
  /** Sample id, unique across missions. Messages and saves name it. */
  id: string
  /** The material it adds to Percy's store (materials.json id). Defaults to the sample id. */
  material: string
  /** Field description before analysis, e.g. "Black beads". */
  name: string
  /** What Percy found in it, in the science team's voice, for the debrief. Carries the story. */
  result: string
}

export type MissionDef = {
  id: string
  title: string
  /** Directions or a field tip when the steps alone are not enough. */
  briefing?: string
  objective: string
  /** Campaign stop index where the board offers it. 0 is the pad. */
  stop: number
  /** Mission ids that must be complete. */
  requires: string[]
  /** Upgrade ids that must be owned. */
  upgrades: string[]
  /** Percy's finds (src/content/finds.json ids) that must have happened. */
  finds: string[]
  /** Why the mission is on the path. Content states at least one. */
  purpose: MissionPurpose[]
  /** Sample missions: what Percy analyses. Completion waits on the analysis. */
  sample?: SampleDef
  /** Completing it plays the ending. */
  ending?: boolean
  /** Shots must be taken in list order. */
  ordered: boolean
  shots: ShotDef[]
  insight: number
  /** Pinned at the top of the board: a rescue (holds Percy, no Insight), a fleeting event (short timer) or a lasting one (no timer). */
  urgent?: UrgentKind
  /** What an urgent mission's card says in place of "Urgent", when it is a moment to enjoy and not a call for help. */
  tag?: string
  /**
   * Fleeting events only: sols on the board before it expires unless every shot is in.
   * Counted from when the event opened it, started or not.
   */
  lifeSols?: number
  /** Optional map search radius, metres. Normally derived from each shot. */
  searchRadius?: number
  /**
   * While this chain mission is active, Percy stays near the mission area as a
   * landmark. Default true for chain missions, false for urgent ones. Set false
   * when the shot needs Percy driving away.
   */
  percyHold: boolean
}

export type MissionState = {
  id: string
  status: MissionStatus
  /** Indices into the def's shots that are stored, in the order taken. */
  taken: number[]
  /** Campaign absSeconds when it became available. Null while locked. */
  availableAt: number | null
  /** Percy's stop when it became available, for optional missions' expiry. */
  availableStop?: number
}

/** What the shutter knows about the craft at the moment P is pressed. Pictures always come from the onboard camera. */
export type ShutterContext = {
  x: number
  z: number
  yaw: number
  agl: number
  airborne: boolean
  grounded: boolean
  /** Parked on Percy's deck pad: landed, but not on the ground, so a `landed` shot does not count. */
  onPad?: boolean
  crashed: boolean
  /** `y` is the rover's middle; only shots with a frame need it. `yaw` only shots with a side (equipContext fills it in). */
  rover: { x: number; z: number; y?: number; yaw?: number }
  /** The dust devil's middle while it is active (equipContext fills it in); absent, it has broken up or never formed. */
  dustDevil?: { x: number; z: number; y: number }
  /**
   * Phobos and the sun while its crossing is on the board (equipContext fills it in): the way to
   * the sun, whether Phobos is on the disc, and whether a dust storm hides it. Absent, it is over.
   */
  phobos?: { sun: Vec3; on: boolean; dusty: boolean }
  /** The way to Earth and whether it is out, while its picture is on the board (equipContext fills it in). */
  earth?: { direction: Vec3; up: boolean }
  /** The onboard camera's position and unit view direction. Only shots with a frame need it. */
  view?: CameraView
  /** Percy is parked at a science stop, working. Only shots with roverWorking need it. */
  roverWorking?: boolean
  roverStop?: number
  /** Percy is rolling along its route. Only shots with roverDriving need it. */
  roverDriving?: boolean
  /** Sun elevation, radians. Only shots with night need it; absent counts as day. */
  sunElevation?: number
  /** The landing light is on. Only shots with light need it. */
  lightOn?: boolean
  /** Instruments owned. Only instrument shots need it. */
  instruments?: readonly InstrumentKind[]
  /** Sample tools owned (the scoop always). Only sample shots need it. */
  tools?: readonly SampleTool[]
  /** The deposit under Ginny with samples left (equipContext fills it in). Only shots with `patch` need it. */
  patch?: { material: string }
  /**
   * The patch a picture of any patch would be of: the nearest one with samples left, while a
   * mission wants such a picture (equipContext fills it in). Only shots with frame "patch" need it.
   */
  framedPatch?: { material: string; x: number; z: number; label: string }
  /** Samples Ginny can still carry. Only sample shots need it; absent counts as room. */
  freeSlots?: number
  /**
   * Multiplies the radius of photos taken in the air and the reach of framed ones: the
   * zoom (zoomReachScale; equipContext fills it in from view.zoom). Landed shots,
   * arrivals, samples and readings keep theirs. Absent is 1.
   */
  radiusScale?: number
  /** What to say when a roverWorking shot is refused: when Percy will next be at work. */
  roverWorkingHint?: string
}

export type CameraView = {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  /** The onboard camera's zoom (src/game/zoom.ts). Absent is 1×. */
  zoom?: number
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
  /** A picture from one side of Percy: the camera within this many radians of that side's bearing. */
  sideHalfAngle: (35 * Math.PI) / 180,
  /** Closer than this horizontally, m, the camera is over Percy, not to one side. */
  sideMinMetres: 1.5,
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
  | 'wrong-part'
  | 'rover-idle'
  | 'arrive'
  | 'need-night'
  | 'need-light'
  | 'need-instrument'
  | 'need-tool'
  | 'hands-full'
  | 'too-close'
  | 'hidden'
  | 'wrong-side'
  | 'gone'
  | 'wait'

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

/** A condition step: reach a height, charge the pack, or fit an upgrade. Nothing else may be set. */
function parseCheck(raw: Record<string, unknown>, label: string, checks: readonly ('reach' | 'charge' | 'install')[]): ShotDef {
  if (checks.length > 1) throw new Error(`${label}: one of "reach", "charge" or "install"`)
  const extra = Object.keys(raw).filter((key) => key !== 'label' && key !== checks[0])
  if (extra.length > 0) throw new Error(`${label}: a "${checks[0]}" step takes only a label, not ${extra.join(', ')}`)
  const shot: ShotDef = { label: requireString(raw, 'label', label), landed: false, bytes: 0, arrive: true, check: checks[0] }
  if (checks[0] === 'reach') {
    shot.reachAgl = requireNumber(raw, 'reach', label)
    if (shot.reachAgl <= 0) throw new Error(`${label}: "reach" must be positive`)
  } else if (checks[0] === 'charge') {
    shot.chargeFraction = requireNumber(raw, 'charge', label)
    if (shot.chargeFraction <= 0 || shot.chargeFraction > 1) throw new Error(`${label}: "charge" is a fraction of the pack, 0 to 1`)
  } else {
    shot.installId = requireString(raw, 'install', label)
  }
  return shot
}

/** A step done with the rotor wash or the winch: a place and maybe a height band, no picture and no file. */
function parseJob(raw: Record<string, unknown>, label: string, work: WorkStep): ShotDef {
  const allowed = ['label', 'site', 'radius', 'minAgl', 'maxAgl', 'night', 'light', work.kind]
  const extra = Object.keys(raw).filter((key) => !allowed.includes(key))
  if (extra.length > 0) throw new Error(`${label}: a "${work.kind}" step does not take ${extra.join(', ')}`)
  const site = requireString(raw, 'site', label)
  if (site !== roverSite && !siteById(site)) throw new Error(`${label}: unknown site "${site}"`)
  const radius = requireNumber(raw, 'radius', label)
  if (radius <= 0) throw new Error(`${label}: "radius" must be positive`)
  const minAgl = optionalNumber(raw, 'minAgl', label)
  const maxAgl = optionalNumber(raw, 'maxAgl', label)
  if (minAgl !== undefined && maxAgl !== undefined && minAgl >= maxAgl) throw new Error(`${label}: "minAgl" must be below "maxAgl"`)
  return {
    label: requireString(raw, 'label', label),
    site,
    radius,
    landed: false,
    bytes: 0,
    work,
    ...(minAgl !== undefined ? { minAgl } : {}),
    ...(maxAgl !== undefined ? { maxAgl } : {}),
    ...(raw.night === true ? { night: true } : {}),
    ...(raw.light === true ? { light: true } : {}),
  }
}

function parseShot(raw: unknown, label: string, material?: string): ShotDef {
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  if (raw.arrive !== undefined && typeof raw.arrive !== 'boolean') {
    throw new Error(`${label}: "arrive" must be true or false`)
  }
  const work = parseWork(raw, label)
  if (work && (work.kind === 'clear' || work.kind === 'winch')) return parseJob(raw, label, work)
  const checks = (['reach', 'charge', 'install'] as const).filter((key) => raw[key] !== undefined)
  if (checks.length > 0) return parseCheck(raw, label, checks)
  const arrive = raw.arrive === true
  // A sample shot takes no picture, so it has no file either.
  const noFile = arrive || raw.sample !== undefined
  const shot: ShotDef = {
    label: requireString(raw, 'label', label),
    landed: arrive,
    bytes: noFile ? 0 : requireNumber(raw, 'bytes', label),
  }
  if (raw.ground !== undefined) {
    if (raw.ground !== true || !arrive) throw new Error(`${label}: "ground" is true on an arrive shot`)
    if (raw.fromPad !== undefined) throw new Error(`${label}: "ground" and "fromPad" disagree`)
    shot.ground = true
  }
  if (arrive) {
    shot.arrive = true
    if (raw.site === undefined && raw.climb === undefined && raw.fromPad !== true && raw.ground !== true) {
      throw new Error(`${label}: "arrive" needs a "site", a "climb", "fromPad" or "ground"`)
    }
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
  if (raw.orLanded !== undefined) {
    if (raw.orLanded !== true) throw new Error(`${label}: "orLanded" must be true`)
    if (shot.landed || noFile || raw.instrument !== undefined) throw new Error(`${label}: "orLanded" is for air photos`)
    shot.orLanded = true
  }
  if (raw.fromPad !== undefined) {
    if (raw.fromPad !== true) throw new Error(`${label}: "fromPad" must be true`)
    if (!shot.landed || (noFile && !arrive)) throw new Error(`${label}: "fromPad" is for landed pictures or an arrive landing`)
    shot.fromPad = true
  }
  if (raw.site !== undefined) {
    const site = requireString(raw, 'site', label)
    if (site !== roverSite && !siteById(site)) {
      throw new Error(`${label}: unknown site "${site}"`)
    }
    shot.site = site
    if (raw.radius !== undefined) {
      const radius = requireNumber(raw, 'radius', label)
      if (radius <= 0) throw new Error(`${label}: "radius" must be positive`)
      shot.radius = radius
    }
  } else if (raw.radius !== undefined) {
    throw new Error(`${label}: "radius" needs a "site"`)
  }
  if (raw.listen !== undefined) {
    if (raw.listen !== true || !arrive || raw.site === undefined) throw new Error(`${label}: "listen" is true on an arrive shot with a site`)
    shot.listen = true
  }
  const climb = optionalNumber(raw, 'climb', label)
  if (climb !== undefined) {
    if (!arrive) throw new Error(`${label}: "climb" is for arrive shots`)
    if (climb <= 0) throw new Error(`${label}: "climb" must be positive`)
    shot.climb = climb
  }
  const minAgl = optionalNumber(raw, 'minAgl', label)
  const maxAgl = optionalNumber(raw, 'maxAgl', label)
  if ((minAgl !== undefined || maxAgl !== undefined) && shot.landed) {
    throw new Error(`${label}: a landed shot has no height band`)
  }
  if (minAgl !== undefined && maxAgl !== undefined && minAgl >= maxAgl) {
    throw new Error(`${label}: "minAgl" must be below "maxAgl"`)
  }
  const minAltitude = optionalNumber(raw, 'minAltitude', label)
  if (minAltitude !== undefined) {
    if (shot.landed) throw new Error(`${label}: a landed shot has no "minAltitude"`)
    if (minAltitude <= 0) throw new Error(`${label}: "minAltitude" must be positive`)
    shot.minAltitude = minAltitude
  }
  const photoInAir = !shot.landed && !arrive && raw.sample === undefined && raw.instrument === undefined
  if (raw.anyPatch !== undefined) {
    if (raw.anyPatch !== true || (raw.sample === undefined && !photoInAir)) throw new Error(`${label}: "anyPatch" is true, on a sample shot or an air photo only`)
    if (material === undefined) throw new Error(`${label}: "anyPatch" needs the mission's sample material`)
    if (raw.site !== undefined || raw.frame !== undefined) throw new Error(`${label}: "anyPatch" is any patch of the material, so no "site" or "frame"`)
    shot.patch = material
    if (raw.sample === undefined) shot.frame = patchFrame
  }
  if (raw.frame !== undefined) {
    const frame = requireString(raw, 'frame', label)
    if (frame !== roverSite && frame !== 'site' && frame !== 'none' && frame !== dustDevilFrame && frame !== phobosFrame && frame !== earthFrame) {
      throw new Error(`${label}: "frame" must be "rover", "site", "${dustDevilFrame}", "${phobosFrame}", "${earthFrame}" or "none"`)
    }
    if (frame === phobosFrame && work?.kind !== 'film') throw new Error(`${label}: Phobos crosses the sun in a "film" step only`)
    if (frame === earthFrame && (!shot.landed || shot.site !== undefined)) throw new Error(`${label}: Earth is photographed from the ground, wherever Ginny stands, so "landed" and no "site"`)
    if (frame === 'site' && shot.site === undefined) throw new Error(`${label}: "frame": "site" needs a "site"`)
    if (frame === dustDevilFrame && shot.site !== undefined) throw new Error(`${label}: the dust devil drifts, so no "site"`)
    if (frame !== 'none') shot.frame = frame
  } else if (photoInAir && shot.site !== undefined) {
    // A picture taken at a site has the site in it, or it is a picture of something else.
    shot.frame = shot.site === roverSite ? roverSite : 'site'
  }
  if (raw.overhead !== undefined) {
    if (typeof raw.overhead !== 'boolean') throw new Error(`${label}: "overhead" must be true or false`)
    if (raw.overhead && shot.frame === undefined) throw new Error(`${label}: "overhead" needs a framed subject`)
    if (raw.overhead) shot.overhead = true
  }
  if (raw.minRange !== undefined) throw new Error(`${label}: "minRange" is gone: a framed picture counts close up or whole; "whole": true for whole only`)
  if (raw.whole !== undefined) {
    if (typeof raw.whole !== 'boolean') throw new Error(`${label}: "whole" must be true or false`)
    if (raw.whole && shot.frame === undefined) throw new Error(`${label}: "whole" needs a framed subject`)
    if (raw.whole) shot.whole = true
  }
  const standOff = optionalNumber(raw, 'standOff', label)
  if (standOff !== undefined) {
    if (shot.frame === undefined || shot.site === undefined) throw new Error(`${label}: "standOff" needs a framed site`)
    if (standOff <= 0) throw new Error(`${label}: "standOff" must be positive`)
    shot.standOff = standOff
  }
  const maxRange = optionalNumber(raw, 'maxRange', label)
  if (raw.part !== undefined) {
    const part = craterParts.find((item) => item === raw.part)
    if (!part) throw new Error(`${label}: "part" must be one of ${craterParts.join(', ')}`)
    if (!photoInAir || raw.site !== undefined || raw.frame !== undefined) throw new Error(`${label}: "part" is for air photos, with no "site" or "frame"`)
    if (maxRange === undefined) throw new Error(`${label}: "part" needs a "maxRange"`)
    shot.part = part
    shot.reach = maxRange
  }
  if (maxRange !== undefined && shot.frame === undefined && !shot.part) throw new Error(`${label}: "maxRange" needs a framed subject`)
  if (maxRange !== undefined && maxRange <= 0) throw new Error(`${label}: "maxRange" must be positive`)
  // Where to stand is never set for a framed picture: only what is in it, and how far off.
  const percyAtSite = shot.frame === roverSite && shot.site !== undefined && shot.site !== roverSite
  if (shot.frame !== undefined && shot.radius !== undefined && !percyAtSite) {
    throw new Error(`${label}: a framed picture has no "radius" (it is judged by what is in it; "maxRange" sets its reach)`)
  }
  if (shot.site !== undefined && shot.radius === undefined && shot.frame === undefined) {
    throw new Error(`${label}: "site" needs a "radius"`)
  }
  const subjectHeight = optionalNumber(raw, 'subjectHeight', label)
  if (subjectHeight !== undefined) shot.subjectHeight = subjectHeight
  if (shot.frame !== undefined) shot.reach = maxRange ?? defaultReach(shot)
  if (raw.roverWorking !== undefined) {
    if (typeof raw.roverWorking !== 'boolean') throw new Error(`${label}: "roverWorking" must be true or false`)
    if (arrive) throw new Error(`${label}: an arrive shot takes no picture, so no "roverWorking"`)
    if (raw.roverWorking) shot.roverWorking = true
  }
  if (raw.roverDriving !== undefined) {
    if (raw.roverDriving !== true) throw new Error(`${label}: "roverDriving" must be true`)
    if (arrive || shot.frame !== roverSite) throw new Error(`${label}: "roverDriving" is for pictures of Percy`)
    shot.roverDriving = true
  }
  const arrivalStop = optionalNumber(raw, 'arrivalStop', label)
  if (arrivalStop !== undefined) {
    if (!shot.roverDriving || !Number.isInteger(arrivalStop) || arrivalStop < 1) {
      throw new Error(`${label}: "arrivalStop" needs a driving shot and a positive stop number`)
    }
    shot.arrivalStop = arrivalStop
  }
  if (raw.side !== undefined) {
    if (typeof raw.side !== 'string' || !(raw.side in roverSideBearing)) {
      throw new Error(`${label}: "side" must be one of ${Object.keys(roverSideBearing).join(', ')}`)
    }
    if (shot.frame !== roverSite) throw new Error(`${label}: "side" is for pictures of Percy`)
    shot.side = raw.side as RoverSide
  }
  if (minAgl !== undefined) shot.minAgl = minAgl
  if (maxAgl !== undefined) shot.maxAgl = maxAgl
  if (raw.sample !== undefined) {
    if (raw.sample !== 'scoop' && raw.sample !== 'drill') throw new Error(`${label}: "sample" must be "scoop" or "drill"`)
    if (arrive) throw new Error(`${label}: a sample shot is not an arrive shot`)
    if (shot.site === undefined && !shot.patch) throw new Error(`${label}: a sample shot needs a "site" or "anyPatch"`)
    if (raw.landed !== undefined) throw new Error(`${label}: how a sample is taken depends on its tool, so no "landed"`)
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
  if (work) {
    if (noFile) throw new Error(`${label}: a "${work.kind}" step makes a file, so it is no arrival or sample`)
    if (work.kind === 'film' && (shot.instrument || (!shot.frame && !shot.part))) throw new Error(`${label}: "film" needs a framed subject`)
    if (work.kind === 'trace' && shot.instrument !== 'radar') throw new Error(`${label}: "trace" needs "instrument": "radar"`)
    shot.work = work
  }
  return shot
}

function parseSample(raw: unknown, label: string): SampleDef {
  if (!isRecord(raw)) throw new Error(`${label}: "sample" must be an object`)
  const id = requireString(raw, 'id', label)
  return {
    id,
    // Content names it on every sample (content.test.ts); test fixtures may leave it to the id.
    material: raw.material === undefined ? id : requireString(raw, 'material', label),
    name: requireString(raw, 'name', label),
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
  if (raw.required !== undefined) throw new Error(`${where}: "required" is gone; list "purpose" instead`)
  if (raw.ending !== undefined && typeof raw.ending !== 'boolean') throw new Error(`${where}: "ending" must be true or false`)
  const urgent = parseUrgent(raw, where)
  const sample = raw.sample === undefined ? undefined : parseSample(raw.sample, where)
  const shots = raw.shots.map((shot, i) => parseShot(shot, `${where}.shots[${i}]`, sample?.material))
  if (sample && !shots.some((shot) => shot.sample)) throw new Error(`${where}: a "sample" needs a shot that takes it`)
  if (!sample && shots.some((shot) => shot.sample)) throw new Error(`${where}: a sample shot needs the mission's "sample"`)
  const purpose = parsePurpose(raw, where)
  const searchRadius = optionalNumber(raw, 'searchRadius', where)
  if (searchRadius !== undefined && searchRadius <= 0) throw new Error(`${where}: "searchRadius" must be positive`)
  if (raw.percyHold !== undefined && typeof raw.percyHold !== 'boolean') {
    throw new Error(`${where}: "percyHold" must be true or false`)
  }
  // Percy's place along the next leg while this mission is up, and how long it should take (config/holds.ts).
  const holdAt = raw.holdAt
  if (holdAt !== undefined && typeof holdAt !== 'string' && !(typeof holdAt === 'number' && holdAt >= 0 && holdAt <= 1)) {
    throw new Error(`${where}: "holdAt" must be a fraction 0–1 of the next leg, or a site id`)
  }
  const minutes = optionalNumber(raw, 'minutes', where)
  if (minutes !== undefined && !(minutes > 0)) throw new Error(`${where}: "minutes" must be positive`)
  const briefing = raw.briefing === undefined ? undefined : resolveBriefing(requireString(raw, 'briefing', where), stop, where, holdAt)
  const objective =
    raw.objective === undefined && briefing ? briefing : resolveBriefing(requireString(raw, 'objective', where), stop, where, holdAt)
  return {
    id,
    title: requireString(raw, 'title', where),
    briefing,
    objective,
    stop,
    requires: stringList(raw, 'requires', where),
    upgrades: stringList(raw, 'upgrades', where),
    finds: stringList(raw, 'finds', where),
    purpose,
    ...(sample ? { sample } : {}),
    ...(raw.ending ? { ending: true } : {}),
    ...(urgent ? { urgent } : {}),
    ...tagOf(raw, where, urgent),
    ordered: raw.ordered === undefined ? true : raw.ordered,
    shots,
    insight: requireNumber(raw, 'insight', where),
    searchRadius,
    percyHold: raw.percyHold === undefined ? urgent == null : raw.percyHold,
    ...lifeOf(raw, where, urgent),
  }
}

function parsePurpose(raw: Record<string, unknown>, where: string): MissionPurpose[] {
  const value = raw.purpose
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${where}: "purpose" must be a non-empty list`)
  }
  const purpose: MissionPurpose[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !(missionPurposes as readonly string[]).includes(item)) {
      throw new Error(`${where}: "purpose" must be one of ${missionPurposes.join(', ')}`)
    }
    if (purpose.includes(item as MissionPurpose)) throw new Error(`${where}: duplicate purpose "${item}"`)
    purpose.push(item as MissionPurpose)
  }
  return purpose
}

/**
 * Urgent missions open with a find (the event on Percy's leg). A rescue pays
 * nothing and never expires; a fleeting event has a short life; a lasting one never expires.
 */
function parseUrgent(raw: Record<string, unknown>, where: string): UrgentKind | undefined {
  if (raw.urgent === undefined) return undefined
  if (raw.urgent !== 'rescue' && raw.urgent !== 'fleeting' && raw.urgent !== 'lasting') {
    throw new Error(`${where}: "urgent" must be "rescue", "fleeting" or "lasting"`)
  }
  if (!Array.isArray(raw.finds) || raw.finds.length === 0) throw new Error(`${where}: an urgent mission opens with a find, so it needs "finds"`)
  if (raw.urgent === 'rescue') {
    if (raw.insight !== 0) throw new Error(`${where}: a rescue pays no Insight (Percy moving again is the reward)`)
    if (raw.lifeSols !== undefined || raw.lifeStops !== undefined) {
      throw new Error(`${where}: a rescue never expires, so no "lifeSols" or "lifeStops"`)
    }
  } else if (raw.urgent === 'fleeting' && typeof raw.lifeSols !== 'number') {
    throw new Error(`${where}: a fleeting event needs a short "lifeSols"`)
  }
  return raw.urgent
}

function tagOf(raw: Record<string, unknown>, where: string, urgent: UrgentKind | undefined): Pick<MissionDef, 'tag'> {
  if (raw.tag === undefined) return {}
  if (!urgent) throw new Error(`${where}: "tag" stands in for "Urgent", so only an urgent mission has one`)
  return { tag: requireString(raw, 'tag', where) }
}

function lifeOf(
  raw: Record<string, unknown>,
  where: string,
  urgent: UrgentKind | undefined,
): Pick<MissionDef, 'lifeSols'> {
  const lifeSols = optionalNumber(raw, 'lifeSols', where)
  if (raw.lifeStops !== undefined) throw new Error(`${where}: "lifeStops" is gone; only a fleeting event expires`)
  if (lifeSols !== undefined && urgent !== 'fleeting') {
    throw new Error(`${where}: only a fleeting event expires, so no "lifeSols"`)
  }
  return { ...(lifeSols !== undefined ? { lifeSols } : {}) }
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

/** A picture, clip or reading: something to send. Landings, checks, samples, clearing and winch jobs make none. */
export function makesFile(shot: Pick<ShotDef, 'bytes'>): boolean {
  return shot.bytes > 0
}

// ---------------------------------------------------------------------------
// State

export function initialMissions(defs: readonly MissionDef[]): MissionState[] {
  return defs.map((def) => ({ id: def.id, status: 'locked', taken: [], availableAt: null }))
}

const statuses: readonly MissionStatus[] = ['locked', 'available', 'active', 'captured', 'complete', 'expired']

/**
 * A pre-chain save could have several open offers, expired side jobs, and
 * partially completed surveys in areas Percy can no longer return to. Resume
 * at the last job actually started, or the first outstanding job in this area.
 * Old offers alone never count as progress. Urgent events keep their own clock.
 */
export function normalizeMissions(
  saved: readonly Partial<MissionState>[],
  defs: readonly MissionDef[],
  roverStop = 0,
): MissionState[] {
  const byId = new Map(saved.map((state) => [state?.id, state]))
  const legacy = !byId.has('land-on-pad')
  let passed = -1
  let firstSaved = true
  for (const [i, def] of defs.entries()) {
    if (def.urgent) continue
    const status = byId.get(def.id)?.status
    if (status === 'complete' || (legacy && def.stop < roverStop)) passed = i
    else if (status === 'captured' || status === 'active') passed = i - 1
    // Very old, sparse saves omitted earlier jobs entirely.
    else if (firstSaved && status === 'available') passed = i - 1
    if (status) firstSaved = false
  }

  const owed = legacy ? undefined : owedAfterReorder(byId, defs, passed)
  let current = true
  return defs.map((def, i) => {
    const found = byId.get(def.id)
    let status = statuses.find((item) => item === found?.status) ?? 'locked'
    if (!def.urgent && def.id !== owed) {
      if (i <= passed) status = 'complete'
      else if (!current || status === 'expired') status = 'locked'
      current = status === 'complete'
    }
    if (status === 'locked') return { id: def.id, status, taken: [], availableAt: null }

    const taken = new Set<number>()
    if (status !== 'available' && Array.isArray(found?.taken)) {
      for (let index of found.taken) {
        // These surveys used to require two photos before the sample.
        if (legacy && (def.id === 'rounded-pebbles' || def.id === 'ripples') && index > 0) {
          if (index === 1) continue
          index -= 1
        }
        if (Number.isInteger(index) && index >= 0 && index < def.shots.length) taken.add(index)
      }
    }
    // Every step was in when it was saved: steps the mission has gained since count as done too.
    if (status === 'captured') for (const index of def.shots.keys()) taken.add(index)
    // Cutting duplicate shots can put a partially flown survey at its end.
    // Photos still have files to send. Landing-only missions have no such step.
    if (status === 'active' && taken.size === def.shots.length) {
      status = def.shots.every((shot) => !makesFile(shot) && !shot.sample) ? 'complete' : 'captured'
    }
    const availableAt = typeof found?.availableAt === 'number' ? found.availableAt : null
    const state: MissionState = { id: def.id, status, taken: [...taken], availableAt }
    if (typeof found?.availableStop === 'number') state.availableStop = found.availableStop
    return state
  })
}

/** Scout Percy's path now comes before the bead sample; it used to come after. */
const reordered = { mission: 'route-bend', cameBefore: 'spherule-patch' } as const

/**
 * The mission a save from before the reorder still has to do, though the one after it is
 * started or done: it keeps its place instead of counting as passed.
 */
function owedAfterReorder(
  byId: ReadonlyMap<string | undefined, Partial<MissionState>>,
  defs: readonly MissionDef[],
  passed: number,
): string | undefined {
  const at = defs.findIndex((def) => def.id === reordered.mission)
  const next = defs.findIndex((def) => def.id === reordered.cameBefore)
  const saved = byId.get(reordered.mission)
  if (at < 0 || next < 0 || !saved || saved.status === 'complete') return undefined
  // `passed` is one short of a mission under way, and right on a finished one.
  const status = byId.get(reordered.cameBefore)?.status
  const begun = (status === 'complete' && passed === next) || ((status === 'active' || status === 'captured') && passed === next - 1)
  return begun ? reordered.mission : undefined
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
 * At most one non-urgent chain mission sits on the board; urgent missions may
 * open beside it. The rest wait, in def order. Returns the same array when
 * nothing changed, so it is cheap to call every tick.
 */
export function refreshAvailability(
  states: MissionState[],
  defs: readonly MissionDef[],
  roverStop: number,
  owned: readonly string[],
  now: number,
  finds: readonly string[] = [],
  maxOpen = Number.POSITIVE_INFINITY,
  landed = true,
): { states: MissionState[]; unlocked: MissionDef[] } {
  let next: MissionState[] | null = null
  const unlocked: MissionDef[] = []
  let chainOpen = states.some((state) => {
    if (!isOpen(state)) return false
    return missionById(defs, state.id)?.urgent == null
  })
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
    // A rescue or a lasting event can open during a flight. A fleeting find waits until Ginny is
    // down between jobs, including any pending file transfers and analyses. The picture of Earth
    // only waits for her to be down: it is taken from where she stands, in the middle of any job.
    const anyJob = def.shots.some((shot) => shot.frame === earthFrame)
    if (def.urgent === 'fleeting' && (!landed || !anyJob && states.some((item) =>
      (item.status === 'active' || item.status === 'captured') && !missionById(defs, item.id)?.urgent
    ))) continue
    if (open >= maxOpen) continue
    if (!def.urgent && chainOpen) continue
    open += 1
    if (!def.urgent) chainOpen = true
    next ??= copyStates(states)
    next[i] = { ...next[i], status: 'available', availableAt: now, availableStop: roverStop }
    unlocked.push(def)
  }
  return { states: next ?? states, unlocked }
}

/**
 * A fleeting event expires when its short life runs out unless every shot is in.
 * Chain missions never expire. Returns the same array when nothing changed.
 */
export function expireMissions(
  states: MissionState[],
  defs: readonly MissionDef[],
  roverStop: number,
  now: number,
  solSeconds: number,
): { states: MissionState[]; expired: MissionDef[] } {
  let next: MissionState[] | null = null
  const expired: MissionDef[] = []
  states.forEach((state, i) => {
    if (!takesShots(state)) return
    const def = missionById(defs, state.id)
    if (!def || def.urgent !== 'fleeting' || def.lifeSols == null) return
    const ends = lifeEnds(def, state, solSeconds)
    if (ends == null || now < ends) return
    next ??= copyStates(states)
    next[i] = { ...next[i], status: 'expired' }
    expired.push(def)
  })
  void roverStop
  return { states: next ?? states, expired }
}

/**
 * When a fleeting event will expire from the clock, absSeconds, or null.
 * A fleeting event keeps its clock once started.
 */
export function expiresAt(def: MissionDef, state: MissionState, solSeconds: number): number | null {
  if (def.urgent !== 'fleeting' || def.lifeSols == null || state.availableAt == null) return null
  if (state.status !== 'available' && state.status !== 'active') return null
  return lifeEnds(def, state, solSeconds)
}

/**
 * Whether anyone could know when a fleeting event will end, so the card may say. The sky keeps
 * to a timetable; a dust devil does not.
 */
export function endIsForeseen(def: MissionDef): boolean {
  return def.shots.some((shot) => shot.frame === earthFrame || shot.frame === phobosFrame)
}

/** The end of its short life, or of the crossing or the evening it waits for, whichever is first. */
function lifeEnds(def: MissionDef, state: MissionState, solSeconds: number): number | null {
  if (def.lifeSols == null || state.availableAt == null) return null
  const life = state.availableAt + def.lifeSols * solSeconds
  if (def.shots.some((shot) => shot.frame === earthFrame)) return Math.min(life, nextEarthEvening(state.availableAt)?.end ?? life)
  if (!def.shots.some((shot) => shot.frame === phobosFrame)) return life
  return Math.min(life, nextCrossing(state.availableAt)?.end ?? life)
}

/**
 * The non-urgent mission currently on the board, if any. Urgent events sit beside it.
 */
export function activeChainMission(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
): { state: MissionState; def: MissionDef } | undefined {
  return openMissions(states, defs).find((item) => item.def.urgent == null)
}

/**
 * Hook for Percy's pace: while a chain mission with `percyHold` is active, Percy
 * should not leave the mission area. Urgent events do not use this hold.
 */
export function percyHeldByChain(states: readonly MissionState[], defs: readonly MissionDef[]): boolean {
  const current = activeChainMission(states, defs)
  return current != null && current.def.percyHold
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

/** Metres across of what a framed shot has to have in the picture. */
export function subjectSize(shot: ShotDef): number {
  if (shot.frame === roverSite) return missionTuning.roverSize
  if (shot.frame === dustDevilFrame) return dustDevilTuning.size
  if (shot.frame === patchFrame) return missionTuning.patchSize
  const site = shot.site ? siteById(shot.site) : undefined
  return site ? siteSize(site) : missionTuning.roverSize
}

/** How far off a framed picture still counts, from its subject's size. */
function defaultReach(shot: ShotDef): number {
  const { base, perSize } = missionTuning.reachMetres
  return base + perSize * subjectSize(shot)
}

/** The patch a picture of any patch is judged by, or undefined when none of the material is near. */
function patchInFrame(shot: ShotDef, ctx: Pick<ShutterContext, 'framedPatch'>): ShutterContext['framedPatch'] {
  return shot.frame === patchFrame && ctx.framedPatch?.material === shot.patch ? ctx.framedPatch : undefined
}

/**
 * Where a shot has to be taken from or of, or null for anywhere. A shot of any patch of a
 * material has no target here, so the compass and map never give one away. A framed picture's
 * target is its subject. For long tracks, pass the observer's position to get
 * the closest point along the line instead of the map anchor.
 */
export function shotTarget(
  shot: ShotDef,
  rover: { x: number; z: number },
  dustDevil?: { x: number; z: number },
  from?: { x: number; z: number },
): ShotTarget | null {
  if (shot.frame === roverSite) return { x: rover.x, z: rover.z, label: 'The rover' }
  if (shot.frame === dustDevilFrame) return dustDevil ? { x: dustDevil.x, z: dustDevil.z, label: 'The dust devil' } : null
  if (!shot.site) return null
  if (shot.site === roverSite) return { x: rover.x, z: rover.z, label: 'The rover' }
  const site = siteById(shot.site)
  if (!site) return null
  const track = site.kind === 'tracks' && trackForSite(site.id)
  const point = track && from ? nearestOnTrack(from, track) : site
  return { x: point.x, z: point.z, label: site.label }
}

export function shotDistance(shot: ShotDef, ctx: Pick<ShutterContext, 'x' | 'z' | 'rover' | 'dustDevil' | 'framedPatch'>): number | null {
  const target = patchInFrame(shot, ctx) ?? shotTarget(shot, ctx.rover, ctx.dustDevil, ctx)
  return target ? Math.hypot(ctx.x - target.x, ctx.z - target.z) : null
}

// A shutter miss should not reveal the centre of the search to the metre.
function missionDistance(distance: number): string {
  return `${roundLiveMetres(distance) ?? '<25'} m`
}

function metres(value: number): string {
  return value < 10 ? value.toFixed(1) : String(Math.round(value))
}

/** Metres above the landing site: the onboard camera's height, or with no view the height above the ground. */
export function shutterAltitude(ctx: Pick<ShutterContext, 'agl' | 'view'>): number {
  return ctx.view?.y ?? ctx.agl
}

/**
 * Whether the craft, right now, satisfies one shot. Checks run in the order the
 * player can fix them: air or ground, range, height, then what is in the picture.
 */
export function judgeShot(shot: ShotDef, ctx: ShutterContext): ShotVerdict {
  if (ctx.crashed) return { ok: false, reason: 'crashed', message: 'The helicopter is down.' }
  // A clip is judged like the picture it is, all the while the camera runs; a survey and the other jobs are not.
  if (shot.check || (shot.work && shot.work.kind !== 'film')) return { ok: false, reason: 'arrive', message: `No picture needed. ${shot.label}.` }
  if (shot.arrive) {
    const target = shotTarget(shot, ctx.rover, ctx.dustDevil)
    const where = target ? ` within ${shot.radius} m of ${target.label === 'The rover' ? 'the rover' : target.label}` : ''
    const climb = shot.climb !== undefined ? `Climb to ${shot.climb} m, then land` : 'Land'
    return { ok: false, reason: 'arrive', message: `No picture needed. ${climb}${where}.` }
  }
  // What Ginny carries cannot be fixed out in the field, so say it first.
  if (shot.instrument && !(ctx.instruments ?? []).includes(shot.instrument)) {
    return { ok: false, reason: 'need-instrument', message: `Fit the ${instrumentName(shot.instrument)} in the workshop.` }
  }
  if (shot.sample) {
    if (!(ctx.tools ?? ['scoop']).includes(shot.sample)) {
      return shot.sample === 'drill'
        ? { ok: false, reason: 'need-tool', message: 'Needs the drill. Fit the Drill sampler in the workshop.' }
        : { ok: false, reason: 'need-tool', message: 'Needs the Sample scoop. Fit it in the workshop.' }
    }
    if ((ctx.freeSlots ?? 1) <= 0) {
      return { ok: false, reason: 'hands-full', message: 'Hands full: land on Percy\'s pad and stop the rotors.' }
    }
  }
  const what = shotNoun(shot)
  // The scoop needs her weight on the ground. The drill reaches it from a low hover too.
  if (shot.sample === 'scoop' && !ctx.grounded) return { ok: false, reason: 'land', message: 'Land to use the scoop.' }
  if (shot.sample && !ctx.grounded) {
    if (!ctx.airborne) return { ok: false, reason: 'land', message: `Land or hover low. ${what} is taken with the side arm.` }
    if (ctx.agl > missionTuning.sampleReachAgl) {
      return {
        ok: false,
        reason: 'too-high',
        message: `Too high for the arm: ${metres(ctx.agl)} m. Land, or hover under ${missionTuning.sampleReachAgl} m.`,
      }
    }
  }
  if (shot.landed && !ctx.grounded) {
    return { ok: false, reason: 'land', message: `Land first. ${what} is taken on the ground.` }
  }
  if (shot.landed && ctx.onPad && !shot.fromPad) {
    return { ok: false, reason: 'land', message: `Hop down off Percy's pad. ${what} is taken on the ground.` }
  }
  if (!shot.landed && !shot.orLanded && !shot.sample && !ctx.airborne) {
    return { ok: false, reason: 'lift-off', message: `Lift off first. ${what} is taken in the air.` }
  }
  const framed = patchInFrame(shot, ctx)
  // Any deposit of the mission's material will do, wherever it is, but it has to be one.
  if (shot.patch !== undefined && !framed && (shot.frame === patchFrame || ctx.patch?.material !== shot.patch)) {
    return { ok: false, reason: 'too-far', message: noPatchMessage(shot.patch) }
  }
  const target = framed ?? shotTarget(shot, ctx.rover, ctx.dustDevil, ctx)
  const radius = shotRadius(shot, ctx.radiusScale)
  if (target && radius !== undefined) {
    const distance = Math.hypot(ctx.x - target.x, ctx.z - target.z)
    if (distance > radius) {
      return {
        ok: false,
        reason: 'too-far',
        message: `${target.label} is ${missionDistance(distance)} away, get within ${metres(radius)} m.`,
      }
    }
    // Past the circle only the lens reaches it, so it has to be what the lens is on.
    if (!shot.frame && shot.radius !== undefined && distance > shot.radius) {
      if (!aimedAt(shot, ctx)) {
        return { ok: false, reason: 'not-in-frame', message: `${target.label} is not in the picture. Adjust the camera angle.` }
      }
      const y = terrainHeight(target.x, target.z, terrainTuning) + (shot.minAgl ?? missionTuning.subjectHeight)
      if (ctx.view && hiddenByGround(ctx.view, { ...target, y }, shot.radius * 2)) {
        return { ok: false, reason: 'hidden', message: `${target.label} is hidden by terrain. Climb for a clear view.` }
      }
    }
  }
  // Percy on the ramp: the picture is of Percy, and Percy has to be there.
  const place = shot.frame === roverSite && shot.site && shot.site !== roverSite ? siteById(shot.site) : undefined
  if (place && shot.radius !== undefined) {
    if (shot.landed && Math.hypot(ctx.x - place.x, ctx.z - place.z) > shot.radius) {
      return { ok: false, reason: 'too-far', message: `Land at ${place.label} to photograph Percy.` }
    }
    const away = Math.hypot(ctx.rover.x - place.x, ctx.rover.z - place.z)
    if (away > shot.radius) {
      return { ok: false, reason: 'rover-idle', message: `Wait for Percy at ${place.label}.` }
    }
  }
  if (!shot.landed) {
    if (shot.minAgl !== undefined && ctx.agl < shot.minAgl) {
      return { ok: false, reason: 'too-low', message: `At ${metres(ctx.agl)} m. Climb to at least ${shot.minAgl} m.` }
    }
    if (shot.maxAgl !== undefined && ctx.agl > shot.maxAgl) {
      return { ok: false, reason: 'too-high', message: `At ${metres(ctx.agl)} m. Descend to ${shot.maxAgl} m or lower.` }
    }
    const altitude = shutterAltitude(ctx)
    if (shot.minAltitude !== undefined && altitude < shot.minAltitude) {
      return { ok: false, reason: 'too-low', message: `Altitude ${metres(altitude)} m. Climb to an altitude of at least ${shot.minAltitude} m.` }
    }
  }
  if (shot.night && !isNight(ctx.sunElevation)) {
    return { ok: false, reason: 'need-night', message: 'Wait until dark.' }
  }
  if (shot.light && !ctx.lightOn) {
    return { ok: false, reason: 'need-light', message: 'Press L to turn on the landing light.' }
  }
  if (shot.roverDriving && !ctx.roverDriving && (shot.arrivalStop == null || ctx.roverStop !== shot.arrivalStop)) {
    return { ok: false, reason: 'rover-idle', message: 'Wait for Percy to start driving.' }
  }
  if (shot.roverWorking && !ctx.roverWorking) {
    return {
      ok: false,
      reason: 'rover-idle',
      message: ctx.roverWorkingHint ?? 'Wait for Percy to stop at a rock.',
    }
  }
  if (shot.frame === dustDevilFrame && !ctx.dustDevil) {
    return { ok: false, reason: 'gone', message: 'The dust devil has broken up.' }
  }
  if (shot.side) {
    const side = judgeSide(shot.side, ctx)
    if (!side.ok) return side
  }
  if (shot.part) return judgePart(shot, shot.part, ctx)
  if (shot.frame === phobosFrame) return judgePhobos(ctx)
  if (shot.frame === earthFrame) return judgeEarth(ctx)
  if (shot.frame) return judgeFrame(shot, ctx)
  return { ok: true }
}

/** "No basalt sand here. Look for dark drifts." */
export function noPatchMessage(material: string): string {
  return `No matching patch here. ${materialById(material)?.hint ?? ''}`.trim()
}

/** Phobos crossing the sun: the camera on the sun, nothing in the way, and Phobos on the disc. */
function judgePhobos(ctx: ShutterContext): ShotVerdict {
  const { phobos, view } = ctx
  if (!phobos) return { ok: false, reason: 'gone', message: 'Phobos has crossed the sun.' }
  if (phobos.dusty) return { ok: false, reason: 'hidden', message: 'The dust hides the sun.' }
  const { sun } = phobos
  if (!lookingAt(view, sun)) {
    return { ok: false, reason: 'not-in-frame', message: 'Point the camera at the sun.' }
  }
  if (skyHidden(view, sun)) return { ok: false, reason: 'hidden', message: 'Hidden by terrain. Land in the sunlight.' }
  if (!phobos.on) return { ok: false, reason: 'wait', message: 'Wait for Phobos.' }
  return { ok: true }
}

/** Earth in the evening sky: out, in the picture, and nothing in the way. */
function judgeEarth(ctx: ShutterContext): ShotVerdict {
  const { earth, view } = ctx
  if (!earth) return { ok: false, reason: 'gone', message: 'Earth has set.' }
  if (!earth.up) return { ok: false, reason: 'wait', message: 'Earth is not up yet.' }
  if (!lookingAt(view, earth.direction)) return { ok: false, reason: 'not-in-frame', message: 'Point the camera at Earth, in the west.' }
  if (skyHidden(view, earth.direction)) return { ok: false, reason: 'hidden', message: 'Earth is behind a hill. Move to higher ground.' }
  return { ok: true }
}

/** The camera has something in the sky properly in the picture. `direction` is a unit vector. */
function lookingAt(view: CameraView | undefined, direction: Vec3): view is CameraView {
  if (!view) return false
  const cos = view.dx * direction.x + view.dy * direction.y + view.dz * direction.z
  return zoomedOffAxis(Math.acos(Math.min(1, Math.max(-1, cos))), Math.max(1, view.zoom ?? 1)) <= framing.halfAngle
}

/** What to call each part of the crater's edge. */
export const craterPartName: Record<CraterPart, string> = { cliff: 'cliff', talus: 'talus slope', slope: 'lower slope' }

/** Farther than this the middle of the picture is not on any part of the crater's edge worth naming, m. */
const partSightMetres = 200

let lastPart: { view: CameraView; found: { part: CraterPart; metres: number } | null } | undefined

/** The part of the crater's edge in the middle of the picture, and how far off it is, or null. */
export function craterPartInView(view: CameraView | undefined): { part: CraterPart; metres: number } | null {
  if (!view) return null
  // The board and the viewfinder ask several times for the same picture.
  const same = lastPart && (['x', 'y', 'z', 'dx', 'dy', 'dz'] as const).every((key) => lastPart!.view[key] === view[key])
  if (lastPart && same) return lastPart.found
  // Nothing to trace unless she is in or near the crater.
  const { at, radius } = terrainTuning.map.quarry
  const near = Math.hypot(view.x - at[0], view.z + at[1]) < radius * 1.5 + partSightMetres
  const ground = near ? groundInView(view, partSightMetres) : null
  const part = ground ? craterPartAt(ground.x, ground.z, terrainTuning.map) : null
  const found = ground && part ? { part, metres: ground.metres } : null
  lastPart = { view: { ...view }, found }
  return found
}

/** The top, middle and foot of each part of the crater's edge, every few metres round it. */
let partPoints: Record<CraterPart, { x: number; z: number }[]> | undefined

function craterPartPoints(part: CraterPart): readonly { x: number; z: number }[] {
  if (partPoints) return partPoints[part]
  partPoints = { cliff: [], talus: [], slope: [] }
  const { at, radius } = terrainTuning.map.quarry
  const spokes = 180
  for (let i = 0; i < spokes; i += 1) {
    const angle = (i / spokes) * Math.PI * 2
    const bands: Record<CraterPart, { x: number; z: number }[]> = { cliff: [], talus: [], slope: [] }
    for (let r = radius * 1.5; r > 1; r -= 1) {
      const point = { x: at[0] + Math.cos(angle) * r, z: -at[1] + Math.sin(angle) * r }
      const on = craterPartAt(point.x, point.z, terrainTuning.map)
      if (on) bands[on].push(point)
    }
    for (const name of craterParts) {
      const band = bands[name]
      if (band.length > 0) partPoints[name].push(band[0], band[band.length >> 1], band[band.length - 1])
    }
  }
  return partPoints[part]
}

/** The nearest stretch of a part of the crater's edge to (x, z): any of it will do. */
export function nearestCraterPart(part: CraterPart, x: number, z: number): { x: number; z: number; metres: number } | null {
  let best: { x: number; z: number; metres: number } | null = null
  for (const point of craterPartPoints(part)) {
    const metres = Math.hypot(point.x - x, point.z - z)
    if (!best || metres < best.metres) best = { ...point, metres }
  }
  return best
}

/** The middle of the picture is on the wanted part of the crater's edge, within reach. */
function judgePart(shot: ShotDef, part: CraterPart, ctx: ShutterContext): ShotVerdict {
  const seen = craterPartInView(ctx.view)
  const name = craterPartName[part]
  if (!seen) return { ok: false, reason: 'not-in-frame', message: `Point the camera at the crater's ${name}.` }
  if (seen.part !== part) {
    return { ok: false, reason: 'wrong-part', message: `That is the ${craterPartName[seen.part]}. Point the camera at the ${name}.` }
  }
  const reach = shotRadius(shot, ctx.radiusScale) ?? Infinity
  if (seen.metres > reach) {
    return { ok: false, reason: 'too-far', message: `The ${name} is ${Math.ceil(seen.metres)} m away, get within ${metres(reach)} m.` }
  }
  return { ok: true }
}

/** Whether the camera points at a shot's place: its bearing within the frame, as it looks on screen. */
export function aimedAt(shot: ShotDef, ctx: ShutterContext): boolean {
  const target = patchInFrame(shot, ctx) ?? shotTarget(shot, ctx.rover, ctx.dustDevil, ctx)
  const view = ctx.view
  if (!target || !view) return false
  const x = target.x - view.x
  const z = target.z - view.z
  const distance = Math.hypot(x, z)
  const level = Math.hypot(view.dx, view.dz)
  if (distance < 1e-6 || level < 1e-6) return false
  const cos = (x * view.dx + z * view.dz) / (distance * level)
  const zoom = Math.max(1, view.zoom ?? 1)
  const size = shot.radius !== undefined ? shot.radius * 2 : subjectSize(shot)
  const wide = zoomedOffAxis(Math.atan(size / 2 / distance), zoom)
  const allowed = framing.halfAngle + Math.min(wide * missionTuning.edgeShare, framing.halfAngle)
  return zoomedOffAxis(Math.acos(Math.min(1, Math.max(-1, cos))), zoom) <= allowed
}

/** "front left", for messages. */
export function sideName(side: RoverSide): string {
  return side.replace('-', ' ')
}

/** Unit vector (x east, z south) from Percy toward `side`, for a heading `yaw` (roverPose). */
export function sideDirection(yaw: number, side: RoverSide): { x: number; z: number } {
  const bearing = (roverSideBearing[side] * Math.PI) / 180
  // The nose is -z at yaw 0 (rover.ts headingYaw); left is -x.
  const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) }
  const left = { x: -Math.cos(yaw), z: Math.sin(yaw) }
  return {
    x: forward.x * Math.cos(bearing) + left.x * Math.sin(bearing),
    z: forward.z * Math.cos(bearing) + left.z * Math.sin(bearing),
  }
}

/**
 * The camera stands on `side` of Percy, relative to its heading. Without Percy's yaw
 * in the context there is nothing to judge by, so it passes (equipContext fills it in).
 */
export function judgeSide(side: RoverSide, ctx: Pick<ShutterContext, 'x' | 'z' | 'rover' | 'view'>): ShotVerdict {
  const yaw = ctx.rover.yaw
  if (yaw === undefined) return { ok: true }
  const cx = ctx.view?.x ?? ctx.x
  const cz = ctx.view?.z ?? ctx.z
  const ox = cx - ctx.rover.x
  const oz = cz - ctx.rover.z
  const where = `Move round to Percy's ${sideName(side)}.`
  if (Math.hypot(ox, oz) < framing.sideMinMetres) {
    return { ok: false, reason: 'wrong-side', message: `Ginny is over Percy. ${where}` }
  }
  const ahead = sideDirection(yaw, 'front')
  const left = sideDirection(yaw, 'left')
  const bearing = Math.atan2(ox * left.x + oz * left.z, ox * ahead.x + oz * ahead.z)
  const wanted = (roverSideBearing[side] * Math.PI) / 180
  const off = Math.abs(Math.atan2(Math.sin(bearing - wanted), Math.cos(bearing - wanted)))
  if (off > framing.sideHalfAngle) return { ok: false, reason: 'wrong-side', message: `Wrong side of Percy. ${where}` }
  return { ok: true }
}

/** The thing a framed shot must have in the picture, in world metres, or null when it frames nothing. */
export function shotSubject(
  shot: ShotDef,
  ctx: Pick<ShutterContext, 'rover' | 'dustDevil' | 'framedPatch'>,
): { x: number; y: number; z: number; label: string; isRover: boolean } | null {
  if (!shot.frame) return null
  if (shot.frame === roverSite) {
    return { x: ctx.rover.x, y: ctx.rover.y ?? 0, z: ctx.rover.z, label: 'the rover', isRover: true }
  }
  if (shot.frame === dustDevilFrame) {
    return ctx.dustDevil ? { ...ctx.dustDevil, label: 'the dust devil', isRover: false } : null
  }
  const site = patchInFrame(shot, ctx) ?? (shot.site ? siteById(shot.site) : undefined)
  if (!site) return null
  const height = shot.subjectHeight ?? missionTuning.subjectHeight
  return { x: site.x, y: terrainHeight(site.x, site.z, terrainTuning) + height, z: site.z, label: site.label, isRover: false }
}

/** The sun is below the horizon. Absent counts as day. */
export function isNight(sunElevation: number | undefined): boolean {
  return (sunElevation ?? 1) <= 0
}

/**
 * The radius a shot is judged by: photos taken in the air scale with the camera's
 * zoom (zoomReachScale); landed shots, arrivals, samples and instrument readings do not.
 */
export function shotRadius(shot: ShotDef, scale = 1): number | undefined {
  if (shot.reach !== undefined) return scale > 0 ? shot.reach * scale : shot.reach
  if (shot.radius === undefined) return undefined
  const photoInAir = !shot.landed && !shot.arrive && !shot.sample && !shot.instrument && !shot.work
  return photoInAir && scale > 0 ? shot.radius * scale : shot.radius
}

export function instrumentName(kind: InstrumentKind): string {
  return kind === 'radar' ? 'ground radar' : 'spectrometer'
}

/** "This picture", "This sample", "This reading", "This radar pass": for refusal lines. */
function shotNoun(shot: ShotDef): string {
  if (shot.work?.kind === 'film') return 'This clip'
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

/** Distance from the camera to the centre of the nearest solid rock at a site, m. Infinity if it has none. */
function nearestSiteRock(siteId: string, view: { x: number; y: number; z: number }): number {
  const site = siteById(siteId)
  if (!site) return Infinity
  const reach = siteSize(site)
  let nearest = Infinity
  for (const rock of siteRocks) {
    if (Math.hypot(rock.x - site.x, rock.z - site.z) > reach) continue
    const y = terrainHeight(rock.x, rock.z, terrainTuning)
    nearest = Math.min(nearest, Math.hypot(rock.x - view.x, y - view.y, rock.z - view.z))
  }
  return nearest
}

/**
 * Whether the onboard camera has the subject in the picture: in the frame, not
 * hidden behind the ground, within reach, and either close up or far enough back
 * to fit all of it in (only the latter when the shot asks for the whole thing).
 * Looking down on it when asked.
 */
export function judgeFrame(shot: ShotDef, ctx: ShutterContext): ShotVerdict {
  const view = ctx.view
  const subject = shotSubject(shot, ctx)
  if (!subject) return { ok: true }
  if (!view) return { ok: false, reason: 'not-in-frame', message: `Put ${subject.label} in the picture.` }
  const track = shot.site && siteById(shot.site)?.kind === 'tracks' && trackForSite(shot.site)
  if (!track) return judgePoint(shot, ctx, view, subject)

  // The nearest stretch can lie between samples or outside a tilted camera's view.
  const height = shot.subjectHeight ?? missionTuning.subjectHeight
  const nearestPoint = nearestOnTrack(view, track)
  const nearest = judgePoint(shot, ctx, view, {
    ...nearestPoint, y: terrainHeight(nearestPoint.x, nearestPoint.z, terrainTuning) + height, label: subject.label,
  })
  if (nearest.ok) return nearest
  const reach = shotRadius(shot, ctx.radiusScale) ?? Infinity
  for (const point of track) {
    if (Math.hypot(point.x - view.x, point.z - view.z) > reach) continue
    const y = trackGround(point) + height
    if (judgePoint(shot, ctx, view, { ...point, y, label: subject.label }).ok) return { ok: true }
  }
  return nearest
}

// The HUD and saved-photo checks repeatedly scan the same terrain samples.
const trackHeights = new WeakMap<{ x: number; z: number }, number>()
function trackGround(point: { x: number; z: number }): number {
  const cached = trackHeights.get(point)
  if (cached !== undefined) return cached
  const y = terrainHeight(point.x, point.z, terrainTuning)
  trackHeights.set(point, y)
  return y
}

function judgePoint(shot: ShotDef, ctx: ShutterContext, view: CameraView, subject: ShotTarget & { y: number }): ShotVerdict {
  const name = subject.label
  const tx = subject.x - view.x
  const ty = subject.y - view.y
  const tz = subject.z - view.z
  const length = Math.hypot(tx, ty, tz)
  const size = subjectSize(shot)
  const reach = shotRadius(shot, ctx.radiusScale) ?? Infinity
  if (length > reach) {
    return { ok: false, reason: 'too-far', message: `${capital(name)} is ${missionDistance(length)} away, get within ${metres(reach)} m.` }
  }
  if (shot.standOff !== undefined && shot.site !== undefined) {
    const nearest = nearestSiteRock(shot.site, view)
    if (nearest < shot.standOff) {
      return {
        ok: false,
        reason: 'too-close',
        message: `Too close to the rocks: ${metres(nearest)} m. Back off to ${metres(shot.standOff)} m.`,
      }
    }
  }
  const zoom = Math.max(1, view.zoom ?? 1)
  // A longer lens takes the same close-up from proportionally farther off.
  const closeUp = (missionTuning.closeUpMetres.base + missionTuning.closeUpMetres.perSize * size) * zoom
  // Zoomed in, the whole subject only fits from proportionally farther back.
  const whole = missionTuning.wholePerSize * size * zoom
  if (length < whole && (shot.whole || length > closeUp)) {
    return {
      ok: false,
      reason: 'too-close',
      message: shot.whole
        ? `Too close to get all of ${name} in: ${metres(length)} m, back off to ${metres(whole)} m${zoom > 1.05 ? ' or zoom out' : ''}.`
        : `Back off to ${metres(whole)} m to fit all of ${name} in${zoom > 1.05 ? ' (or zoom out)' : ''}, or come within ${metres(closeUp)} m for a close-up.`,
    }
  }
  if (shot.overhead && length > 1e-6) {
    const down = Math.asin(Math.min(1, -ty / length))
    if (down < framing.minDownAngle) {
      return {
        ok: false,
        reason: 'not-overhead',
        message: `Fly directly above ${name} and aim down.`,
      }
    }
  }
  // A big subject close up need not be centred: its middle may sit a little outside the cone.
  // Angles are judged as they look on screen, so zooming in narrows the cone.
  const angularRadius = zoomedOffAxis(length > 1e-6 ? Math.atan(size / 2 / length) : Math.PI / 2, zoom)
  const allowed = framing.halfAngle + Math.min(angularRadius * missionTuning.edgeShare, framing.halfAngle)
  const cos = length > 1e-6 ? (tx * view.dx + ty * view.dy + tz * view.dz) / length : 1
  const offAxis = zoomedOffAxis(Math.acos(Math.min(1, Math.max(-1, cos))), zoom)
  if (offAxis > allowed) {
    return {
      ok: false,
      reason: 'not-in-frame',
      message: shot.overhead
        ? `${capital(name)} is not in the picture. Use the mouse to aim down.`
        : `${capital(name)} is not in the picture. Use the mouse to aim.`,
    }
  }
  if (hiddenByGround(view, subject, size)) {
    return { ok: false, reason: 'hidden', message: `${capital(name)} is hidden by terrain. Climb for a clear view.` }
  }
  return { ok: true }
}

/**
 * The ground rises above the line from the camera to the subject somewhere short
 * of the subject itself (the last half of its size is the subject, not in the way).
 */
export function hiddenByGround(
  view: Pick<CameraView, 'x' | 'y' | 'z'>,
  subject: { x: number; y: number; z: number },
  size: number,
): boolean {
  const dx = subject.x - view.x
  const dy = subject.y - view.y
  const dz = subject.z - view.z
  const flat = Math.hypot(dx, dz)
  const clear = flat - size / 2 - 1
  if (clear <= 0) return false
  const step = missionTuning.sightStepMetres
  for (let along = step; along < clear; along += step) {
    const t = along / flat
    const ground = terrainHeight(view.x + dx * t, view.z + dz * t, terrainTuning)
    if (ground > view.y + dy * t + missionTuning.sightSlackMetres) return true
  }
  return false
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * Arrive shots on the board that a landing at (x, z) completes, by mission. `peakAgl`
 * is the highest the flight that ended here climbed, for shots with a climb.
 * `onPad`: landed on Percy's deck pad. Arrive shots with `fromPad`, or whose site is
 * the rover, count only then: a landing on the ground beside Percy is not the pad.
 */
export function arrivalsAt(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
  x: number,
  z: number,
  rover: { x: number; z: number },
  peakAgl = 0,
  onPad = false,
  /** Only the shots done by listening there, which a landing alone does not complete. */
  listening = false,
): { def: MissionDef; index: number }[] {
  const found: { def: MissionDef; index: number }[] = []
  for (const { def, state } of openMissions(states, defs)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      if (!shot.arrive || shot.check || (shot.listen === true) !== listening) continue
      if (shot.climb !== undefined && peakAgl < shot.climb) continue
      if (shot.ground && onPad) continue
      const padLanding = shot.fromPad === true || shot.site === roverSite
      if (padLanding) {
        if (onPad) found.push({ def, index })
        continue
      }
      const distance = shotDistance(shot, { x, z, rover })
      const inside = shot.site === undefined || (distance != null && shot.radius !== undefined && distance <= shot.radius)
      if (inside) found.push({ def, index })
    }
  }
  return found
}

/** What the condition steps look at, each tick. */
export type CheckContext = { airborne: boolean; agl: number; batteryFraction: number; owned: readonly string[] }

/** Condition steps (`check`) on the board that hold right now, by mission. */
export function checksMet(
  states: readonly MissionState[],
  defs: readonly MissionDef[],
  ctx: CheckContext,
): { def: MissionDef; index: number }[] {
  const found: { def: MissionDef; index: number }[] = []
  for (const { def, state } of openMissions(states, defs)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      if (!shot.check) continue
      const met =
        shot.check === 'reach' ? ctx.airborne && ctx.agl >= (shot.reachAgl ?? Infinity)
          : shot.check === 'charge' ? ctx.batteryFraction >= (shot.chargeFraction ?? Infinity) - 1e-6
            : ctx.owned.includes(shot.installId ?? '')
      if (met) found.push({ def, index })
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
  only?: (shot: ShotDef) => boolean,
): { ok: true; index: number } | { ok: false; reason: ShotRefusal; message: string } | null {
  const open = openShots(def, state).filter((index) => !only || only(def.shots[index]))
  if (open.length === 0) return null
  let refusal: { reason: ShotRefusal; message: string; distance: number } | null = null
  for (const index of open) {
    const shot = def.shots[index]
    const verdict = judgeShot(shot, ctx)
    if (verdict.ok) return { ok: true, index }
    // The part of the crater she is looking at explains itself before the others.
    const distance = shot.part ? (verdict.reason === 'too-far' ? 0 : 1) : (shotDistance(shot, ctx) ?? 0)
    if (!refusal || distance < refusal.distance) {
      refusal = { reason: verdict.reason, message: verdict.message, distance }
    }
  }
  return refusal ? { ok: false, reason: refusal.reason, message: refusal.message } : null
}
