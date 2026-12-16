/**
 * The sol, the battery, the link, and the test flight, as one plain state.
 * The scene ticks it; visiting the rover is what copies it into the save.
 */

import { campaignTuning } from '../config/campaign.ts'
import { radioTuning, type RadioConfig } from '../config/radio.ts'
import { roverTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { rotorsTurning } from './flight.ts'
import { panelFactor, stepDust } from './dust.ts'
import { heatingWatts } from './cold.ts'
import { findById } from './finds.ts'
import { insightOnDelivery } from './insight.ts'
import { analysisBack, analysisEtaSeconds, freeSlots, handOver, stepLab, takeSample, type Analysis, type CarriedSample } from './lab.ts'
import { messagesFor, type StoryEvent, type TeamMessage } from './story.ts'
import {
  arrivalsAt,
  focusedMission,
  initialMissions,
  isOpen,
  judgeMissionShot,
  markComplete,
  missionById,
  missions,
  normalizeMissions,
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
  roverPose,
  roverEventNotice,
  roverParkEtaSeconds,
  roverParkedSince,
  roverRoute,
  stepRover,
  yieldLimit,
  type CraftNearRover,
  type RoverState,
} from './rover.ts'
import { addSeconds, clockAt, secondsToSunrise, startSeconds, sunAt, sunFactor } from './time.ts'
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
  newlyOffered,
  powerConfigFor,
  powerFor,
  radioFor,
  shotRadiusScaleFor,
  toolsFor,
  upgradeById,
} from './upgrades.ts'

export type { Analysis, CarriedSample } from './lab.ts'
export type { TeamMessage } from './story.ts'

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
  bonusInsight: number
  targetSol: number
}

/** Where the craft restarts after a crash: the last landing beside the rover. */
export type CraftSpawn = { x: number; z: number; yaw: number }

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
  /** Null means the pad. */
  spawn: CraftSpawn | null
  /** Samples in Ginny's sample box, waiting for the hand-over at Percy's arm. */
  carried: CarriedSample[]
  /** Samples in Percy's lab. */
  analyses: Analysis[]
  /** Analysed sample ids in Percy's store: materials for upgrades. Never used up. */
  materials: string[]
  /** Percy's finds so far (src/content/finds.json ids). They can open missions. */
  finds: string[]
  /** Messages from the science team, oldest first. */
  messages: TeamMessage[]
  /** The landing light is switched on. Only does anything with the Landing light fitted. */
  lightOn: boolean
  /** The mission the board shows and the shutter tries first. Not saved. */
  focus: string | null
  notice: string
  /** Bumps whenever notice changes, so the HUD can time the line out. */
  noticeId: number
}

export type CampaignTick = {
  dt: number
  drawWatts: number
  /** Metres from the helicopter to the rover, used as the radio path. */
  roverDistance: number
  /** Height above ground, m. With rotorSpeed, drives panel dust; both default to no dust. */
  agl?: number
  /** 0 stopped … 1 full. */
  rotorSpeed?: number
  /** Where Ginny is, so the rover stops short of it. Omitted, the rover ignores it. */
  craft?: CraftNearRover
  /** In the air: the radio link to the rover only works on the ground, so sending pauses. */
  airborne?: boolean
  /** Parked on the ground, not crashed. With craft, a landing can complete an arrive shot. */
  grounded?: boolean
  /** Keep the rover where it is: the workshop is open or its arm is busy with Ginny. */
  holdRover?: boolean
  /** Share of full drive speed this tick, 0..1, while Percy eases off the mark. Default full. */
  roverPace?: number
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
    spawn: null,
    carried: [],
    analyses: [],
    materials: [],
    finds: [],
    messages: [],
    lightOn: false,
    focus: null,
    notice: '',
    noticeId: 0,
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
  spawn?: CraftSpawn | null
  carried?: CarriedSample[]
  analyses?: Analysis[]
  materials?: string[]
  finds?: string[]
  messages?: TeamMessage[]
  lightOn?: boolean
}): Campaign {
  return {
    absSeconds: saved.absSeconds,
    batteryWh: saved.batteryWh,
    insight: saved.insight,
    missions: refreshAvailability(
      normalizeMissions(saved.missions, missions),
      missions,
      saved.rover?.stop ?? initialRover().stop,
      saved.owned ?? [],
      saved.absSeconds,
      saved.finds ?? [],
    ).states,
    files: saved.files.map((file) => ({ ...file })),
    outbound: saved.outbound.map((item) => ({
      ...item,
      transfer: { ...item.transfer },
    })),
    rover: saved.rover ? { ...saved.rover } : initialRover(),
    owned: saved.owned ? [...saved.owned] : [],
    panelDust: saved.panelDust ?? 0,
    spawn: saved.spawn ? { ...saved.spawn } : null,
    carried: (saved.carried ?? []).map((item) => ({ ...item })),
    analyses: (saved.analyses ?? []).map((item) => ({ ...item })),
    materials: [...(saved.materials ?? [])],
    finds: [...(saved.finds ?? [])],
    messages: (saved.messages ?? []).map((item) => ({ ...item })),
    lightOn: saved.lightOn ?? false,
    focus: null,
    notice: '',
    noticeId: 0,
  }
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
    materials: [...campaign.materials],
    finds: [...campaign.finds],
    messages: campaign.messages.map((item) => ({ ...item })),
  }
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

/** The sol by which the last file must arrive for the bonus. */
export function bonusTargetSol(def: MissionDef, state: MissionState, now: number): number {
  return clockAt(state.availableAt ?? now, timeTuning).sol + def.bonusSols
}

/** Shows mission `id` on the board. Switching is free and keeps every mission's pictures. */
export function focusMission(campaign: Campaign, id: string): Campaign {
  if (campaign.focus === id) return campaign
  if (!openMissions(campaign.missions, missions).some((item) => item.def.id === id)) return campaign
  return { ...campaign, focus: id }
}

/** What the shutter says when a picture counts for nothing on the board. */
export const photoSavedNotice = 'Photo saved to the gallery.'

/**
 * The shutter. Any picture can be taken at any time; the scene keeps every one
 * in the gallery. It counts for the focused mission first, then any other one on
 * the board, wherever it fits; a counted shot is stored and starts sending to the
 * rover at once. A picture that fits nothing is just a picture: no warning.
 */
export function takePhoto(campaign: Campaign, shutter: ShutterContext): Campaign {
  const ctx = equipContext(campaign, shutter)
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  const hit = shutterHit(campaign, shutter)
  if (!hit) {
    // Say why it missed the mission on the board, when that mission wants something in particular.
    const verdict = focused ? judgeMissionShot(focused.def, focused.state, ctx) : null
    const picky = focused?.def.shots.some(
      (shot) => shot.site || shot.frame || shot.roverWorking || shot.sample || shot.instrument || shot.night || shot.light,
    )
    if (focused && verdict && !verdict.ok && picky) {
      // A sample or reading that cannot be taken: say why, without talking about pictures.
      if (wantsReading(campaign)) return say(campaign, `${focused.def.title}: ${verdict.message}`)
      return say(campaign, `${photoSavedNotice} Not for ${focused.def.title}: ${verdict.message}`)
    }
    return say(campaign, photoSavedNotice)
  }

  const { def, state, index } = hit
  const shot = def.shots[index]
  if (shot.sample) {
    const count = def.shots.length
    const progress = count > 1 ? ` ${state.taken.length + 1} of ${count}.` : ''
    const tool = shot.sample === 'drill' ? 'Drilled' : 'Scooped'
    const room = freeSlots(campaign) - 1
    const more = room > 0 ? ` Room for ${room} more.` : ''
    return say(
      { ...takeSample(campaign, def, index), focus: def.id },
      `${tool} a sample: ${def.sample?.name ?? 'sample'}.${progress}${more} Hand it to Percy: land beside the rover and stop the rotors.`,
    )
  }
  const file: StoredFile = {
    id: `${shot.instrument ? 'reading' : 'photo'}-${def.id}-${index}`,
    missionId: def.id,
    bytes: shot.bytes,
    agl: ctx.agl,
  }
  const outbound: Outbound = {
    fileId: file.id,
    missionId: def.id,
    transfer: beginTransfer(shot.bytes),
    baseInsight: def.insight,
    bonusInsight: def.bonusInsight,
    targetSol: bonusTargetSol(def, state, campaign.absSeconds),
  }
  const count = def.shots.length
  const where = shot.landed ? 'on the ground' : `at ${ctx.agl.toFixed(1)} m`
  const progress = count > 1 ? ` ${state.taken.length + 1} of ${count}.` : ''
  const forOther = def.id === focused?.def.id ? '' : ` For ${def.title}.`
  const reading = shot.instrument ? (shot.instrument === 'radar' ? 'Radar pass' : 'Spectrometer reading') : 'Image'
  return say(
    {
      ...campaign,
      focus: def.id,
      missions: recordShot(campaign.missions, def, index),
      files: [...campaign.files, file],
      outbound: [...campaign.outbound, outbound],
    },
    `${reading} stored ${where}.${forOther}${progress} Sending to the rover.`,
  )
}

/**
 * The focused mission's next shots are all samples or instrument readings, not
 * pictures: P works for them from the chase view too, and a refusal is said plainly.
 */
export function wantsReading(campaign: Campaign): boolean {
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  if (!focused) return false
  const next = openShots(focused.def, focused.state).map((index) => focused.def.shots[index])
  return next.length > 0 && next.every((shot) => shot.sample != null || shot.instrument != null)
}

/**
 * The shot a press of P would count for right now, by the shutter's rule: the
 * focused mission first, then any other one on the board. Null when it would
 * count for nothing. The viewfinder and the scene use it for hints.
 */
export function shutterHit(
  campaign: Campaign,
  shutter: ShutterContext,
): { def: MissionDef; state: MissionState; index: number } | null {
  const ctx = equipContext(campaign, shutter)
  const focused = focusedMission(campaign.missions, missions, campaign.focus)
  const open = openMissions(campaign.missions, missions)
  const ordered = focused ? [focused, ...open.filter((item) => item.def.id !== focused.def.id)] : open
  for (const item of ordered) {
    const verdict = judgeMissionShot(item.def, item.state, ctx)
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
    radiusScale: shotRadiusScaleFor(campaign.owned),
  }
}

/** The landing light is fitted and switched on. */
export function lightShining(campaign: Pick<Campaign, 'owned' | 'lightOn'>): boolean {
  return campaign.lightOn && hasLandingLight(campaign.owned)
}

/** L: switches the landing light, when one is fitted. */
export function toggleLight(campaign: Campaign): Campaign {
  if (!hasLandingLight(campaign.owned)) return say(campaign, 'No landing light fitted yet. Percy can fit one at the canyon mouth.')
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
  for (const id of after.materials) {
    if (before.materials.includes(id)) continue
    const missionId = missions.find((def) => def.sample?.id === id)?.id ?? ''
    events.push({ kind: 'analysis-done', sampleId: id, missionId })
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
  if (texts.length === 0) return after
  const lead = after.noticeId !== before.noticeId ? `${after.notice} ` : ''
  return say({ ...after, messages: messagesNow }, `${lead}Message from the science team: ${texts.join(' ')}`)
}

/** Marks every science team message read (the board showed them). */
export function readMessages(campaign: Campaign): Campaign {
  if (campaign.messages.every((item) => item.read)) return campaign
  return { ...campaign, messages: campaign.messages.map((item) => (item.read ? item : { ...item, read: true })) }
}

/**
 * Puts every mission that is ready on the board at once: a stop's whole plan when
 * Percy arrives, and follow-ups the moment what they need is done. No waiting on
 * Earth (docs/missions.md). `lead` is a notice to show first (an award), so the
 * news does not hide it.
 */
export function refreshMissions(campaign: Campaign, lead = ''): Campaign {
  const refreshed = refreshAvailability(
    campaign.missions,
    missions,
    campaign.rover.stop,
    campaign.owned,
    campaign.absSeconds,
    campaign.finds,
  )
  const next = refreshed.states !== campaign.missions ? { ...campaign, missions: refreshed.states } : campaign
  const notice = [lead, newMissionsNotice(refreshed.unlocked.map((def) => def.title))].filter(Boolean).join(' ')
  return notice ? say(next, notice) : next
}

/** "New mission: First hop." or "New missions: A, B and C." */
export function newMissionsNotice(titles: readonly string[]): string {
  if (titles.length === 0) return ''
  if (titles.length === 1) return `New mission: ${titles[0]}.`
  return `New missions: ${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}.`
}

export function stepCampaign(campaign: Campaign, tick: CampaignTick): Campaign {
  return tellStory(campaign, stepCampaignInner(campaign, tick))
}

function stepCampaignInner(campaign: Campaign, tick: CampaignTick): Campaign {
  if (tick.dt <= 0) return campaign
  // Any rotor motion stops the panel charging and the radio sending: the power goes to the rotors.
  const spinning = tick.rotorSpeed != null && rotorsTurning(tick.rotorSpeed)
  const sun = spinning ? 0 : sunlight(campaign.absSeconds)
  // Parked, the pack keeps itself warm at night; in flight the motors do.
  const heating = spinning ? 0 : heatingWatts(campaign.owned, campaign.absSeconds, tick.craft ?? null)
  const topUp = tick.grounded && !spinning ? percyChargeWatts(tick.roverDistance) : 0
  const batteryWh = stepBattery(
    campaign.batteryWh,
    tick.dt,
    tick.drawWatts + heating - topUp,
    sun,
    campaignTuning.weather,
    panelFactor(campaign.panelDust),
    powerFor(campaign),
  )
  const absSeconds = addSeconds(campaign.absSeconds, tick.dt)
  const panelDust =
    tick.agl == null || tick.rotorSpeed == null
      ? campaign.panelDust
      : stepDust(campaign.panelDust, tick.dt, tick.agl, tick.rotorSpeed, dustConfigFor(campaign.owned))
  const stepped = { ...campaign, batteryWh, absSeconds, panelDust }
  // The link only runs on the ground with the rotors stopped; otherwise the queue waits where it is.
  let next =
    tick.airborne || spinning ? refreshMissions(stepped) : advanceOutbound(stepped, tick.dt, tick.roverDistance)
  if (tick.grounded && tick.craft) next = landAt(next, tick.craft.x, tick.craft.z)
  // Beside Percy with the rotors stopped: the arm takes any samples.
  if (tick.grounded && !spinning && tick.roverDistance <= campaignTuning.armRadius) next = handOver(next)
  next = labStep(next)
  next = advanceRover(next, campaign.absSeconds, tick.dt, tick.craft, tick.holdRover, tick.roverPace)
  const emptied = campaign.batteryWh > 1e-4 && batteryWh <= 1e-4 && tick.drawWatts > 0
  if (emptied && next.notice === campaign.notice) {
    const dark = sunAt(campaign.absSeconds, timeTuning).elevation <= 0
    next = say(next, dark ? 'The battery is empty. Land; it will charge after sunrise.' : 'The battery is empty. Land and wait for the sun.')
  } else if (batteryWh > 0.05 && next.notice.startsWith('The battery is empty')) {
    next = { ...next, notice: '' }
  }
  return next
}

/**
 * Percy's lab: returns finished analyses (lab.ts stepLab), then re-checks the
 * board with the result and award as the lead, so a result can open the next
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
export function landAt(campaign: Campaign, x: number, z: number): Campaign {
  const hits = arrivalsAt(campaign.missions, missions, x, z, roverPose(campaign.rover))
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
    const award = insightOnDelivery({
      base: def.insight,
      bonus: def.bonusInsight,
      deliveredSol: clockAt(campaign.absSeconds, timeTuning).sol,
      targetSol: bonusTargetSol(def, before, campaign.absSeconds),
    })
    insight += award.total
    states = markComplete(states, def.id)
    awardText =
      award.bonus > 0
        ? `${def.title} complete. Insight +${award.total}, including a +${award.bonus} bonus for being ahead of schedule.`
        : `${def.title} complete. Insight +${award.total}.`
  }
  const next = { ...campaign, missions: states, insight }
  return awardText ? refreshMissions(next, awardText) : say(next, `${hits[0].def.shots[hits[0].index].label}: done.`)
}

export function waitSeconds(
  campaign: Campaign,
  seconds: number,
  roverDistance: number,
): Campaign {
  if (!Number.isFinite(seconds) || seconds <= 0) return campaign
  const insightBefore = campaign.insight
  const next = advanceWait(campaign, seconds, roverDistance)
  if (next.insight !== insightBefore) return next
  if (next.rover.stop !== campaign.rover.stop) {
    return say(next, `Waited ${formatDuration(seconds)}. ${next.notice}`)
  }
  return say(next, `Waited ${formatDuration(seconds)}.`)
}

export function waitUntilCharged(campaign: Campaign, roverDistance: number): Campaign {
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
    current = advanceWait(current, slice, roverDistance)
    elapsed += slice
  }
  if (current.insight !== insightBefore) return current
  return say(current, `Waited ${formatDuration(elapsed)}.`)
}

export function skipLink(campaign: Campaign, roverDistance: number): Campaign {
  const item = campaign.outbound[0]
  if (!item) return say(campaign, 'Nothing to send.')
  const remaining = transferRemainingSeconds(item.transfer, roverDistance, radioFor(campaign))
  if (remaining == null) return say(campaign, 'No link from here. Get closer to the rover.')
  if (remaining <= 0) return campaign
  return waitSeconds(campaign, remaining, roverDistance)
}

/**
 * Percy's arm blows the dust off the panel with a puff of compressed gas. The
 * scene plays the few seconds of arm motion first; this is the moment it ends.
 */
export function cleanPanel(campaign: Campaign): Campaign {
  if (campaign.panelDust <= 0) return say(campaign, 'The panel is already clean.')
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
  const award = insightOnDelivery({
    base: def.insight,
    bonus: def.bonusInsight,
    deliveredSol: clockAt(campaign.absSeconds, timeTuning).sol,
    targetSol: bonusTargetSol(def, state, campaign.absSeconds),
  })
  const next: Campaign = {
    ...campaign,
    materials: def.sample && !campaign.materials.includes(def.sample.id) ? [...campaign.materials, def.sample.id] : campaign.materials,
    carried: campaign.carried.filter((item) => item.missionId !== id),
    analyses: campaign.analyses.filter((item) => item.missionId !== id),
    insight: campaign.insight + award.total,
    missions: campaign.missions.map((mission) =>
      mission.id === id ? { ...mission, status: 'complete', taken: def.shots.map((_, index) => index) } : mission,
    ),
    files: campaign.files.filter((file) => file.missionId !== id),
    outbound: campaign.outbound.filter((item) => item.missionId !== id),
    focus: campaign.focus === id ? null : campaign.focus,
  }
  return tellStory(campaign, refreshMissions(next, `${def.title} complete (playtest). Insight +${award.total}.`))
}

/**
 * What a sleep waits for. `time` is a set number of seconds; the rest end early
 * once met. `install` is Percy's arm fitting an upgrade: Percy stays put and the
 * upgrade goes on when it ends.
 */
export type SleepGoal = 'time' | 'charge' | 'send' | 'parked' | 'analysis' | 'sunrise' | 'install'

/** A sleep under way. The scene plays it forward a slice per frame so the world can be seen moving. */
export type SleepRun = {
  goal: SleepGoal
  /** Game seconds the sleep may cover. */
  seconds: number
  /** Game seconds slept so far. */
  elapsed: number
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
}

/**
 * Percy's arm fitting `id`, already paid for (beginInstall). Runs like a short
 * sleep over the upgrade's install minutes; wakeFromSleep puts it on.
 */
export function planInstall(campaign: Campaign, id: string): SleepRun | null {
  const def = upgradeById(id)
  if (!def) return null
  return {
    goal: 'install',
    seconds: def.installMinutes * 60,
    elapsed: 0,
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

/** Game seconds from `now` to the sleep-until-sunrise wake-up: sunrise, plus a little. Null with no sunrise. */
export function sunriseWakeSeconds(now: number): number | null {
  const sunrise = secondsToSunrise(now, timeTuning)
  if (sunrise == null) return null
  // Already in the half hour after sunrise: wait for the next one.
  const sinceLast = timeTuning.solSeconds - sunrise
  if (sinceLast < campaignTuning.sunriseExtraSeconds) return campaignTuning.sunriseExtraSeconds - sinceLast
  return sunrise + campaignTuning.sunriseExtraSeconds
}

/**
 * How long a sleep toward `goal` should run from here, or null when there is
 * nothing to wait for. Percy keeps driving while Ginny sleeps, so the send and
 * charge times are estimates; the sleep itself re-checks the goal as it goes.
 */
export function planSleep(
  campaign: Campaign,
  goal: SleepGoal,
  roverDistance: number,
  seconds = 0,
): SleepRun | null {
  let length: number | null = null
  if (goal === 'time') {
    length = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, timeTuning.solSeconds) : null
  } else if (goal === 'charge') {
    if (batteryFraction(campaign.batteryWh, powerFor(campaign)) < campaignTuning.chargedFraction) {
      length = waitUntilCharged(campaign, roverDistance).absSeconds - campaign.absSeconds
    }
  } else if (goal === 'sunrise') {
    length = sunriseWakeSeconds(campaign.absSeconds)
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
 */
export function sleepStep(
  campaign: Campaign,
  run: SleepRun,
  slice: number,
  roverDistance: number,
  craft?: CraftNearRover,
): { campaign: Campaign; run: SleepRun; done: boolean } {
  const step = Math.max(0, Math.min(slice, run.seconds - run.elapsed))
  // Percy's arm is busy with Ginny during an install, so it does not drive off.
  const hold = run.goal === 'install'
  const next = step > 0 ? advanceWait(campaign, step, roverDistance, craft, hold) : campaign
  const elapsed = run.elapsed + step
  const done = elapsed >= run.seconds - 1e-6 || sleepGoalMet(next, run, roverDistance)
  return { campaign: next, run: { ...run, elapsed }, done }
}

function sleepGoalMet(campaign: Campaign, run: SleepRun, roverDistance: number): boolean {
  if (run.goal === 'charge') {
    return batteryFraction(campaign.batteryWh, powerFor(campaign)) >= campaignTuning.chargedFraction
  }
  if (run.goal === 'send') {
    return campaign.outbound.length === 0 || sendRemainingSeconds(campaign, roverDistance) == null
  }
  if (run.goal === 'parked') return roverParkedSince(run.rover ?? campaign.rover, campaign.rover, campaign.absSeconds)
  if (run.goal === 'analysis') return campaign.analyses.length < (run.analyses ?? 0)
  return false
}

/** The line on waking: an award stands on its own; otherwise how long, and anything that went wrong. */
export function wakeFromSleep(campaign: Campaign, run: SleepRun, roverDistance: number): Campaign {
  if (run.goal === 'install' && run.upgradeId) {
    const installed = finishInstall(campaign, run.upgradeId)
    // Keep whatever landed meanwhile (an award, say) after the install line.
    const meanwhile = campaign.noticeId !== run.noticeId && campaign.notice ? ` ${campaign.notice}` : ''
    return { ...installed, notice: `${installed.notice}${meanwhile}` }
  }
  if (campaign.insight !== run.insight) return campaign
  const waited = `Waited ${formatDuration(run.elapsed)}.`
  if (campaign.outbound.length > 0 && sendRemainingSeconds(campaign, roverDistance) == null) {
    return say(campaign, `${waited} No link to the rover from here: fly closer to finish sending.`)
  }
  if (campaign.noticeId !== run.noticeId && campaign.notice) return say(campaign, `${waited} ${campaign.notice}`)
  return say(campaign, waited)
}

function advanceWait(
  campaign: Campaign,
  seconds: number,
  roverDistance: number,
  craft?: CraftNearRover,
  holdRover = false,
): Campaign {
  const batteryWh = chargeAcross(
    campaign.batteryWh,
    seconds,
    (offset) => sunlight(addSeconds(campaign.absSeconds, offset)),
    campaignTuning.weather,
    panelFactor(campaign.panelDust),
    powerFor(campaign),
    undefined,
    (offset) => heatingWatts(campaign.owned, addSeconds(campaign.absSeconds, offset), craft ?? null) - percyChargeWatts(roverDistance),
  )
  const absSeconds = addSeconds(campaign.absSeconds, seconds)
  // Asleep beside Percy, the arm still takes samples.
  const handed = roverDistance <= campaignTuning.armRadius ? handOver(campaign) : campaign
  // Step in two so an analysis that returns part way through can pay before the rest.
  const next = labStep(advanceOutbound({ ...handed, batteryWh, absSeconds }, seconds, roverDistance))
  return tellStory(campaign, advanceRover(next, campaign.absSeconds, seconds, craft, holdRover))
}

/**
 * Rolls Percy over [start, start + dt]. It leaves a stop once that stop's
 * departure missions are complete, and in real time stops short of Ginny on the track.
 * Reaching a stop re-checks the board, since missions are tied to stops.
 */
function advanceRover(
  campaign: Campaign,
  start: number,
  dt: number,
  craft?: CraftNearRover,
  hold = false,
  pace = 1,
): Campaign {
  if (hold || !(pace > 0)) return campaign
  // A span that runs into the stop's departure sol drives only from the start of that sol.
  const opens = departureOpensAt(campaign.rover.stop)
  const from = opens != null && start < opens && start + dt > opens ? opens : start
  const span = start + dt - from
  const canDepart = departureReady(campaign.rover.stop, campaign.missions, from)
  const limit = craft ? yieldLimit(campaign.rover, craft) : Number.POSITIVE_INFINITY
  const tuning = pace < 1 ? { ...roverTuning, speed: roverTuning.speed * pace } : roverTuning
  const { rover, events } = stepRover(campaign.rover, span, from, canDepart, limit, roverRoute, tuning)
  if (rover === campaign.rover) return campaign
  const found = events.flatMap((event) => (event.kind === 'find' && !campaign.finds.includes(event.id) ? [event.id] : []))
  const base = found.length > 0 ? { ...campaign, finds: [...campaign.finds, ...found] } : campaign
  const findText = found.map((id) => findById(id)?.text ?? '').filter(Boolean).join(' ')
  const roverText = [...events].reverse().map(roverEventNotice).find(Boolean) ?? ''
  const text = [findText, roverText].filter(Boolean).join(' ')
  if (!text) return found.length > 0 ? refreshMissions({ ...base, rover }) : { ...base, rover }
  const moved = say({ ...base, rover }, text)
  if (rover.stop === campaign.rover.stop && found.length === 0) return moved
  const refreshed = refreshMissions(moved)
  const withMissions =
    refreshed.noticeId === moved.noticeId ? refreshed : { ...refreshed, notice: `${text} ${refreshed.notice}` }
  if (rover.stop === campaign.rover.stop) return withMissions
  return { ...withMissions, notice: `${withMissions.notice}${upgradeNews(campaign.rover.stop, rover.stop)}` }
}

/** " New at the rover workshop: …" for upgrades a newly reached stop offers, or "". */
export function upgradeNews(fromStop: number, toStop: number): string {
  const names = newlyOffered(fromStop, toStop).map((def) => def.name)
  if (names.length === 0) return ''
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return ` New ${names.length === 1 ? 'upgrade' : 'upgrades'} at the rover workshop: ${list}.`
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
    const award = insightOnDelivery({
      base: item.baseInsight,
      bonus: item.bonusInsight,
      deliveredSol: clockAt(campaign.absSeconds, timeTuning).sol,
      targetSol: item.targetSol,
    })
    insight += award.total
    missionStates = markComplete(missionStates, missionId)
    const title = missionById(missions, missionId)?.title ?? 'Mission'
    awardText =
      award.bonus > 0
        ? `${title} complete. Insight +${award.total}, including a +${award.bonus} bonus for being ahead of schedule.`
        : `${title} complete. Insight +${award.total}.`
  }
  return refreshMissions({ ...campaign, insight, missions: missionStates, files, outbound }, awardText)
}

/** Watts Percy's RTG gives Ginny when she is parked within arm's reach, rotors stopped; 0 farther off. */
export function percyChargeWatts(roverDistance: number): number {
  return roverDistance <= campaignTuning.armRadius ? campaignTuning.percyChargeWatts : 0
}

function sunlight(absSeconds: number): number {
  return sunFactor(sunAt(absSeconds, timeTuning).elevation)
}

function say(campaign: Campaign, notice: string): Campaign {
  return { ...campaign, notice, noticeId: campaign.noticeId + 1 }
}

