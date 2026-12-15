/**
 * The sol, the battery, the link, and the test flight, as one plain state.
 * The scene ticks it; visiting the rover is what copies it into the save.
 */

import { campaignTuning } from '../config/campaign.ts'
import { powerTuning } from '../config/power.ts'
import { radioTuning } from '../config/radio.ts'
import { timeTuning } from '../config/time.ts'
import { insightOnDelivery } from './insight.ts'
import {
  acceptMission,
  activeMission,
  initialMissions,
  judgePhoto,
  markCaptured,
  markComplete,
  missionById,
  missions,
  type MissionState,
  type ShutterReason,
} from './mission.ts'
import {
  batteryFraction,
  chargeAcross,
  fullBattery,
  stepBattery,
} from './power.ts'
import { addSeconds, clockAt, startSeconds, sunAt, sunFactor } from './time.ts'
import {
  beginTransfer,
  stepTransfer,
  transferDone,
  transferRemainingSeconds,
  type Transfer,
} from './transfer.ts'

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

export type Campaign = {
  absSeconds: number
  batteryWh: number
  insight: number
  missions: MissionState[]
  files: StoredFile[]
  outbound: Outbound[]
  notice: string
  /** Bumps whenever notice changes, so the HUD can time the line out. */
  noticeId: number
}

export type CampaignTick = {
  dt: number
  drawWatts: number
  /** Metres from the helicopter to the rover, used as the radio path. */
  roverDistance: number
}

export function createCampaign(): Campaign {
  return {
    absSeconds: startSeconds(timeTuning),
    batteryWh: fullBattery(powerTuning),
    insight: 0,
    missions: initialMissions(missions),
    files: [],
    outbound: [],
    notice: '',
    noticeId: 0,
  }
}

export function campaignFromSave(saved: {
  absSeconds: number
  batteryWh: number
  insight: number
  missions: MissionState[]
  files: StoredFile[]
  outbound: Outbound[]
}): Campaign {
  return {
    absSeconds: saved.absSeconds,
    batteryWh: saved.batteryWh,
    insight: saved.insight,
    missions:
      saved.missions.length > 0
        ? saved.missions.map((mission) => ({ ...mission }))
        : initialMissions(missions),
    files: saved.files.map((file) => ({ ...file })),
    outbound: saved.outbound.map((item) => ({
      ...item,
      transfer: { ...item.transfer },
    })),
    notice: '',
    noticeId: 0,
  }
}

export function cloneCampaign(campaign: Campaign): Campaign {
  return {
    ...campaign,
    missions: campaign.missions.map((mission) => ({ ...mission })),
    files: campaign.files.map((file) => ({ ...file })),
    outbound: campaign.outbound.map((item) => ({
      ...item,
      transfer: { ...item.transfer },
    })),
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

export function describeTransfer(item: Outbound, distanceMetres: number): string {
  const pct = Math.min(
    100,
    Math.floor((item.transfer.bytesSent / item.transfer.bytesTotal) * 100),
  )
  const remaining = transferRemainingSeconds(item.transfer, distanceMetres, radioTuning)
  if (remaining == null) return `Sending image · ${pct}% · no link`
  if (remaining <= 0) return `Sending image · ${pct}%`
  return `Sending image · ${pct}% · ${formatDuration(remaining)} left`
}

/** Science the crash would throw away. Battery and the clock are not this. */
export function hasUnsavedProgress(live: Campaign, saved: Campaign): boolean {
  if (live.insight !== saved.insight) return true
  if (live.files.length !== saved.files.length) return true
  if (live.outbound.length !== saved.outbound.length) return true
  return live.missions.some(
    (mission, index) => mission.status !== saved.missions[index]?.status,
  )
}

export function acceptTestFlight(campaign: Campaign): Campaign {
  const id = missions[0]?.id
  if (!id) return campaign
  const missionsNext = acceptMission(campaign.missions, id)
  const changed = missionsNext.some(
    (mission, index) => mission.status !== campaign.missions[index]?.status,
  )
  if (!changed) return campaign
  return say(
    { ...campaign, missions: missionsNext },
    'Test flight. Climb to 10 m and take a picture.',
  )
}

export function takePhoto(
  campaign: Campaign,
  agl: number,
  airborne: boolean,
  onboardCamera: boolean,
): Campaign {
  const open = activeMission(campaign.missions, missions)
  const state = open?.state ?? campaign.missions.find((mission) => mission.id === missions[0]?.id)
  const def = open?.def ?? (state ? missionById(missions, state.id) : undefined)
  if (!state || !def) return campaign

  const result = judgePhoto(def, state.status, agl, airborne, onboardCamera)
  if (!result.ok) {
    return say(campaign, shutterNotice(result.reason, def.minAgl))
  }

  const file: StoredFile = {
    id: `photo-${def.id}`,
    missionId: def.id,
    bytes: result.bytes,
    agl: result.agl,
  }
  const outbound: Outbound = {
    fileId: file.id,
    missionId: def.id,
    transfer: beginTransfer(result.bytes),
    baseInsight: def.insight,
    bonusInsight: def.bonusInsight,
    targetSol: def.targetSol,
  }
  return say(
    {
      ...campaign,
      missions: markCaptured(campaign.missions, def.id),
      files: [...campaign.files, file],
      outbound: [...campaign.outbound, outbound],
    },
    `Image stored at ${result.agl.toFixed(1)} m.`,
  )
}

export function stepCampaign(campaign: Campaign, tick: CampaignTick): Campaign {
  if (tick.dt <= 0) return campaign
  const sun = sunlight(campaign.absSeconds)
  const batteryWh = stepBattery(
    campaign.batteryWh,
    tick.dt,
    tick.drawWatts,
    sun,
    campaignTuning.weather,
    campaignTuning.panel,
    powerTuning,
  )
  const absSeconds = addSeconds(campaign.absSeconds, tick.dt)
  let next = advanceOutbound(
    { ...campaign, batteryWh, absSeconds },
    tick.dt,
    tick.roverDistance,
  )
  const emptied = campaign.batteryWh > 1e-4 && batteryWh <= 1e-4 && tick.drawWatts > 0
  if (emptied && next.notice === campaign.notice) {
    next = say(next, 'The battery is empty. Land and wait for the sun.')
  } else if (batteryWh > 0.05 && next.notice.startsWith('The battery is empty')) {
    next = { ...next, notice: '' }
  }
  return next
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
  return say(next, `Waited ${formatDuration(seconds)}.`)
}

export function waitUntilCharged(campaign: Campaign, roverDistance: number): Campaign {
  if (batteryFraction(campaign.batteryWh, powerTuning) >= campaignTuning.chargedFraction) {
    return campaign
  }
  const insightBefore = campaign.insight
  let current = campaign
  let elapsed = 0
  while (
    elapsed < campaignTuning.maxWaitSeconds &&
    batteryFraction(current.batteryWh, powerTuning) < campaignTuning.chargedFraction
  ) {
    const slice = Math.min(60, campaignTuning.maxWaitSeconds - elapsed)
    current = advanceWait(current, slice, roverDistance)
    elapsed += slice
  }
  if (current.insight !== insightBefore) return current
  return say(current, `Waited ${formatDuration(elapsed)}.`)
}

export function skipLink(campaign: Campaign, roverDistance: number): Campaign {
  const item = campaign.outbound[0]
  if (!item) return say(campaign, 'Nothing to send.')
  const remaining = transferRemainingSeconds(item.transfer, roverDistance, radioTuning)
  if (remaining == null) return say(campaign, 'No link from here. Get closer to the rover.')
  if (remaining <= 0) return campaign
  return waitSeconds(campaign, remaining, roverDistance)
}

function advanceWait(campaign: Campaign, seconds: number, roverDistance: number): Campaign {
  const batteryWh = chargeAcross(
    campaign.batteryWh,
    seconds,
    (offset) => sunlight(addSeconds(campaign.absSeconds, offset)),
    campaignTuning.weather,
    campaignTuning.panel,
    powerTuning,
  )
  const absSeconds = addSeconds(campaign.absSeconds, seconds)
  return advanceOutbound({ ...campaign, batteryWh, absSeconds }, seconds, roverDistance)
}

function advanceOutbound(campaign: Campaign, dt: number, distance: number): Campaign {
  if (dt <= 0 || campaign.outbound.length === 0) return campaign
  let insight = campaign.insight
  let missionStates = campaign.missions
  let files = campaign.files
  const outbound: Outbound[] = []
  let awardText = ''
  for (const item of campaign.outbound) {
    const transfer = stepTransfer(item.transfer, dt, distance, radioTuning)
    if (!transferDone(transfer)) {
      outbound.push({ ...item, transfer })
      continue
    }
    const award = insightOnDelivery({
      base: item.baseInsight,
      bonus: item.bonusInsight,
      deliveredSol: clockAt(campaign.absSeconds, timeTuning).sol,
      targetSol: item.targetSol,
    })
    insight += award.total
    missionStates = markComplete(missionStates, item.missionId)
    files = files.filter((file) => file.id !== item.fileId)
    awardText =
      award.bonus > 0
        ? `Insight +${award.total}, including ${award.bonus} for finishing by sol ${item.targetSol}.`
        : `Insight +${award.total}.`
  }
  const next = { ...campaign, insight, missions: missionStates, files, outbound }
  return awardText ? say(next, awardText) : next
}

function sunlight(absSeconds: number): number {
  return sunFactor(sunAt(absSeconds, timeTuning).elevation)
}

function say(campaign: Campaign, notice: string): Campaign {
  return { ...campaign, notice, noticeId: campaign.noticeId + 1 }
}

function shutterNotice(reason: ShutterReason, minAgl: number): string {
  if (reason === 'already') return 'The image is already on the helicopter.'
  if (reason === 'grounded') return 'Lift off before taking the picture.'
  if (reason === 'wrong-camera') return 'Switch to the onboard camera (C) to take the picture.'
  if (reason === 'too-low') return `Too low. The picture has to be from ${minAgl} m or higher.`
  return 'Accept the test flight beside the rover first.'
}
