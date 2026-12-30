/**
 * The sol, the battery, the link, and the test flight, as one plain state.
 * The scene ticks it; visiting the rover is what copies it into the save.
 */

import { emptyRecord, soundRecord, stepRecord, type FlightRecord } from './flightRecord.ts'
import { campaignTuning, dustTuning } from '../config/campaign.ts'
import { radioTuning, type RadioConfig } from '../config/radio.ts'
import { roverPaceTuning, roverTuning } from '../config/rover.ts'
import { toneTuning } from '../config/tone.ts'
import { timeTuning } from '../config/time.ts'
import { gustTuning } from '../config/wind.ts'
import { rotorsTurning } from './flight.ts'
import { panelFactor, stepDust } from './dust.ts'
import { heatingWatts } from './cold.ts'
import { compassPoint } from './compass.ts'
import { dustDevilAt, dustDevilSubject } from './dustDevil.ts'
import { findById } from './finds.ts'
import { gustySpell } from './gusts.ts'
import { beginStorm, pressing, stepStorms, stormAt, stormDust, stormSunlight, type Storm, type StormState } from './storm.ts'
import { completionText } from './insight.ts'
import { depositInView, depositUnder, framedPatch, judgeDeposit, takeDepositSample, spendDeposit } from './deposits.ts'
import { exploreTuning } from '../config/exploration.ts'
import { decodeMask, revealAround, revealCircle, startMask } from './explored.ts'
import { liveWaypoints, validWaypoint, type Waypoint } from './waypoints.ts'
import { clampZoom, zoomReachScale } from './zoom.ts'
import { keepPhoto, markPhotoCredited, markPhotoUsed, photoRecord, savedPhotoFor, type PhotoRecord } from './savedPhoto.ts'
import {
  addUnits,
  analysisBack,
  analysisEtaSeconds,
  canCollect,
  freeSlots,
  handOver,
  materialFound,
  stepLab,
  unknownDeposit,
  storeRoom,
  takeSample,
  type Analysis,
  type CarriedSample,
} from './lab.ts'
import { materialName, scienceOnly, workshopCounts, type MaterialCounts } from './materials.ts'
import { messagesFor, type StoryEvent, type TeamMessage } from './story.ts'
import { spendBattery, type Debrief } from './debrief.ts'
import {
  arrivalsAt,
  checksMet,
  expireMissions,
  focusedMission,
  initialMissions,
  isOpen,
  judgeMissionShot,
  judgeShot,
  aimedAt,
  craterPartInView,
  shotDistance,
  shotRadius,
  markComplete,
  makesFile,
  missionById,
  missions,
  normalizeMissions,
  noPatchMessage,
  openMissions,
  openShots,
  recordShot,
  refreshAvailability,
  type MissionDef,
  type MissionState,
  type ShutterContext,
} from './mission.ts'
import {
  batteryFraction,
  chargeAcross,
  fullBattery,
  stepBattery,
} from './power.ts'
import {
  departureOpensAt,
  departureReady,
  initialRover,
  roverAtScience,
  roverDrivePlan,
  roverPose,
  roverPoseAt,
  roverScienceEta,
  roverStopName,
  roverEventNotice,
  roverParkEtaSeconds,
  roverParkedSince,
  roverRoute,
  soundSpawn,
  stepRover,
  yieldLimit,
  type CraftNearRover,
  type RoverState,
} from './rover.ts'
import { stepVisit } from './roverVisit.ts'
import { stepWork } from './work.ts'
import { filmingPercy, type FilmReport } from './video.ts'
import { crossingDue, crossingNews, crossingWakeSeconds, forgetMissed, phobosSubject, sleepReach } from './phobosMission.ts'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { earthPhotoTuning } from '../config/earthPhoto.ts'
import { earthDue, earthSleepReach, earthSubject } from './earthMission.ts'
import type { SurveyState } from './radar.ts'
import { stepNights, type Cargo, type PlacedCargo, type WinchReport } from './winch.ts'
import { stepCollect, type ArmReport } from './collect.ts'
import { roverVisitTuning } from '../config/rover.ts'
import { meteoriteTuning } from '../config/meteorite.ts'
import { conditionEvents } from '../config/urgent.ts'
import {
  dropMeteorite,
  fireballNotice,
  lightsUp,
  meteoriteDown,
  meteoriteDue,
  meteoriteFalling,
  sinceImpact,
  waitForDark,
  type MeteoriteState,
} from './meteorite.ts'
import { addSeconds, clockAt, formatLocalTime, marsHourSeconds, startSeconds, sunAt, sunFactor } from './time.ts'
import {
  beginTransfer,
  stepTransfer,
  transferDone,
  transferRemainingSeconds,
  type Transfer,
} from './transfer.ts'
import {
  dustConfigFor,
  finishInstall,
  hasLandingLight,
  instrumentsFor,
  howToUse,
  normalizeOwned,
  offerNews,
  percyChargeFor,
  powerConfigFor,
  powerFor,
  radioFor,
  maxZoomFor,
  toolsFor,
  upgradeById,
} from './upgrades.ts'

export type { Analysis, CarriedSample } from './lab.ts'
export type { TeamMessage } from './story.ts'
export type { Debrief } from './debrief.ts'

export type StoredFile = {
  id: string
  missionId: string
  bytes: number
  agl: number
}

export type Outbound = {
  fileId: string
  missionId: string
  transfer: Transfer
  baseInsight: number
}

/**
 * Where Ginny sits parked: her spot at a save on Percy's pad, or at her last liftoff.
 * `padYaw` (her heading less Percy's) means she sat on Percy's deck pad: she goes back
 * onto the pad wherever Percy is then. `y`: the height of her feet there.
 */
export type CraftSpawn = { x: number; z: number; yaw: number; padYaw?: number; y?: number }

export type Campaign = {
  absSeconds: number
  batteryWh: number
  insight: number
  missions: MissionState[]
  files: StoredFile[]
  outbound: Outbound[]
  rover: RoverState
  /** Upgrade ids installed, in purchase order. */
  owned: string[]
  /** 0 is a clean solar panel, 1 is fully coated. */
  panelDust: number
  /** Kept so older saves still load. Landings no longer add damage. */
  legDamage: number
  /** Null means the landing pad on the ground beside Percy. */
  spawn: CraftSpawn | null
  /**
   * Real seconds Ginny has sat near Percy without using it (besideWaitSeconds).
   * Not saved: a reload starts the wait again.
   */
  besideIdle?: number
  /** She opened the workshop since landing near Percy: it comes over to her. */
  percyCalled?: boolean
  /**
   * Whether Percy is going to Ginny (`on`), and how long a change of mind has lasted
   * (`pending`, real seconds, up to roverVisitTuning.settleSeconds).
   */
  visitLatch?: { on: boolean; pending: number }
  /**
   * Real seconds Percy's pad charger has been reaching for Ginny, up to
   * campaignTuning.chargeLinkSeconds, when it is plugged in and Percy's power flows.
   * Back to 0 when she lifts off, moves out of reach or is full. Not saved.
   */
  chargeLink?: number
  /**
   * Real seconds Percy's arm has been collecting the carried sample (collect.ts), 0 when it
   * is not. Not saved: a reload starts the reach again.
   */
  collecting?: number
  /** Samples in Ginny's sample box, waiting for the hand-over at Percy's arm. */
  carried: CarriedSample[]
  /** Samples in Percy's lab. */
  analyses: Analysis[]
  /** Mission sample ids Percy has analysed. Never shrinks: it is what completes sample missions. */
  analysed: string[]
  /** Percy's store: units of each material (materials.json ids). Upgrades use them up. */
  store: MaterialCounts
  /** Samples taken for the store at each deposit (src/config/deposits.ts ids). Older saves may hold more than one. */
  deposits: Record<string, number>
  /** Deposits a mission's sample used up. Apart from `deposits`: those samples are counted by their mission. */
  missionDeposits?: string[]
  /** Deposits whose first analysis is back (and paid its Insight). */
  depositsAnalysed: string[]
  /** Materials known only from units removed when loading an older save. */
  legacyDiscoveries?: string[]
  /**
   * What Ginny has seen, for the pop-up map: a bit per cell of exploreGrid
   * (src/game/explored.ts). Never mutated: revealing makes a new array.
   */
  explored: Uint8Array
  /** Waypoints on the ground or on tagged deposits (T in the onboard camera), at most waypointTuning.max. */
  waypoints: Waypoint[]
  /** Materials named by camera tags in older saves. Only the Resources window remembers these. */
  identified: string[]
  /** How recent pictures were taken, newest last, so a later mission can use one (src/game/savedPhoto.ts). */
  photos?: PhotoRecord[]
  /** Percy's finds so far (src/content/finds.json ids). They can open missions. */
  finds: string[]
  /** Messages from the science team, oldest first. */
  messages: TeamMessage[]
  /** The landing light is switched on. Only does anything with the Landing light fitted. */
  lightOn: boolean
  /** Missions the player has opened on the board; the rest show as new. */
  seen: string[]
  /** The mission the board shows and the shutter tries first. Not saved. */
  focus: string | null
  /** The highest Ginny has climbed since she last stood on the ground, m. Not saved. */
  peakAgl: number
  /** Real seconds Ginny has listened for the tone at the mission's stop. Not saved. */
  listened?: number
  /** How far along the worked steps are, by "mission/step" (work.ts). Saved. */
  work?: Record<string, number>
  /** What each radar survey has drawn, by survey id (radar.ts). Saved. */
  surveys?: Record<string, SurveyState>
  /** What hangs on the winch (winch.ts). Saved. */
  cargo?: Cargo | null
  /** Cargo Ginny has set on the ground (winch.ts). Saved. */
  placed?: PlacedCargo[]
  /**
   * The latest update (an award, Percy's news, a result). Every new one goes into
   * the log. Routine news stays there without interrupting flight.
   */
  notice: string
  /** Routine notice already covered by the board or HUD. */
  logOnly?: boolean
  /** Bumps whenever notice changes, so the log can tell a new update from an old one. */
  noticeId: number
  /** Every update so far, oldest first; the unread ones show as toasts. Saved. */
  log: LogEntry[]
  /**
   * Wh Ginny's battery has spent since each open mission came on the board, by id
   * (debrief.ts). Saved; a crash rewinds it with the battery.
   */
  missionSpend: Record<string, number>
  /** Dust storms: how many so far, the wait for the next and the one under way (storm.ts). */
  storms?: StormState
  /** The last gusty spell the player was told of (gusts.ts). */
  gustsTold?: number
  /** The meteorite that lands near Percy, once one is on its way (meteorite.ts). Saved. */
  meteorite?: MeteoriteState
  /** Every flight so far, and the marks they left (flightRecord.ts). Saved. */
  record: FlightRecord
  /** Finished missions waiting in the debrief window, oldest first. Saved. */
  debriefs: Debrief[]
  /**
   * A short answer to a key press that did nothing ("Land first", "Too far"). It shows
   * for a few seconds and is not logged: the player just pressed the key and is looking.
   */
  hint: string
  /** Bumps whenever hint changes, so the HUD can time the line out. */
  hintId: number
  /**
   * Parked on the ground, not crashed. Not saved: a tick or a wait sets it.
   * Fleeting urgent missions open only while this is true.
   */
  landed?: boolean
}

/** One update in the log. `at` is campaign seconds; dismissing it marks it read. */
export type LogEntry = { id: number; text: string; at: number; read: boolean }

/** The log keeps this many updates; older ones drop off. */
const logLimit = 300

export type CampaignTick = {
  /** Real seconds. Flight, rotor draw and dust use it; the world clock runs it times clockRate. */
  dt: number
  /** Rotor draw, W, spent over real seconds. */
  drawWatts: number
  /** Game seconds per real second. Default timeTuning.clockRate; 0 holds the world clock (the workshop is open). */
  clockRate?: number
  /** Metres from the helicopter to the rover, used as the radio path. */
  roverDistance: number
  /** Height above ground, m. With rotorSpeed, drives panel dust; both default to no dust. */
  agl?: number
  /** Speed over the ground, m/s: the ground radar wants her slow. Default 0. */
  speed?: number
  /** 0 stopped … 1 full. */
  rotorSpeed?: number
  /** Where Ginny is, so the rover stops short of it. Omitted, the rover ignores it. */
  craft?: CraftNearRover
  /** Ginny's heading, radians, for the marks she leaves where she lands. */
  yaw?: number
  /** In the air: the radio link to the rover only works on the ground, so sending pauses. */
  airborne?: boolean
  /** Parked on the ground, not crashed. With craft, a landing can complete an arrive shot. */
  grounded?: boolean
  /**
   * Parked on Percy's deck pad, not crashed (roverPadTuning): the only place Percy charges
   * her, takes samples, opens the workshop and cleans the panel. Default off.
   */
  onPad?: boolean
  /**
   * The live game: what Percy's arm is doing for the hand-over (collect.ts). The sample
   * changes hands only once the arm has it. Left out (no scene), it does at once.
   */
  arm?: ArmReport
  /** Keep the rover where it is: the workshop is open or its arm is busy with Ginny. */
  holdRover?: boolean
  /** Ginny is using Percy (workshop, arm job, the moments after): its wait for her starts over. */
  usingPercy?: boolean
  /** The workshop is open: Percy comes over to her (percyCalled). */
  callPercy?: boolean
  /** Share of full drive speed this tick, 0..1, while Percy eases off the mark. Default full. */
  roverPace?: number
  /** The onboard camera's recording (video.ts). */
  film?: FilmReport
  /** Where the load on the winch hangs (winch.ts). */
  winch?: WinchReport
}

export function createCampaign(): Campaign {
  return {
    absSeconds: startSeconds(timeTuning),
    batteryWh: fullBattery(powerConfigFor([])),
    insight: 0,
    missions: refreshAvailability(
      initialMissions(missions),
      missions,
      initialRover().stop,
      [],
      startSeconds(timeTuning),
      [],
    ).states,
    files: [],
    outbound: [],
    rover: initialRover(),
    owned: [],
    panelDust: 0,
    legDamage: 0,
    spawn: null,
    carried: [],
    analyses: [],
    analysed: [],
    store: {},
    deposits: {},
    depositsAnalysed: [],
    explored: startMask(),
    waypoints: [],
    identified: [],
    photos: [],
    finds: [],
    messages: [],
    lightOn: false,
    seen: [],
    focus: null,
    peakAgl: 0,
    notice: '',
    noticeId: 0,
    log: [],
    missionSpend: {},
    record: emptyRecord(),
    debriefs: [],
    hint: '',
    hintId: 0,
    landed: true,
  }
}

export function campaignFromSave(saved: {
  absSeconds: number
  batteryWh: number
  insight: number
  /** Older saves hold only id and status; normalizeMissions repairs them. */
  missions: Partial<MissionState>[]
  files: StoredFile[]
  outbound: Outbound[]
  rover?: RoverState
  owned?: string[]
  panelDust?: number
  legDamage?: number
  spawn?: CraftSpawn | null
  carried?: CarriedSample[]
  analyses?: Analysis[]
  analysed?: string[]
  /** Older saves: analysed sample ids, which were never used up. */
  materials?: string[]
  store?: MaterialCounts
  deposits?: Record<string, number>
  missionDeposits?: string[]
  depositsAnalysed?: string[]
  legacyDiscoveries?: string[]
  /** The explored mask as base64 (encodeMask). Older saves leave it out. */
  explored?: string
  waypoints?: Waypoint[]
  identified?: string[]
  photos?: PhotoRecord[]
  finds?: string[]
  messages?: TeamMessage[]
  lightOn?: boolean
  seen?: string[]
  log?: LogEntry[]
  missionSpend?: Record<string, number>
  storms?: StormState
  gustsTold?: number
  meteorite?: MeteoriteState
  record?: Partial<FlightRecord>
  debriefs?: Debrief[]
  work?: Record<string, number>
  surveys?: Record<string, SurveyState>
  cargo?: Cargo | null
  placed?: PlacedCargo[]
}): Campaign {
  const { owned, refund } = normalizeOwned(saved.owned ?? [])
  const rover = onRoute(saved.rover ?? initialRover())
  const finds = [...new Set([...(saved.finds ?? []), ...passedFinds(rover)])]
  // Pre-chain saves can be partway along a drive, beyond a newly required photo.
  // Percy cannot reverse, so treat the area already left as passed on migration.
  const underway = rover.distance > roverRoute.stopDistances[rover.stop]
  const legacy = !saved.missions.some((state) => state.id === 'land-on-pad')
  const restored = normalizeMissions(saved.missions, missions, rover.stop + (legacy && underway ? 1 : 0))
  const discoveries = new Set(saved.legacyDiscoveries)
  for (const [id, count] of Object.entries(saved.store ?? {})) {
    if (count > 0 && scienceOnly(id)) discoveries.add(id)
  }
  const campaign: Campaign = {
    absSeconds: saved.absSeconds,
    batteryWh: saved.batteryWh,
    insight: saved.insight + refund,
    missions: refreshAvailability(
      restored,
      missions,
      rover.stop,
      owned,
      saved.absSeconds,
      finds,
    ).states,
    files: saved.files.map((file) => ({ ...file })),
    outbound: saved.outbound.map((item) => ({
      ...item,
      transfer: { ...item.transfer },
    })),
    rover: { ...rover },
    owned,
    panelDust: saved.panelDust ?? 0,
    legDamage: saved.legDamage ?? 0,
    spawn: soundSpawn(saved.spawn),
    carried: (saved.carried ?? []).map((item) => ({ ...item })),
    analyses: (saved.analyses ?? []).map((item) => ({ ...item })),
    analysed: [...(saved.analysed ?? saved.materials ?? [])],
    // Older saves kept analysed samples, not units: they start with an empty store.
    store: workshopCounts(saved.store ?? {}),
    ...(discoveries.size ? { legacyDiscoveries: [...discoveries] } : {}),
    deposits: { ...(saved.deposits ?? {}) },
    missionDeposits: [...(saved.missionDeposits ?? [])],
    depositsAnalysed: [...(saved.depositsAnalysed ?? [])],
    // Older saves (or a grid that changed size): the start, plus round wherever Percy is now.
    explored: decodeMask(saved.explored) ?? olderSaveMask(saved.rover ?? initialRover()),
    waypoints: (saved.waypoints ?? []).filter(validWaypoint).map((item) => ({ ...item })),
    identified: [...(saved.identified ?? [])],
    photos: (saved.photos ?? []).map((item) => ({ ...item })),
    finds,
    messages: (saved.messages ?? []).map((item) => ({ ...item })),
    lightOn: saved.lightOn ?? false,
    // Older saves have no list: count every mission already on the board as seen.
    seen: saved.seen ? [...saved.seen] : saved.missions.flatMap((mission) => (mission.id && mission.status !== 'locked' ? [mission.id] : [])),
    focus: null,
    peakAgl: 0,
    notice: '',
    noticeId: 0,
    log: (saved.log ?? []).map((item) => ({ ...item })),
    missionSpend: { ...(saved.missionSpend ?? {}) },
    storms: saved.storms ? { ...saved.storms } : undefined,
    gustsTold: saved.gustsTold,
    meteorite: saved.meteorite ? { ...saved.meteorite } : undefined,
    record: soundRecord(saved.record),
    debriefs: (saved.debriefs ?? []).map(cloneDebrief),
    ...cloneWork(saved),
    hint: '',
    hintId: 0,
    landed: true,
  }
  // Load is treated as landed: saves and resume points are written on the ground.
  const loaded = { ...campaign, outbound: releaseReadyFiles(campaign) }
  return announceFleeting(loaded, restored)
}

/** An older save's Percy, kept on its own leg: the route's length changes when the map does. */
function onRoute(rover: RoverState): RoverState {
  const from = roverRoute.stopDistances[rover.stop]
  const to = roverRoute.stopDistances[rover.stop + 1] ?? from
  if (from === undefined) return rover
  return { ...rover, distance: Math.min(to, Math.max(from, rover.distance)) }
}

/**
 * Finds a main-chain mission waits for at a point on the route Percy has already
 * driven past, in a save from before that point made one. Percy cannot go back.
 */
function passedFinds(rover: RoverState): string[] {
  return roverRoute.urgent
    .filter((item) => item.distance <= rover.distance && missions.some((def) => !def.urgent && def.finds.includes(item.find)))
    .map((item) => item.find)
}

/** An older save's explored mask: the start, and round where Percy is now. */
function olderSaveMask(rover: RoverState): Uint8Array {
  const at = roverPose(rover)
  return revealCircle(startMask(), at.x, at.z, exploreTuning.startRadius)
}

/** Ginny at (x, z), `agl` metres up, sees the ground round her: the map's explored mask grows. */
export function exploreAt(campaign: Campaign, x: number, z: number, agl: number): Campaign {
  const explored = revealAround(campaign.explored, x, z, agl)
  return explored === campaign.explored ? campaign : { ...campaign, explored }
}

/** Drop waypoints on deposits that are sampled out. */
export function pruneWaypoints(campaign: Campaign): Campaign {
  const live = liveWaypoints(campaign)
  return live.length === campaign.waypoints.length ? campaign : { ...campaign, waypoints: live }
}

export function cloneCampaign(campaign: Campaign): Campaign {
  return {
    ...campaign,
    missions: campaign.missions.map((mission) => ({ ...mission, taken: [...mission.taken] })),
    files: campaign.files.map((file) => ({ ...file })),
    outbound: campaign.outbound.map((item) => ({
      ...item,
      transfer: { ...item.transfer },
    })),
    rover: { ...campaign.rover },
    owned: [...campaign.owned],
    spawn: campaign.spawn ? { ...campaign.spawn } : null,
    carried: campaign.carried.map((item) => ({ ...item })),
    analyses: campaign.analyses.map((item) => ({ ...item })),
    analysed: [...campaign.analysed],
    store: { ...campaign.store },
    deposits: { ...campaign.deposits },
    missionDeposits: [...(campaign.missionDeposits ?? [])],
    depositsAnalysed: [...campaign.depositsAnalysed],
    ...(campaign.legacyDiscoveries && { legacyDiscoveries: [...campaign.legacyDiscoveries] }),
    // The mask is never mutated, so snapshots share it.
    explored: campaign.explored,
    waypoints: campaign.waypoints.map((item) => ({ ...item })),
    identified: [...campaign.identified],
    photos: campaign.photos?.map((item) => ({ ...item })),
    finds: [...campaign.finds],
    messages: campaign.messages.map((item) => ({ ...item })),
    seen: [...campaign.seen],
    log: campaign.log.map((item) => ({ ...item })),
    missionSpend: { ...campaign.missionSpend },
    debriefs: campaign.debriefs.map(cloneDebrief),
    ...cloneWork(campaign),
  }
}

/** The worked steps' own state, copied for a snapshot, a save or a load. */
export function cloneWork(from: Pick<Campaign, 'work' | 'surveys' | 'cargo' | 'placed'>): Pick<Campaign, 'work' | 'surveys' | 'cargo' | 'placed'> {
  return {
    work: { ...from.work },
    surveys: Object.fromEntries(Object.entries(from.surveys ?? {}).map(([id, item]) => [id, { ...item, stations: [...item.stations] }])),
    cargo: from.cargo ? { ...from.cargo } : null,
    placed: (from.placed ?? []).map((item) => ({ ...item })),
  }
}

function cloneDebrief(item: Debrief): Debrief {
  return { ...item, materials: workshopCounts(item.materials), team: [...item.team], ...(item.upgrades ? { upgrades: [...item.upgrades] } : {}) }
}

export function formatDuration(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds))
  if (rounded < 60) return `${rounded} s`
  const minutes = Math.round(rounded / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder === 0 ? `${hours} h` : `${hours} h ${remainder} min`
}

export function describeTransfer(
  item: Outbound,
  distanceMetres: number,
  radio: RadioConfig = radioTuning,
): string {
  const pct = Math.min(
    100,
    Math.floor((item.transfer.bytesSent / item.transfer.bytesTotal) * 100),
  )
  const remaining = transferRemainingSeconds(item.transfer, distanceMetres, radio)
  if (remaining == null) return `Sending image · ${pct}% · no link`
  if (remaining <= 0) return `Sending image · ${pct}%`
  return `Sending image · ${pct}% · ${formatDuration(remaining)} left`
}

/** Science the crash would throw away. Battery and the clock are not this. */
export function hasUnsavedProgress(live: Campaign, saved: Campaign): boolean {
  if (live.insight !== saved.insight) return true
  if (live.files.length !== saved.files.length) return true
  if (live.outbound.length !== saved.outbound.length) return true
  if (live.carried.length !== saved.carried.length || live.analyses.length !== saved.analyses.length) return true
  return live.missions.some(
    (mission, index) =>
      mission.status !== saved.missions[index]?.status ||
      mission.taken.length !== saved.missions[index]?.taken.length,
  )
}

/** Shows mission `id` on the board. Switching is free and keeps every mission's pictures. */
export function focusMission(campaign: Campaign, id: string): Campaign {
  if (campaign.focus === id && campaign.seen.includes(id)) return campaign
  if (!openMissions(campaign.missions, missions).some((item) => item.def.id === id)) return campaign
  return { ...campaign, focus: id, seen: campaign.seen.includes(id) ? campaign.seen : [...campaign.seen, id] }
}

/** On the board and not opened yet: the board tags it New. */
export function isNewMission(campaign: Pick<Campaign, 'seen'>, id: string): boolean {
  return !campaign.seen.includes(id)
}

/**
 * The shutter (P). Any picture can be taken at any time; the scene keeps every one
 * in the gallery. It counts for the focused mission first, then any other one on
 * the board, wherever it fits; a counted shot is stored. Files start sending only
 * once every picture for that mission is in. The board's checklist shows it, so
 * nothing is said. A picture that fits nothing says why only when Ginny was
 * plainly lining up a shot: it explains the shot nearest to her (samples are F, not P).
 */
export function takePhoto(campaign: Campaign, shutter: ShutterContext, photoId?: string): Campaign {
  const ctx = equipContext(campaign, shutter)
  const hit = shutterHit(campaign, shutter, 'shutter')
  // Every picture (not a reading) is remembered, so a later mission can use it.
  const picture = !ctx.crashed && (hit ? hit.def.shots[hit.index].instrument == null : !wantsReading(campaign))
  const id = photoId ?? `photo-${Math.round(campaign.absSeconds * 10)}-${campaign.photos?.length ?? 0}`
  const zoom = clampZoom(shutter.view?.zoom ?? 1, maxZoomFor(campaign.owned))
  const kept = picture ? { ...campaign, photos: keepPhoto(campaign.photos, photoRecord(id, ctx, campaign.absSeconds, zoom)) } : campaign
  if (!hit) {
    const near = nearestRefusal(campaign, ctx, 'shutter')
    if (!near) return kept
    return hint(kept, `${near.def.title}: ${near.message}`)
  }
  const counted = countShot(kept, hit.def, hit.index, ctx.agl)
  return picture ? { ...counted, photos: markPhotoUsed(counted.photos, id, hit.def.id) } : counted
}

/**
 * Counts saved photos for every step on the board they fit, exactly as if they had just
 * been taken (the files queue under the usual radio rules), and files an update saying so.
 * The store calls it after every change, so a step that opens with a fitting photo is met
 * at once. The board stays on the mission it shows, and a new mission keeps its tag.
 */
export function creditSavedPhotos(campaign: Campaign): Campaign {
  if (!campaign.photos?.length) return campaign
  let next = campaign
  for (const { def } of openMissions(campaign.missions, missions)) {
    const labels: string[] = []
    // One at a time: a step met can open the next one of an ordered mission.
    for (let credit = nextCredit(next, def); credit; credit = nextCredit(next, def)) {
      const counted = countShot(next, def, credit.index, credit.photo.agl)
      next = {
        ...counted,
        focus: next.focus,
        seen: next.seen,
        photos: markPhotoCredited(counted.photos, credit.photo.id, def.id, credit.index),
      }
      labels.push(`“${def.shots[credit.index].label}”`)
    }
    if (labels.length > 0) next = logNotice(next, say(next, creditText(def.title, labels)))
  }
  return next
}

/** An open step of the mission that a saved photo meets, with the photo. */
function nextCredit(campaign: Campaign, def: MissionDef): { index: number; photo: PhotoRecord } | undefined {
  const state = campaign.missions.find((item) => item.id === def.id)
  if (!state) return undefined
  for (const index of openShots(def, state)) {
    const photo = savedPhotoFor(def, state, index, campaign.photos)
    if (photo) return { index, photo }
  }
  return undefined
}

function creditText(title: string, labels: readonly string[]): string {
  if (labels.length === 1) return `${title}: a photo you took earlier was used for ${labels[0]}.`
  return `${title}: photos you took earlier were used for ${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}.`
}

/** Stores shot `index` and its file; files start sending once the mission has every picture. */
function countShot(campaign: Campaign, def: MissionDef, index: number, agl: number): Campaign {
  const shot = def.shots[index]
  const file: StoredFile = {
    id: `${shot.instrument ? 'reading' : shot.work?.kind === 'film' ? 'clip' : 'photo'}-${def.id}-${index}`,
    missionId: def.id,
    bytes: shot.bytes,
    agl,
  }
  const next: Campaign = {
    ...campaign,
    focus: def.id,
    seen: campaign.seen.includes(def.id) ? campaign.seen : [...campaign.seen, def.id],
    missions: recordShot(campaign.missions, def, index),
    files: [...campaign.files, file],
  }
  return { ...next, outbound: releaseReadyFiles(next) }
}

/** True when every shot that makes a file is stored. Samples and arrivals make none. */
function picturesTaken(def: MissionDef, state: MissionState | undefined): boolean {
  if (!state) return false
  return def.shots.every((shot, index) => shot.bytes <= 0 || state.taken.includes(index))
}

/**
 * Queues stored files whose mission has every picture in. Files already sending
 * stay as they are, so an older save mid-survey keeps its place.
 */
export function releaseReadyFiles(campaign: Campaign): Outbound[] {
  const outbound = [...campaign.outbound]
  const queued = new Set(outbound.map((item) => item.fileId))
  for (const file of campaign.files) {
    if (queued.has(file.id)) continue
    const def = missionById(missions, file.missionId)
    const state = campaign.missions.find((mission) => mission.id === file.missionId)
    if (!def || !picturesTaken(def, state)) continue
    outbound.push({
      fileId: file.id,
      missionId: file.missionId,
      transfer: beginTransfer(file.bytes),
      baseInsight: def.insight,
    })
    queued.add(file.id)
  }
  return outbound
}

/**
 * F, landed at a sample site (or, with the drill, hovering low over it): takes the
 * sample the board's missions want here, or else a deposit's (src/config/deposits.ts).
 * Either way the deposit is used up. Says why not
 * when the nearest sample shot or deposit cannot be taken.
 */
export function takeSampleNow(campaign: Campaign, shutter: ShutterContext): Campaign {
  const ctx = equipContext(campaign, shutter)
  const hit = shutterHit(campaign, shutter, 'sample')
  if (hit) {
    const patch = hit.def.shots[hit.index].patch ? depositUnder(campaign, ctx.x, ctx.z) : undefined
    const taken = { ...takeSample(campaign, hit.def, hit.index), focus: hit.def.id }
    return patch ? pruneWaypoints(spendDeposit(taken, patch)) : taken
  }
  const deposit = depositInView(ctx.x, ctx.z)
  const verdict = deposit ? judgeDeposit(campaign, deposit, ctx) : null
  if (deposit && verdict?.ok) return pruneWaypoints(takeDepositSample(campaign, deposit))
  const near = nearestRefusal(campaign, ctx, 'sample')
  if (near) return hint(campaign, `${near.def.title}: ${near.message}`)
  if (deposit && verdict && !verdict.ok) return hint(campaign, `${materialFound(campaign, deposit.material) ? deposit.label : unknownDeposit}: ${verdict.message}`)
  const wanted = wantedPatchSample(campaign)
  return wanted ? hint(campaign, `${wanted.title}: ${noPatchMessage(wanted.material)}`) : campaign
}

/** The board's mission, when its next step is a sample from any patch of a material. */
function wantedPatchSample(campaign: Campaign): { title: string; material: string } | null {
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  if (!focused) return null
  const shot = focused.def.shots[openShots(focused.def, focused.state)[0]]
  return shot?.sample && shot.patch ? { title: focused.def.title, material: shot.patch } : null
}

/** The answer to E, F or C pressed near Percy but not on its pad. */
export const landOnPadHint = "Land on Percy's pad."

/**
 * Hand-over on Percy's pad: the arm takes every carried sample it has room for.
 * Ginny must be parked on the pad with the rotors stopped. The live game calls
 * this on its own once those are true; tests may still call it directly.
 */
export function handOverNow(campaign: Campaign, onPad: boolean, rotorsStopped: boolean): Campaign {
  if (campaign.carried.length === 0) return campaign
  if (!onPad) return hint(campaign, landOnPadHint)
  if (!rotorsStopped) return hint(campaign, 'Stop the rotors first to unload samples.')
  return tellStory(campaign, receiveSamples(campaign))
}

/** Parked on the pad with the rotors stopped: Percy takes any carried sample that fits. */
export function autoHandOver(campaign: Campaign, onPad: boolean, rotorsStopped: boolean): Campaign {
  if (!onPad || !rotorsStopped || campaign.carried.length === 0) return campaign
  return receiveSamples(campaign)
}

/** The arm takes the carried samples. Deposit samples are processed immediately. */
function receiveSamples(campaign: Campaign): Campaign {
  return labStep(handOver(campaign))
}

/** autoHandOver at the pace of Percy's arm: the sample is Percy's once the gripper has it (collect.ts). */
function collectStep(campaign: Campaign, onPad: boolean, rotorsStopped: boolean, arm: ArmReport, dt: number): Campaign {
  // A store with no room refuses at once, with the hint to make some.
  if (!canCollect(campaign)) return autoHandOver({ ...campaign, collecting: 0 }, onPad, rotorsStopped)
  const step = stepCollect(campaign.collecting ?? 0, { ready: onPad && rotorsStopped, arm, dt })
  const next = { ...campaign, collecting: step.seconds }
  return step.due ? receiveSamples(next) : next
}

/** Percy's arm is on its way to Ginny's sample, or grabbing it. */
export function collecting(campaign: Pick<Campaign, 'collecting'>): boolean {
  return (campaign.collecting ?? 0) > 0
}

/** The focused mission's next shots are all samples: F takes them, not P. */
export function wantsSample(campaign: Campaign): boolean {
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  if (!focused) return false
  const next = openShots(focused.def, focused.state).map((index) => focused.def.shots[index])
  return next.length > 0 && next.every((shot) => shot.sample != null)
}

/** Shots P counts (pictures and readings) or F counts (samples). */
export type ShotUse = 'shutter' | 'sample'

function usesShot(use: ShotUse, shot: MissionDef['shots'][number]): boolean {
  return use === 'sample' ? shot.sample != null : shot.sample == null && !shot.arrive && !shot.work
}

/** How far Ginny can be from a shot and still be "lining it up", so a miss says why. */
const liningUpMetres = 2

/**
 * The refusal for the open shot nearest Ginny, among those this key counts, when
 * she is close enough to be lining it up (within twice its radius, or a little
 * more); null otherwise, so a casual picture says nothing.
 */
export function nearestRefusal(
  campaign: Campaign,
  ctx: ShutterContext,
  use: ShotUse,
): { def: MissionDef; message: string } | null {
  let best: { def: MissionDef; message: string; distance: number } | null = null
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  for (const { def, state } of openMissions(campaign.missions, missions)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      // Framed pictures count their reach as the radius: lining up is being near the subject.
      const radius = shotRadius(shot, ctx.radiusScale)
      if (!usesShot(use, shot) || radius === undefined) continue
      // A part of the crater's edge is being lined up when it is what the camera is on.
      const seen = shot.part ? craterPartInView(ctx.view) : null
      const distance = shot.part ? (seen?.metres ?? null) : shotDistance(shot, ctx)
      if (distance == null || distance > radius * liningUpMetres + 10) continue
      // Out where only the zoom reaches, she has to be pointing at it.
      if (!shot.part && distance > (shotRadius(shot) ?? 0) * liningUpMetres + 10 && !aimedAt(shot, ctx)) continue
      const verdict = judgeShot(shot, ctx)
      if (verdict.ok || verdict.reason === 'wrong-part') continue
      // Ties go to the mission on the board.
      const rank = distance - (def.id === focused?.def.id ? 0.5 : 0)
      if (!best || rank < best.distance) best = { def, message: verdict.message, distance: rank }
    }
  }
  return best ? { def: best.def, message: best.message } : null
}

/**
 * The focused mission's next shots are all instrument readings, not pictures: P
 * works for them from the chase view too. (Samples are F.)
 */
export function wantsReading(campaign: Campaign): boolean {
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  if (!focused) return false
  const next = openShots(focused.def, focused.state).map((index) => focused.def.shots[index])
  return next.length > 0 && next.every((shot) => shot.instrument != null && !shot.work)
}

/**
 * The shot a press of P would count for right now, by the shutter's rule: the
 * focused mission first, then urgent ones, then any other one on the board. Null when it would
 * count for nothing. The viewfinder and the scene use it for hints.
 */
export function shutterHit(
  campaign: Campaign,
  shutter: ShutterContext,
  use?: ShotUse,
): { def: MissionDef; state: MissionState; index: number } | null {
  const ctx = equipContext(campaign, shutter)
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  // Urgent missions come next: a picture that fits a rescue and something else counts for the rescue.
  const open = [...openMissions(campaign.missions, missions)].sort((a, b) => Number(b.def.urgent != null) - Number(a.def.urgent != null))
  const ordered = focused ? [focused, ...open.filter((item) => item.def.id !== focused.def.id)] : open
  for (const item of ordered) {
    const verdict = judgeMissionShot(item.def, item.state, ctx, use ? (shot) => usesShot(use, shot) : undefined)
    if (verdict?.ok) return { ...item, index: verdict.index }
  }
  return null
}

/**
 * The shutter context with what the campaign knows filled in: instruments and
 * tools owned, free sample slots, the light, and the sun. The scene may pass
 * these itself; the campaign's own values win, since it owns them.
 */
export function equipContext(campaign: Campaign, ctx: ShutterContext): ShutterContext {
  return {
    ...ctx,
    sunElevation: ctx.sunElevation ?? sunAt(campaign.absSeconds, timeTuning).elevation,
    lightOn: lightShining(campaign),
    instruments: instrumentsFor(campaign.owned),
    tools: toolsFor(campaign.owned),
    freeSlots: freeSlots(campaign),
    patch: depositUnder(campaign, ctx.x, ctx.z),
    framedPatch: framedPatch(campaign, ctx.view?.x ?? ctx.x, ctx.view?.z ?? ctx.z),
    // Zoomed in, pictures count from farther (src/game/zoom.ts), up to the camera's top zoom.
    radiusScale: zoomReachScale(clampZoom(ctx.view?.zoom ?? 1, maxZoomFor(campaign.owned))),
    roverStop: campaign.rover.stop,
    roverWorkingHint: ctx.roverWorking ? undefined : roverWorkLine(campaign),
    // Percy's heading for pictures from one side of it, and the dust devil while it lasts.
    rover: { ...ctx.rover, yaw: ctx.rover.yaw ?? roverPose(campaign.rover).yaw },
    dustDevil: ctx.dustDevil ?? dustDevilSubject(dustDevilAt(campaign.missions, campaign.absSeconds), ctx.view),
    phobos: phobosSubject(campaign),
    earth: earthSubject(campaign),
  }
}

/**
 * Urgent missions on the board, rescues first: the board pins them at the top. A
 * rescue holds Percy where it is (RoverState.stuck) until it is done.
 */
export function urgentMissions(campaign: Pick<Campaign, 'missions'>): { def: MissionDef; state: MissionState }[] {
  return openMissions(campaign.missions, missions)
    .filter((item) => item.def.urgent != null)
    .sort((a, b) => Number(b.def.urgent === 'rescue') - Number(a.def.urgent === 'rescue'))
}

/** True when Ginny is on the ground. Omitted (tests, sleeps, loads) counts as landed. */
export function ginnyLanded(campaign: Pick<Campaign, 'landed'>): boolean {
  return campaign.landed !== false
}

const fleetingFinds = new Set(missions.flatMap((def) => def.urgent === 'fleeting' ? def.finds : []))

/** Announce a fleeting sighting when its timer actually starts, including on load. */
function announceFleeting(campaign: Campaign, before: readonly MissionState[]): Campaign {
  let messages = campaign.messages
  for (const def of missions) {
    if (def.urgent !== 'fleeting') continue
    if (before.find((state) => state.id === def.id)?.status !== 'locked') continue
    if (campaign.missions.find((state) => state.id === def.id)?.status !== 'available') continue
    for (const find of def.finds) {
      const id = `find-${find}`
      const text = findById(find)?.text
      if (text && !messages.some((message) => message.id === id)) {
        messages = [...messages, { id, text: crossingNews(text, campaign), at: campaign.absSeconds, read: false }]
      }
    }
  }
  return messages === campaign.messages ? campaign : { ...campaign, messages }
}

/** Landed from this tick: grounded wins, airborne is not landed, otherwise keep the last value. */
export function landedFromTick(campaign: Pick<Campaign, 'landed'>, tick: Pick<CampaignTick, 'airborne' | 'grounded'>): boolean {
  if (tick.grounded === true) return true
  if (tick.airborne === true || tick.grounded === false) return false
  return ginnyLanded(campaign)
}

/**
 * Percy stuck at an urgent event drives on once every rescue its find opened is
 * complete. Says so: Percy moving again is the reward.
 */
export function freeRover(campaign: Campaign): Campaign {
  const find = campaign.rover.stuck
  if (!find) return campaign
  const rescues = missions.filter((def) => def.urgent === 'rescue' && def.finds.includes(find))
  const done = rescues.every((def) => campaign.missions.find((state) => state.id === def.id)?.status === 'complete')
  if (!done) return campaign
  const { stuck: _free, ...rover } = campaign.rover
  const news = find === cameraDust?.find ? "The cameras are clean. Percy can drive again." : 'Percy is free and moving again.'
  return say({ ...campaign, rover }, news, 'log')
}

const cameraDust = conditionEvents.find((event) => event.when === 'storm-passed')

/**
 * The first storm to blow over Percy (from the event's stop on) leaves its cameras coated: the
 * find opens the rescue, and Percy stays where it is until that is done. Once a game. Percy
 * already stuck on the ramp, or with its arm on a rock, is left to finish that first: the
 * storm is remembered (StormState.dusted) and the rescue opens after. `before` is the
 * campaign ahead of the weather's step.
 */
function dustCameras(campaign: Campaign, before: Campaign): Campaign {
  const { storms, rover } = campaign
  if (!cameraDust || !storms || campaign.finds.includes(cameraDust.find)) return campaign
  const passed = before.storms?.at != null && before.storms.wait == null && storms.wait != null
  if (!storms.dusted && !(passed && rover.stop >= cameraDust.minStop)) return campaign
  if (rover.stuck || roverAtScience(rover)) return storms.dusted ? campaign : { ...campaign, storms: { ...storms, dusted: true } }
  const { dusted: _told, ...rest } = storms
  const { find } = cameraDust
  const text = findById(find)?.text
  return refreshMissions({
    ...campaign,
    storms: rest,
    rover: { ...rover, stuck: find },
    finds: [...campaign.finds, find],
    messages: text ? [...campaign.messages, { id: `find-${find}`, text, at: campaign.absSeconds, read: false }] : campaign.messages,
  })
}

/** When Percy is next at work with its arm on a rock, for the board and the shutter. */
export function roverWorkLine(campaign: Pick<Campaign, 'rover' | 'missions' | 'absSeconds'>): string {
  const plan = roverDrivePlan(campaign.rover, campaign.missions, campaign.absSeconds)
  const eta = roverScienceEta(campaign.rover, campaign.absSeconds, plan.canDepart, roverRoute, roverTuning, timeTuning, plan)
  if (!eta) return 'No science stops scheduled.'
  if (eta.seconds <= 0) return `Percy is working. About ${formatDuration(eta.workLeft)} left.`
  const at = formatLocalTime(clockAt(campaign.absSeconds + eta.seconds, timeTuning))
  return `Percy's next science stop is in about ${formatDuration(eta.seconds)} (${at}).`
}

/** The landing light is fitted and switched on. */
export function lightShining(campaign: Pick<Campaign, 'owned' | 'lightOn'>): boolean {
  return campaign.lightOn && hasLandingLight(campaign.owned)
}

/** L: switches the landing light, when one is fitted. */
export function toggleLight(campaign: Campaign): Campaign {
  if (!hasLandingLight(campaign.owned)) return hint(campaign, 'No landing light fitted. The rover workshop offers one once you have found opal.')
  return { ...campaign, lightOn: !campaign.lightOn }
}

/** The last mission is done: the scene plays the ending. */
export function isEnded(campaign: Pick<Campaign, 'missions'>): boolean {
  return missions.some((def) => def.ending && campaign.missions.find((m) => m.id === def.id)?.status === 'complete')
}

/**
 * Raises story events for what changed between two states (missions completed,
 * analyses returned, finds, stops reached) and files the science team's
 * messages they trigger. One place, so every path that changes the campaign
 * (ticks, sleeps, playtest shortcuts) tells the story the same way.
 */
export function tellStory(before: Campaign, after: Campaign): Campaign {
  if (after === before) return after
  const events: StoryEvent[] = []
  for (const state of after.missions) {
    if (state.status !== 'complete') continue
    if (before.missions.find((m) => m.id === state.id)?.status === 'complete') continue
    events.push({ kind: 'mission-complete', id: state.id })
  }
  for (const id of after.analysed) {
    if (before.analysed.includes(id)) continue
    // Materials Percy found itself come with the find, not an analysis.
    const missionId = missions.find((def) => def.sample?.id === id)?.id
    if (missionId) events.push({ kind: 'analysis-done', sampleId: id, missionId })
  }
  for (const id of after.finds) if (!before.finds.includes(id)) events.push({ kind: 'find', id })
  for (let stop = before.rover.stop + 1; stop <= after.rover.stop; stop += 1) events.push({ kind: 'stop-reached', stop })
  if (events.length === 0) return after
  let messagesNow = after.messages
  const texts: string[] = []
  for (const event of events) {
    for (const def of messagesFor(event, messagesNow)) {
      messagesNow = [...messagesNow, { id: def.id, text: def.text, at: after.absSeconds, read: false }]
      texts.push(def.text)
    }
  }
  // Messages show in a debrief or as a toast, and stay in the log after.
  if (texts.length === 0) return after
  return { ...after, messages: messagesNow }
}

/** Marks every science team message read (the board showed them). */
export function readMessages(campaign: Campaign): Campaign {
  if (campaign.messages.every((item) => item.read)) return campaign
  return { ...campaign, messages: campaign.messages.map((item) => (item.read ? item : { ...item, read: true })) }
}

/**
 * Opens the next chain mission when the current one completes, including after a
 * sample hand-over. Urgent events may sit beside it. No waiting on Earth
 * (docs/missions.md). `lead` is a notice to show first (an award), so the news
 * does not hide it.
 */
export function refreshMissions(campaign: Campaign, lead = ''): Campaign {
  const before = campaign.missions
  const refreshed = refreshAvailability(
    campaign.missions,
    missions,
    campaign.rover.stop,
    campaign.owned,
    campaign.absSeconds,
    campaign.finds,
    Infinity,
    ginnyLanded(campaign),
  )
  // A fleeting event whose short life is over comes off the board.
  const aged = expireMissions(refreshed.states, missions, campaign.rover.stop, campaign.absSeconds, timeTuning.solSeconds)
  const next = aged.states !== before ? announceFleeting({ ...campaign, missions: aged.states }, before) : campaign
  // New missions show on the board, tagged New; the notice only carries the lead (an award).
  const said = lead ? say(next, lead) : next
  // A finished rescue lets Percy go: its line follows the award.
  const freed = freeRover(said)
  return freed !== said && lead ? say(freed, `${lead} ${freed.notice}`, 'log') : freed
}

/** "New mission: First hop." or "New missions: A, B and C." */
export function newMissionsNotice(titles: readonly string[]): string {
  if (titles.length === 0) return ''
  if (titles.length === 1) return `New mission: ${titles[0]}.`
  return `New missions: ${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}.`
}

export function stepCampaign(campaign: Campaign, tick: CampaignTick): Campaign {
  return departureNews(campaign, tellStory(campaign, stepCampaignInner(campaign, tick)))
}

/**
 * When the last mission holding Percy completes, the notice says when it sets off:
 * now, inside the drive window, or at the window's start on a later sol.
 */
export function departureNews(before: Campaign, after: Campaign): Campaign {
  // A rescue holds it: it says so itself when Percy can go.
  if (after.rover.stop !== before.rover.stop || after.rover.stuck) return after
  if (departureReady(before.rover.stop, before.missions, before.absSeconds)) return after
  if (!departureReady(after.rover.stop, after.missions, after.absSeconds)) return after
  const where = roverDrivePlan(after.rover, after.missions, after.absSeconds).area
  const hour = (((after.absSeconds % timeTuning.solSeconds) + timeTuning.solSeconds) % timeTuning.solSeconds) / marsHourSeconds(timeTuning)
  let line: string
  if (hour >= roverTuning.driveStartHour && hour < roverTuning.driveEndHour) line = `Percy sets off for ${where} now.`
  else {
    const today = clockAt(after.absSeconds, timeTuning).sol
    const sol = hour >= roverTuning.driveEndHour ? today + 1 : today
    line = `Percy sets off for ${where} at ${formatHour(roverTuning.driveStartHour)} ${sol === today ? 'this morning' : `on sol ${sol}`}.`
  }
  const lead = after.noticeId !== before.noticeId && after.notice ? `${after.notice} ` : ''
  return say(after, `${lead}${line}`, 'log')
}

function formatHour(hour: number): string {
  return `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
}

function stepCampaignInner(campaign: Campaign, tick: CampaignTick): Campaign {
  if (!(tick.dt > 0)) return campaign
  // Ginny lives in real seconds; the world runs on the faster game clock.
  const gameDt = tick.dt * Math.max(0, tick.clockRate ?? timeTuning.clockRate)
  // Any rotor motion stops the panel charging and the radio sending: the power goes to the rotors.
  const spinning = tick.rotorSpeed != null && rotorsTurning(tick.rotorSpeed)
  const storm = stormAt(campaign.storms, campaign.absSeconds)
  const sun = spinning ? 0 : sunlight(campaign.absSeconds) * stormSunlight(storm)
  // Parked overnight the pack stays warm with no drain; in flight the motors do.
  const heating = spinning ? 0 : heatingWatts(campaign.owned, campaign.absSeconds, tick.craft ?? null)
  const power = powerFor(campaign)
  // Parked on the pad and not full: Percy charges her, with no ask in the workshop.
  const notFull = batteryFraction(campaign.batteryWh, power) < campaignTuning.chargedFraction
  const onPad = tick.grounded === true && tick.onPad === true
  const charging = onPad && notFull
  // With holdForGinny, near Percy it stops and waits for Ginny: while she uses it or
  // charges from it, and besideWaitSeconds while she does not.
  const beside = tick.grounded === true && nearPercy(tick.roverDistance)
  const besideIdle = beside ? (tick.usingPercy || charging ? 0 : (campaign.besideIdle ?? 0) + tick.dt) : undefined
  const percyCalled = beside && (campaign.percyCalled === true || tick.callPercy === true || charging)
  const called = { ...campaign, besideIdle, percyCalled }
  const waiting = waitingForGinny(called, tick.roverDistance, beside)
  const { rover, visitLatch } = visitStep(campaign.rover, campaign.visitLatch, tick, spinning, waiting, percyCalled)
  // The pad charger rises, and Percy's power flows once it is plugged in, only with the
  // rotors stopped and Percy done coming over (not pausing, turning or driving to her).
  const percyReady = visitLatch.pending === 0 && (!visitLatch.on || (rover.visit != null && !rover.visit.moving))
  const wantsCharge = charging && !spinning && percyReady
  const topUp = wantsCharge && chargeLinked(campaign) ? percyChargeFor(campaign.owned) : 0
  const chargeLink = wantsCharge ? Math.min(campaignTuning.chargeLinkSeconds, (campaign.chargeLink ?? 0) + tick.dt) : 0
  const panel = panelFactor(campaign.panelDust)
  // The rotors draw over real seconds; the panel, Percy and the heater work over game seconds.
  const flown = stepBattery(campaign.batteryWh, tick.dt, tick.drawWatts, 0, campaignTuning.weather, panel, power)
  const batteryWh = stepBattery(flown, gameDt, heating - topUp, sun, campaignTuning.weather, panel, power)
  const absSeconds = addSeconds(campaign.absSeconds, gameDt)
  const washed =
    tick.agl == null || tick.rotorSpeed == null
      ? campaign.panelDust
      : stepDust(campaign.panelDust, tick.dt, tick.agl, tick.rotorSpeed, dustConfigFor(campaign.owned))
  const panelDust = stormedPanel(washed, campaign, gameDt, tick.craft)
  const peakAgl = tick.airborne && tick.agl != null ? Math.max(campaign.peakAgl, tick.agl) : campaign.peakAgl
  const landed = landedFromTick(campaign, tick)
  const record = stepRecord(campaign.record, {
    dt: tick.dt,
    airborne: tick.airborne === true,
    agl: tick.agl ?? 0,
    speed: tick.speed ?? 0,
    at: tick.craft ? { x: tick.craft.x, z: tick.craft.z, yaw: tick.yaw ?? 0 } : undefined,
    onPad,
    storm: storm?.phase === 'overhead',
  })
  const stepped = { ...called, batteryWh, absSeconds, panelDust, peakAgl, record, chargeLink, rover, visitLatch, landed }
  // The link only runs on the ground with the rotors stopped; otherwise the queue waits where it is.
  let next =
    tick.airborne || spinning ? refreshMissions(stepped) : advanceOutbound(stepped, gameDt, tick.roverDistance)
  // On the ground the climb so far is spent: the next arrive shot with a climb needs a new flight.
  if (tick.grounded && tick.craft) next = { ...landAt(next, tick.craft.x, tick.craft.z, tick.onPad === true), peakAgl: 0 }
  next = listenStep(next, tick, spinning)
  next = meetChecks(next, tick.airborne === true, tick.agl ?? 0)
  next = stepWork(next, tick, finishWork)
  next = labStep(next)
  // On the pad with the rotors stopped, Percy takes a carried sample with no key press.
  next = tick.arm ? collectStep(next, onPad, !spinning, tick.arm, tick.dt) : autoHandOver(next, onPad, !spinning)
  // Off its route for Ginny, or about to go to her, it drives back to it before it drives on.
  const hold =
    tick.holdRover ||
    storm?.phase === 'overhead' ||
    waitingForGinny(stepped, tick.roverDistance, tick.grounded === true) ||
    rover.visit != null ||
    visitLatch.on
  // Riding on its pad she is never in its way.
  next = advanceRover(next, campaign.absSeconds, gameDt, onPad ? undefined : tick.craft, hold, tick.roverPace, filmingPercy(next, tick))
  next = stepMeteorite(stepEarth(stepPhobos(dustCameras(stepWeather(next, tick.dt, campaign), next))), campaign, tick.craft)
  // What the battery lost this tick counts against every mission on the board (the debrief shows it).
  next = spendBattery(next, campaign.batteryWh - batteryWh)
  const emptied = campaign.batteryWh > 1e-4 && batteryWh <= 1e-4 && tick.drawWatts > 0
  if (emptied && next.notice === campaign.notice) {
    const dark = sunAt(campaign.absSeconds, timeTuning).elevation <= 0
    next = say(next, dark ? 'The battery is empty. Land and recharge at sunrise.' : 'The battery is empty. Land in sunlight.')
  } else if (batteryWh > 0.05 && next.notice.startsWith('The battery is empty')) {
    next = { ...next, notice: '' }
  }
  return next
}

/**
 * Percy turning and driving to face Ginny (roverVisit.ts) once she has called it over
 * and while it waits for her, rotors stopped; back to its route once she leaves or it
 * stops waiting. A change either way must last roverVisitTuning.settleSeconds first, so
 * toggling the rotors leaves it sitting still. Not at a science stop, where its arm is
 * on the rock.
 */
function visitStep(
  rover: RoverState,
  latch: Campaign['visitLatch'],
  tick: CampaignTick,
  spinning: boolean,
  waiting: boolean,
  called: boolean,
): { rover: RoverState; visitLatch: NonNullable<Campaign['visitLatch']> } {
  const craft = tick.craft
  const pose = roverPose(rover)
  const wanted =
    roverVisitTuning.comeOver &&
    called &&
    waiting &&
    craft != null &&
    tick.grounded === true &&
    !spinning &&
    Math.hypot(craft.x - pose.x, craft.z - pose.z) <= roverVisitTuning.radius &&
    roverAtScience(rover) == null
  const before = latch ?? { on: false, pending: 0 }
  // Opening the workshop calls it over at once; only other changes (the rotors) wait to settle.
  if (wanted && tick.callPercy === true && !before.on) return visitStep(rover, { on: true, pending: 0 }, tick, spinning, waiting, called)
  const pending = wanted === before.on ? 0 : before.pending + tick.dt
  const visitLatch = pending >= roverVisitTuning.settleSeconds ? { on: wanted, pending: 0 } : { on: before.on, pending }
  // Craft is only null when the latch is off; while it settles, Percy sits where it is.
  const settling = visitLatch.pending > 0
  if (settling && rover.visit) return { rover: { ...rover, visit: { ...rover.visit, moving: false } }, visitLatch }
  if (!rover.visit && !visitLatch.on) return { rover, visitLatch }
  const goal = visitLatch.on && craft ? craft : null
  const visit = stepVisit(rover.visit, roverPoseAt(rover.distance), goal, tick.dt)
  return { rover: visit === undefined ? withoutVisit(rover) : { ...rover, visit }, visitLatch }
}

/**
 * Percy's lab: finished analyses and samples from outside missions go to the store (lab.ts stepLab), then
 * the board is checked again with the award as the lead, so a result can open the next
 * mission ("New mission: …").
 */
function labStep(campaign: Campaign): Campaign {
  const after = stepLab(campaign)
  if (after === campaign) return campaign
  return refreshMissions(after, after.noticeId !== campaign.noticeId ? after.notice : '')
}

/**
 * Landing inside an arrive shot's circle completes it on the spot. A mission
 * whose last shot that was, with nothing left to send, pays at once.
 */
export function landAt(campaign: Campaign, x: number, z: number, onPad = false): Campaign {
  const hits = arrivalsAt(campaign.missions, missions, x, z, roverPose(campaign.rover), campaign.peakAgl, onPad)
  return recordNoFileSteps(campaign, hits)
}

/** Sitting at a listening stop with the rotors stopped: after toneTuning.listenSeconds the step is done. */
function listenStep(campaign: Campaign, tick: CampaignTick, spinning: boolean): Campaign {
  const hits =
    tick.grounded && tick.craft && !spinning
      ? arrivalsAt(campaign.missions, missions, tick.craft.x, tick.craft.z, roverPose(campaign.rover), 0, tick.onPad === true, true)
      : []
  if (hits.length === 0) return campaign.listened ? { ...campaign, listened: 0 } : campaign
  const listened = (campaign.listened ?? 0) + tick.dt
  if (listened < toneTuning.listenSeconds) return { ...campaign, listened }
  return recordNoFileSteps({ ...campaign, listened: 0 }, hits)
}

/** Condition steps (reach a height, charge, fit an upgrade) that hold now complete on the spot. */
export function meetChecks(campaign: Campaign, airborne: boolean, agl: number): Campaign {
  const hits = checksMet(campaign.missions, missions, {
    airborne,
    agl,
    batteryFraction: batteryFraction(campaign.batteryWh, powerFor(campaign)),
    owned: campaign.owned,
  })
  return recordNoFileSteps(campaign, hits)
}

/** Files a finished clip or survey like a picture, and records the steps that make none. */
function finishWork(campaign: Campaign, done: readonly { def: MissionDef; index: number }[]): Campaign {
  let next = campaign
  for (const item of done) {
    next = makesFile(item.def.shots[item.index])
      ? countShot(next, item.def, item.index, 0)
      : recordNoFileSteps({ ...next, focus: item.def.id }, [item])
  }
  return next
}

/** Steps with no file: record them; a mission whose last step that was, with nothing left to send, pays at once. */
function recordNoFileSteps(campaign: Campaign, hits: readonly { def: MissionDef; index: number }[]): Campaign {
  if (hits.length === 0) return campaign
  let states = campaign.missions
  let insight = campaign.insight
  let awardText = ''
  for (const { def, index } of hits) {
    const before = states.find((state) => state.id === def.id)
    if (!before) continue
    states = recordShot(states, def, index)
    const after = states.find((state) => state.id === def.id)
    if (after?.status !== 'captured' || campaign.outbound.some((item) => item.missionId === def.id)) continue
    if (!analysisBack(campaign, def)) continue
    insight += def.insight
    states = markComplete(states, def.id)
    awardText = completionText(def.title, def.insight)
  }
  const next = { ...campaign, missions: states, insight }
  // A landing that is only one step of a mission shows on the checklist; no update.
  return awardText ? refreshMissions(next, awardText) : next
}

export function waitSeconds(
  campaign: Campaign,
  seconds: number,
  roverDistance: number,
  onPad = false,
): Campaign {
  if (!Number.isFinite(seconds) || seconds <= 0) return campaign
  const insightBefore = campaign.insight
  const next = advanceWait(campaign, seconds, roverDistance, undefined, false, onPad)
  if (next.insight !== insightBefore) return next
  if (next.rover.stop !== campaign.rover.stop) {
    return say(next, `Waited ${formatDuration(seconds)}. ${next.notice}`)
  }
  return say(next, `Waited ${formatDuration(seconds)}.`)
}

export function waitUntilCharged(campaign: Campaign, roverDistance: number, onPad = false): Campaign {
  const power = powerFor(campaign)
  if (batteryFraction(campaign.batteryWh, power) >= campaignTuning.chargedFraction) {
    return campaign
  }
  const insightBefore = campaign.insight
  let current = campaign
  let elapsed = 0
  while (
    elapsed < campaignTuning.maxChargeSeconds &&
    batteryFraction(current.batteryWh, power) < campaignTuning.chargedFraction
  ) {
    const slice = Math.min(60, campaignTuning.maxChargeSeconds - elapsed)
    current = advanceWait(current, slice, roverDistance, undefined, false, onPad)
    elapsed += slice
  }
  if (current.insight !== insightBefore) return current
  return say(current, `Waited ${formatDuration(elapsed)}.`)
}

export function skipLink(campaign: Campaign, roverDistance: number): Campaign {
  const item = campaign.outbound[0]
  if (!item) return hint(campaign, 'Nothing to send.')
  const remaining = transferRemainingSeconds(item.transfer, roverDistance, radioFor(campaign))
  if (remaining == null) return hint(campaign, 'No link from here. Get closer to the rover.')
  if (remaining <= 0) return campaign
  return waitSeconds(campaign, remaining, roverDistance)
}

/**
 * Percy's arm blows the dust off the panel with a puff of compressed gas. The
 * scene plays the few seconds of arm motion first; this is the moment it ends.
 */
export function cleanPanel(campaign: Campaign): Campaign {
  if (campaign.panelDust <= 0) return hint(campaign, 'The panel is already clean.')
  return { ...campaign, panelDust: 0 }
}

/**
 * Playtest shortcut: finishes an open mission on the spot and pays it, as if the
 * rover already had every file. Its queued files are dropped.
 */
export function completeMissionNow(campaign: Campaign, id: string): Campaign {
  const def = missionById(missions, id)
  const state = campaign.missions.find((mission) => mission.id === id)
  if (!def || !state || !isOpen(state)) return campaign
  const next: Campaign = {
    ...campaign,
    analysed: def.sample && !campaign.analysed.includes(def.sample.id) ? [...campaign.analysed, def.sample.id] : campaign.analysed,
    store: def.sample && !campaign.analysed.includes(def.sample.id) && storeRoom(campaign) > 0 ? addUnits(campaign.store, def.sample.material) : campaign.store,
    carried: campaign.carried.filter((item) => item.missionId !== id),
    analyses: campaign.analyses.filter((item) => item.missionId !== id),
    insight: campaign.insight + def.insight,
    missions: campaign.missions.map((mission) =>
      mission.id === id ? { ...mission, status: 'complete', taken: def.shots.map((_, index) => index) } : mission,
    ),
    files: campaign.files.filter((file) => file.missionId !== id),
    outbound: campaign.outbound.filter((item) => item.missionId !== id),
    focus: campaign.focus === id ? null : campaign.focus,
  }
  return tellStory(campaign, refreshMissions(next, `${def.title} complete (playtest). Insight +${def.insight}.`))
}

/**
 * What a sleep waits for; each ends once met. `install` is Percy's arm fitting an
 * upgrade: Percy stays put and the upgrade goes on when it ends. The sleep prompt
 * (src/game/sleep.ts) says when each is worth offering.
 */
export type SleepGoal = 'charge' | 'send' | 'parked' | 'analysis' | 'sunrise' | 'dark' | 'crossing' | 'install'

/** A sleep under way. The scene plays it forward a slice per frame so the world can be seen moving. */
export type SleepRun = {
  goal: SleepGoal
  /** Game seconds the sleep may cover. */
  seconds: number
  /** Game seconds slept so far. */
  elapsed: number
  /** Real seconds played so far, for the ease in and out (state/campaign.ts). */
  played?: number
  /** Taken before the sleep, to tell what it changed. */
  insight: number
  noticeId: number
  roverStop: number
  /** Analyses running when the sleep began: an analysis sleep ends when one returns. */
  analyses?: number
  /** Percy as it was when the sleep began: a parked sleep ends when roverParkedSince says so. */
  rover?: RoverState
  /** For an install: the upgrade being fitted. */
  upgradeId?: string
  /**
   * For an install: game seconds the arm has been on its way to Ginny. The fitting
   * (`elapsed`) only starts once the scene says it is there and drops this, or after
   * campaignTuning.installReachSeconds. Left out, the fitting starts at once.
   */
  reaching?: number
  /** For an install: a program sent over the radio. Percy drives on, its arm folded. */
  software?: boolean
  /** For an install: the arm is repairing the legs instead. */
  repair?: boolean
}

/**
 * Percy's arm fitting `id`, already paid for (beginInstall), or its radio sending it if
 * it is software. Runs like a sleep but at the normal clock, for
 * campaignTuning.installSeconds (uploadSeconds) of real time; wakeFromSleep puts it on.
 */
export function planInstall(campaign: Campaign, id: string): SleepRun | null {
  const def = upgradeById(id)
  if (!def) return null
  return {
    goal: 'install',
    seconds: (def.software ? campaignTuning.uploadSeconds : campaignTuning.installSeconds) * timeTuning.clockRate,
    elapsed: 0,
    ...(def.software ? { software: true } : {}),
    insight: campaign.insight,
    noticeId: campaign.noticeId,
    roverStop: campaign.rover.stop,
    upgradeId: id,
  }
}

/** Game seconds of every queued file left to send from `distance`, or null when the link is out. */
export function sendRemainingSeconds(campaign: Campaign, distance: number): number | null {
  const radio = radioFor(campaign)
  let total = 0
  for (const item of campaign.outbound) {
    const remaining = transferRemainingSeconds(item.transfer, distance, radio)
    if (remaining == null) return null
    total += remaining
  }
  return total
}

/** Game seconds from `now` to the sleep-until-morning wake-up: just before Percy's drive window opens. */
export function sunriseWakeSeconds(now: number): number {
  const wake = (roverTuning.driveStartHour - campaignTuning.morningLeadHours) * marsHourSeconds(timeTuning)
  const sol = timeTuning.solSeconds
  const wait = (((wake - now) % sol) + sol) % sol
  return wait > 1 ? wait : wait + sol
}

/** Game seconds from `now` until just after the sun is down, or null when it already is. */
export function darkWakeSeconds(now: number): number | null {
  const dark = (wait: number) => sunAt(addSeconds(now, wait), timeTuning).elevation <= 0
  if (dark(0)) return null
  const step = 60
  for (let wait = step; wait < timeTuning.solSeconds; wait += step) if (dark(wait)) return wait + campaignTuning.afterDarkSeconds
  return null
}

/**
 * How long a sleep toward `goal` should run from here, or null when there is
 * nothing to wait for. Percy keeps driving while Ginny sleeps, so the send and
 * charge times are estimates; the sleep itself re-checks the goal as it goes.
 */
export function planSleep(campaign: Campaign, goal: SleepGoal, roverDistance: number, onPad = false): SleepRun | null {
  // Nobody sleeps through a storm.
  if (pressingStorm(campaign)) return null
  let length: number | null = null
  if (goal === 'charge') {
    if (batteryFraction(campaign.batteryWh, powerFor(campaign)) < campaignTuning.chargedFraction) {
      // A little over, so frame-sized steps do not run out of time a hair short of full.
      length = waitUntilCharged(campaign, roverDistance, onPad).absSeconds - campaign.absSeconds + 120
    }
  } else if (goal === 'sunrise') {
    length = sunriseWakeSeconds(campaign.absSeconds)
  } else if (goal === 'dark') {
    // Waiting for the meteorite it has to get darker still: the sleep ends as it lights up.
    const wait = waitForDark(campaign)
    length = wait != null ? wait + campaignTuning.afterDarkSeconds : darkWakeSeconds(campaign.absSeconds)
  } else if (goal === 'crossing') {
    length = crossingWakeSeconds(campaign)
  } else if (goal === 'send') {
    const remaining = campaign.outbound.length > 0 ? sendRemainingSeconds(campaign, roverDistance) : null
    // A second over, so float error does not leave the last byte for the next frame.
    length = remaining == null ? null : Math.min(remaining + 1, campaignTuning.maxWaitSeconds)
  } else if (goal === 'analysis') {
    const eta = analysisEtaSeconds(campaign)
    length = eta == null ? null : eta + 1
  } else {
    const eta = roverParkEtaSeconds(campaign)
    length = eta == null ? null : eta + 1
  }
  if (length == null || !(length > 0)) return null
  return {
    goal,
    seconds: length,
    elapsed: 0,
    insight: campaign.insight,
    noticeId: campaign.noticeId,
    roverStop: campaign.rover.stop,
    analyses: campaign.analyses.length,
    rover: { ...campaign.rover },
  }
}

/**
 * Sleeps up to `slice` more game seconds of `run`, with the radio path as it is
 * now. `done` once the time is up or the goal is met (or, sending, the link is lost).
 * `onPad`: asleep on Percy's deck pad, where its pad charger reaches her. `pace`: during
 * an install, Percy's drive speed as a share of full, while it eases to a stop for the
 * arm; left out, it stands still for the arm and drives on through an upload.
 */
export function sleepStep(
  campaign: Campaign,
  run: SleepRun,
  slice: number,
  roverDistance: number,
  craft?: CraftNearRover,
  onPad = false,
  pace: number = run.goal === 'install' && !run.software ? 0 : 1,
): { campaign: Campaign; run: SleepRun; done: boolean } {
  if (run.reaching != null) {
    // The arm is still on its way: the clock runs on, the fitting has not begun.
    const reach = Math.max(0, slice)
    const reaching = run.reaching + reach
    const late = reaching >= campaignTuning.installReachSeconds * timeTuning.clockRate
    const moved = reach > 0 ? advanceWait(campaign, reach, roverDistance, craft, pace <= 0, onPad, false, pace) : campaign
    return { campaign: moved, run: { ...run, reaching: late ? undefined : reaching }, done: false }
  }
  const step = Math.max(0, Math.min(slice, run.seconds - run.elapsed))
  // Percy stands still while its arm is busy with Ginny. With holdForGinny it also waits while
  // she charges from it; on the pad it drives on with her aboard.
  const hold = pace <= 0 || (roverVisitTuning.holdForGinny && chargingFromPercy(campaign, onPad))
  // Fitting a part, the arm has no hand free for a sample.
  const sleeping = run.goal !== 'install'
  let next = campaign
  let left = step
  let woken = false
  // Phobos crossing the sun ends any sleep in time to film it, and so does the picture of Earth, which opens as Earth comes out. Played in long steps, a sleep still
  // stops where the mission could open and where she has to wake.
  while (left > 0 && !woken) {
    const part = sleeping ? Math.min(left, sleepReach(next), earthSleepReach(next)) : left
    if (part > 0) next = advanceWait(next, part, roverDistance, craft, hold, onPad, sleeping, pace)
    left -= part
    // An urgent mission wakes Ginny: a fleeting event would be over by the morning. So does the meteorite, in time to see it fall.
    woken = sleeping && (urgentMissions(next).length > urgentMissions(campaign).length || crossingWakeSeconds(next) === 0 || (meteoriteFalling(next) && !campaign.meteorite))
  }
  const elapsed = run.elapsed + step - left
  // So does a storm warning: nobody sleeps through one.
  const warned = run.goal !== 'install' && pressingStorm(campaign) == null && pressingStorm(next) != null
  const done = elapsed >= run.seconds - 1e-6 || sleepGoalMet(next, run, roverDistance) || woken || warned
  return { campaign: next, run: { ...run, elapsed }, done }
}

function sleepGoalMet(campaign: Campaign, run: SleepRun, roverDistance: number): boolean {
  if (run.goal === 'charge') {
    return batteryFraction(campaign.batteryWh, powerFor(campaign)) >= campaignTuning.chargedFraction
  }
  if (run.goal === 'send') {
    return campaign.outbound.length === 0 || sendRemainingSeconds(campaign, roverDistance) == null
  }
  if (run.goal === 'parked') {
    const start = run.rover ?? campaign.rover
    // A timed hold out on the leg is a stop too: Percy waits there for the mission.
    const stopAt = roverDrivePlan(campaign.rover, campaign.missions, campaign.absSeconds).stopAt
    if (stopAt != null && campaign.rover.distance >= stopAt - 1e-3 && campaign.rover.distance > start.distance + 1e-3) return true
    return roverParkedSince(start, campaign.rover, campaign.absSeconds)
  }
  if (run.goal === 'analysis') return campaign.analyses.length < (run.analyses ?? 0)
  return false
}

/** The line on waking: an award stands on its own; otherwise how long, and anything that went wrong. */
export function wakeFromSleep(campaign: Campaign, run: SleepRun, roverDistance: number): Campaign {
  if (run.goal === 'install' && run.upgradeId) {
    const fitted = finishInstall(campaign, run.upgradeId)
    const lesson = howToUse(run.upgradeId)
    return lesson ? say(fitted, lesson) : fitted
  }
  if (campaign.insight !== run.insight) return campaign
  // The clock already shows how long it was. Only say what needs doing or what happened.
  if (campaign.outbound.length > 0 && sendRemainingSeconds(campaign, roverDistance) == null) {
    return say(campaign, 'No link to the rover from here. Fly closer to send.')
  }
  if (crossingWakeSeconds(campaign) === 0) return say(campaign, 'Phobos is about to cross the sun.')
  if (campaign.noticeId !== run.noticeId && campaign.notice) return campaign
  return { ...campaign, notice: '' }
}

function advanceWait(
  campaign: Campaign,
  seconds: number,
  roverDistance: number,
  craft?: CraftNearRover,
  holdRover = false,
  onPad = false,
  collect = true,
  pace = 1,
): Campaign {
  // Waiting on the pad, Percy takes a carried sample at once, then the analysis can run. The live
  // game offers no sleep until the arm has collected it (sleep.ts), so nobody sees this one skipped.
  if (collect) campaign = autoHandOver(campaign, onPad, true)
  const batteryWh = chargeAcross(
    campaign.batteryWh,
    seconds,
    (offset) => {
      const at = addSeconds(campaign.absSeconds, offset)
      return sunlight(at) * stormSunlight(stormAt(campaign.storms, at))
    },
    campaignTuning.weather,
    panelFactor(campaign.panelDust),
    powerFor(campaign),
    undefined,
    (offset) =>
      heatingWatts(campaign.owned, addSeconds(campaign.absSeconds, offset), craft ?? null) -
      (onPad ? percyChargeWatts(true, campaign.owned) : 0),
  )
  const absSeconds = addSeconds(campaign.absSeconds, seconds)
  // Asleep on Percy's pad, its pad charger is plugged in for as long as the pack takes in power.
  const needsCharge = batteryFraction(batteryWh, powerFor(campaign)) < campaignTuning.chargedFraction
  const chargeLink = onPad && needsCharge ? campaignTuning.chargeLinkSeconds : 0
  const panelDust = stormedPanel(campaign.panelDust, campaign, seconds, craft)
  // Percy waits a storm out.
  if (currentStorm(campaign)?.phase === 'overhead') holdRover = true
  // Step in two so an analysis that returns part way through can pay before the rest.
  const rested = labStep(advanceOutbound({ ...campaign, batteryWh, absSeconds, panelDust, chargeLink, landed: true }, seconds, roverDistance))
  const next = stepMeteorite(stepEarth(stepPhobos(dustCameras(stepWeather(rested, 0, campaign), rested))), campaign, craft)
  // Asleep and not held, Percy is back on its route at once: no drive back to see.
  const onRoute =
    holdRover || !next.rover.visit
      ? next
      : { ...next, rover: withoutVisit(next.rover), visitLatch: { on: false, pending: 0 } }
  // Riding on its pad she is never in its way.
  const moved = tellStory(campaign, advanceRover(onRoute, campaign.absSeconds, seconds, onPad ? undefined : craft, holdRover, pace))
  // Gear out for the night has seen it through, awake or asleep.
  return departureNews(campaign, finishWork(moved, stepNights(moved)))
}

/**
 * Rolls Percy over [start, start + dt]. It leaves when the current mission no
 * longer needs it at this hold, paces by how far it is from that place, and in
 * real time stops short of Ginny on the track. Reaching a stop re-checks the
 * board, since missions are still tied to stops.
 */
function advanceRover(
  campaign: Campaign,
  start: number,
  dt: number,
  craft?: CraftNearRover,
  hold = false,
  pace = 1,
  filmed = false,
): Campaign {
  if (hold || !(pace > 0)) return campaign
  // A span that runs into the stop's departure sol drives only from the start of that sol.
  const opens = departureOpensAt(campaign.rover.stop)
  const from = opens != null && start < opens && start + dt > opens ? opens : start
  const span = start + dt - from
  const plan = roverDrivePlan(campaign.rover, campaign.missions, from, roverRoute, filmed)
  const canDepart = plan.canDepart
  // Asleep, one frame can be tens of metres of driving: look at least that far for her.
  const reach = (span * roverPaceTuning.timedMaxSpeed) / timeTuning.clockRate
  const limit = craft ? yieldLimit(campaign.rover, craft, roverRoute, roverTuning, reach) : Number.POSITIVE_INFINITY
  const scaled = pace < 1 ? { ...plan, speed: plan.speed * pace, speedScale: pace } : plan
  const tuning = pace < 1 ? { ...roverTuning, speed: roverTuning.speed * pace } : roverTuning
  const { rover, events } = stepRover(campaign.rover, span, from, canDepart, limit, roverRoute, tuning, undefined, scaled)
  if (rover === campaign.rover) return campaign
  const found = events.flatMap((event) => (event.kind === 'find' && !campaign.finds.includes(event.id) ? [event.id] : []))
  // Keep every find in the log. Urgent finds also appear in flight.
  const findMessages: TeamMessage[] = found.flatMap((id) => {
    if (fleetingFinds.has(id)) return []
    const text = findById(id)?.text
    return text && !campaign.messages.some((item) => item.id === `find-${id}`)
      ? [{ id: `find-${id}`, text, at: campaign.absSeconds, read: false }]
      : []
  })
  // Some finds are materials Percy keeps for the workshop: straight into its store, if it has room.
  let store = campaign.store
  const left: string[] = []
  for (const id of found) {
    const material = findById(id)?.material
    if (!material || scienceOnly(material)) continue
    if (storeRoom({ ...campaign, store }) > 0) store = addUnits(store, material)
    else left.push(materialName(material).toLowerCase())
  }
  const found0: Campaign =
    found.length > 0
      ? {
          ...campaign,
          finds: [...campaign.finds, ...found],
          messages: [...campaign.messages, ...findMessages],
          store,
        }
      : campaign
  const base = left.length > 0 ? hint(found0, `Store full. Percy left ${left.join(' and ')} behind.`) : found0
  // Where Percy is and what it is doing shows on the board and the HUD; only being in its way is said.
  const yielded = events.some((event) => event.kind === 'yield')
  const moved = yielded ? say({ ...base, rover }, roverEventNotice({ kind: 'yield' })) : { ...base, rover }
  if (rover.stop === campaign.rover.stop && found.length === 0) return moved
  const refreshed = refreshMissions(moved)
  if (rover.stop === campaign.rover.stop) return refreshed
  // Reaching a stop opens its missions: say where Percy is.
  return say(refreshed, `Percy has reached ${roverStopName(rover.stop)}.`, 'log')
}

/**
 * The link carries one file at a time, oldest first. A mission completes and
 * pays when its last file lands. Also re-checks what the board can offer.
 */
function advanceOutbound(campaign: Campaign, dt: number, distance: number): Campaign {
  if (dt <= 0) return campaign
  if (campaign.outbound.length === 0) return refreshMissions(campaign)
  const radio = radioFor(campaign)
  let insight = campaign.insight
  let missionStates = campaign.missions
  let files = campaign.files
  const outbound: Outbound[] = []
  let awardText = ''
  let left = dt
  const delivered = new Map<string, Outbound>()
  for (const item of campaign.outbound) {
    if (left <= 0) {
      outbound.push(item)
      continue
    }
    const needed = transferRemainingSeconds(item.transfer, distance, radio)
    if (needed == null) {
      left = 0
      outbound.push(item)
      continue
    }
    const step = Math.min(left, needed)
    left -= step
    const transfer =
      step >= needed
        ? { ...item.transfer, bytesSent: item.transfer.bytesTotal }
        : stepTransfer(item.transfer, step, distance, radio)
    if (!transferDone(transfer)) {
      outbound.push({ ...item, transfer })
      continue
    }
    files = files.filter((file) => file.id !== item.fileId)
    delivered.set(item.missionId, item)
  }
  for (const [missionId, item] of delivered) {
    const state = missionStates.find((mission) => mission.id === missionId)
    if (state?.status !== 'captured' || outbound.some((other) => other.missionId === missionId)) continue
    const def = missionById(missions, missionId)
    if (def && !analysisBack(campaign, def)) continue
    insight += item.baseInsight
    missionStates = markComplete(missionStates, missionId)
    awardText = completionText(def?.title ?? 'Mission', item.baseInsight)
  }
  return refreshMissions({ ...campaign, insight, missions: missionStates, files, outbound }, awardText)
}

function withoutVisit(rover: RoverState): RoverState {
  const { visit: _gone, ...rest } = rover
  return rest
}

/**
 * Ginny near enough that Percy waits for her and comes over (roverVisitTuning.radius):
 * a little past arm's reach, so a near miss still gets it. Never with holdForGinny off.
 */
export function nearPercy(roverDistance: number): boolean {
  return roverVisitTuning.holdForGinny && roverDistance <= roverVisitTuning.radius
}

/** Parked on Percy's pad with a pack that is not yet full: Percy is charging her. */
export function chargingFromPercy(
  campaign: Pick<Campaign, 'batteryWh' | 'owned'>,
  onPad: boolean,
): boolean {
  return onPad && batteryFraction(campaign.batteryWh, powerFor(campaign)) < campaignTuning.chargedFraction
}

/**
 * With holdForGinny, Percy stops for Ginny landed near it (nearPercy) and watches her.
 * It waits while she uses it or charges from it, and for besideWaitSeconds when she is
 * not, before or after; then it drives on or goes back to its rock.
 */
export function waitingForGinny(
  campaign: Pick<Campaign, 'besideIdle'>,
  roverDistance: number,
  grounded: boolean,
): boolean {
  return grounded && nearPercy(roverDistance) && (campaign.besideIdle ?? 0) < campaignTuning.besideWaitSeconds
}

/** Percy's pad charger is plugged into Ginny: its power flows (see chargeLinkSeconds). */
export function chargeLinked(campaign: Pick<Campaign, 'chargeLink'>): boolean {
  return (campaign.chargeLink ?? 0) >= campaignTuning.chargeLinkSeconds
}

/** How far Percy's pad charger is through reaching for Ginny, 0 stowed .. 1 plugged in. */
export function chargeLinkProgress(campaign: Pick<Campaign, 'chargeLink'>): number {
  return Math.min(1, Math.max(0, (campaign.chargeLink ?? 0) / campaignTuning.chargeLinkSeconds))
}

/** Watts Percy's RTG gives Ginny parked on its pad, rotors stopped; 0 anywhere else. */
export function percyChargeWatts(onPad: boolean, owned: readonly string[] = []): number {
  return onPad ? percyChargeFor(owned) : 0
}

/** The dust storm in sight now, or null: coming, overhead, or moving off in the distance. */
export function currentStorm(campaign: Pick<Campaign, 'storms' | 'absSeconds'>): Storm | null {
  return stormAt(campaign.storms, campaign.absSeconds)
}

/** The dust storm Ginny is warned of or in: the one that keeps her down. Null while it is only seen in the distance, coming or going. */
export function pressingStorm(campaign: Pick<Campaign, 'storms' | 'absSeconds'>): Storm | null {
  return pressing(currentStorm(campaign))
}

/** The panel after `gameSeconds` from the campaign's clock: a storm overhead coats it, less behind shelter. */
function stormedPanel(dust: number, campaign: Campaign, gameSeconds: number, craft?: CraftNearRover): number {
  const storm = pressingStorm(campaign)
  if (!storm) return dust
  const guard = dustConfigFor(campaign.owned).perSecond / dustTuning.perSecond
  const seconds = Math.min(gameSeconds, storm.gameSecondsLeft) / timeTuning.clockRate
  return stormDust(dust, storm, seconds, craft?.shelter, guard)
}

/** Said as a gusty spell begins, and as a storm shows on the horizon: which it is, the player finds out. */
const windReport = "We're getting reports of higher wind activity."

/**
 * The weather `realSeconds` of waking play on (0 asleep, when no storms come up and no gusts are
 * told of). News of it goes after any notice newer than the campaign `before` the step, so an award is not lost.
 */
function stepWeather(campaign: Campaign, realSeconds: number, before: Campaign): Campaign {
  const storms = stepStorms(campaign.storms, {
    dt: realSeconds,
    absSeconds: campaign.absSeconds,
    stop: campaign.rover.stop,
    clear: urgentMissions(campaign).every((item) => item.def.urgent === 'lasting') && !meteoriteFalling(campaign) && !openMissions(campaign.missions, missions).some((item) => item.def.ending),
  })
  const next = storms === campaign.storms ? campaign : { ...campaign, storms }
  const lead = campaign.noticeId !== before.noticeId && campaign.notice ? `${campaign.notice} ` : ''
  if (storms?.at != null && campaign.storms?.at == null) return say(next, `${lead}${windReport}`)
  // The storm card on screen says it all as it comes (src/scene/StormCard.tsx); the log keeps the record.
  const warned = pressingStorm(before) == null ? pressingStorm(next) : null
  if (warned) {
    return say(next, `${lead}Dust storm approaching from the ${compassPoint(warned.fromDeg)}.`, lead && !campaign.logOnly ? 'alert' : 'log')
  }
  // The wait for the next one is drawn as the air clears.
  if (storms?.wait != null && campaign.storms?.at != null && campaign.storms.wait == null) return say(next, `${lead}The dust storm has passed.`)
  const spell = realSeconds > 0 ? gustySpell(next.absSeconds) : null
  if (!spell || spell.i === next.gustsTold || spell.left < gustTuning.tellSeconds) return next
  const told = { ...next, gustsTold: spell.i }
  // Round a storm the player already knows.
  return currentStorm(next) ? told : say(told, `${lead}${windReport}`)
}

/**
 * Phobos crossing the sun: the mission opens some minutes before one, by the same rule as any
 * fleeting event (landed, between missions), and after a missed one it waits for another.
 */
function stepPhobos(campaign: Campaign): Campaign {
  const again = forgetMissed(campaign, phobosSunTuning)
  if (again !== campaign) return say(again, 'Phobos has crossed the sun. It will cross again in a few sols.')
  if (!crossingDue(campaign)) return campaign
  const opened = refreshMissions({ ...campaign, finds: [...campaign.finds, phobosSunTuning.find] })
  // Not between missions yet: the find waits too, or it would open for a crossing already over.
  return opened.missions.find((state) => state.id === phobosSunTuning.mission)?.status === 'available' ? opened : campaign
}

/**
 * Earth in the evening sky: the mission opens as Earth comes out, once Ginny is down, and after a
 * missed evening it waits for the next.
 */
function stepEarth(campaign: Campaign): Campaign {
  const again = forgetMissed(campaign, earthPhotoTuning)
  if (again !== campaign) return say(again, 'Earth has set. It will be up again tomorrow evening.')
  if (!earthDue(campaign)) return campaign
  const opened = refreshMissions({ ...campaign, finds: [...campaign.finds, earthPhotoTuning.find] })
  // In the air the find waits too, or it could open for an evening already over.
  const open = opened.missions.find((state) => state.id === earthPhotoTuning.mission)?.status === 'available'
  // Its card comes to the front: there are only minutes to take the picture.
  return open ? { ...opened, focus: earthPhotoTuning.mission } : campaign
}

/**
 * The meteorite: on a dark night with Ginny parked between missions it is on its way, the player
 * is told as it lights up, and once it is down its find opens the mission.
 */
function stepMeteorite(campaign: Campaign, before: Campaign, craft?: CraftNearRover): Campaign {
  if (meteoriteDue(campaign, craft)) return dropMeteorite(campaign)
  if (!meteoriteFalling(campaign)) return campaign
  if (lightsUp(sinceImpact(before), sinceImpact(campaign))) return say(campaign, fireballNotice(craft ?? roverPose(campaign.rover)))
  if (!meteoriteDown(campaign)) return campaign
  const { find } = meteoriteTuning
  const text = findById(find)?.text
  return refreshMissions({
    ...campaign,
    finds: [...campaign.finds, find],
    messages: text ? [...campaign.messages, { id: `find-${find}`, text, at: campaign.absSeconds, read: false }] : campaign.messages,
  })
}

/** Sandbox: the meteorite comes down now, day or night. */
export function callMeteorite(campaign: Campaign): Campaign {
  if (campaign.meteorite || campaign.finds.includes(meteoriteTuning.find)) return campaign
  return dropMeteorite(campaign)
}

/** Sandbox: a dust storm comes up now. */
export function callStorm(campaign: Campaign): Campaign {
  if (currentStorm(campaign)) return campaign
  return say({ ...campaign, storms: beginStorm(campaign.storms, campaign.absSeconds) }, windReport)
}

function sunlight(absSeconds: number): number {
  return sunFactor(sunAt(absSeconds, timeTuning).elevation)
}

function say(campaign: Campaign, notice: string, delivery: 'alert' | 'log' = 'alert'): Campaign {
  return { ...campaign, notice, noticeId: campaign.noticeId + 1, logOnly: delivery === 'log' }
}

/** A short answer to a key press: shown for a moment, never logged. */
export function hint(campaign: Campaign, text: string): Campaign {
  return { ...campaign, hint: text, hintId: campaign.hintId + 1 }
}

/**
 * Files the update `after` carries into its log when it is new since `before`.
 * Every path that changes the campaign goes through the store, which calls this,
 * so nothing said is lost however briefly it was the notice.
 */
export function logNotice(before: Campaign, after: Campaign): Campaign {
  if (after === before || after.noticeId === before.noticeId || !after.notice) return after
  const last = after.log[after.log.length - 1]
  // The same line again (a second press, a repeated warning) is one update, not two.
  if (last && !last.read && last.text === after.notice) return after
  const id = (last?.id ?? 0) + 1
  const log = [...after.log, { id, text: after.notice, at: after.absSeconds, read: after.logOnly === true }]
  return { ...after, log: log.length > logLimit ? log.slice(log.length - logLimit) : log }
}

/**
 * Files an update naming the upgrades the workshop offers since `before`, whatever
 * opened them: a new material, a finished mission or a fitted part. The store calls it
 * after logNotice, so it follows the news of what happened. When a mission's debrief
 * shows them it goes to the log only.
 */
export function logOffers(before: Campaign, after: Campaign): Campaign {
  const news = offerNews(before, after)
  if (!news) return after
  const inDebrief = after.debriefs.some((item) => item.upgrades != null && !before.debriefs.includes(item))
  return logNotice(after, say(after, news, inDebrief ? 'log' : 'alert'))
}

/** Dismisses update `id`, or every unread one when id is 'all'. */
export function readLog(campaign: Campaign, id: number | 'all'): Campaign {
  if (!campaign.log.some((item) => !item.read && (id === 'all' || item.id === id))) return campaign
  return { ...campaign, log: campaign.log.map((item) => (item.read || (id !== 'all' && item.id !== id) ? item : { ...item, read: true })) }
}

