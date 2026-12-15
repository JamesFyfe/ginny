import { create } from 'zustand'
import { campaignTuning } from '../config/campaign.ts'
import {
  acceptTestFlight,
  campaignFromSave,
  cloneCampaign,
  skipLink,
  stepCampaign,
  takePhoto,
  waitSeconds,
  waitUntilCharged,
  type Campaign,
  type CampaignTick,
} from '../game/campaign.ts'
import { saveFromCampaign, subscribeSaveRehydrate, useSave } from './save.ts'

type CampaignStore = {
  live: Campaign
  savePoint: Campaign
  spoolDown: boolean
  accept: (horizontalMetres: number) => void
  shutter: (agl: number, airborne: boolean, onboardCamera: boolean) => void
  tick: (tick: CampaignTick) => void
  waitHour: (roverDistance: number, horizontalMetres: number) => void
  waitForCharge: (roverDistance: number, horizontalMetres: number) => void
  skipSend: (roverDistance: number, horizontalMetres: number) => void
  noteVisit: (horizontalMetres: number, grounded: boolean) => void
  commit: () => void
  restore: () => void
  clearNotice: () => void
}

function parked(horizontalMetres: number): boolean {
  return horizontalMetres <= campaignTuning.roverRadius
}

function diverged(live: Campaign, saved: Campaign): boolean {
  if (live.insight !== saved.insight) return true
  if (live.files.length !== saved.files.length || live.outbound.length !== saved.outbound.length) {
    return true
  }
  if (Math.abs(live.batteryWh - saved.batteryWh) > 0.02) return true
  if (Math.abs(live.absSeconds - saved.absSeconds) > 2) return true
  return live.missions.some((mission, index) => mission.status !== saved.missions[index]?.status)
}

function applySaved(saved: Campaign): Pick<CampaignStore, 'live' | 'savePoint' | 'spoolDown'> {
  const point = cloneCampaign(saved)
  return { live: point, savePoint: cloneCampaign(point), spoolDown: false }
}

export const useCampaign = create<CampaignStore>((set, get) => ({
  ...applySaved(campaignFromSave(useSave.getState())),
  accept: (horizontalMetres) => {
    const live = acceptTestFlight(get().live)
    set({ live })
    if (parked(horizontalMetres)) get().commit()
  },
  shutter: (agl, airborne, onboardCamera) => {
    set({ live: takePhoto(get().live, agl, airborne, onboardCamera) })
  },
  tick: (tick) => {
    set({ live: stepCampaign(get().live, tick) })
  },
  waitHour: (roverDistance, horizontalMetres) => {
    const live = waitSeconds(get().live, campaignTuning.waitHourSeconds, roverDistance)
    set({ live, spoolDown: true })
    if (parked(horizontalMetres)) get().commit()
  },
  waitForCharge: (roverDistance, horizontalMetres) => {
    const live = waitUntilCharged(get().live, roverDistance)
    set({ live, spoolDown: true })
    if (parked(horizontalMetres)) get().commit()
  },
  skipSend: (roverDistance, horizontalMetres) => {
    const live = skipLink(get().live, roverDistance)
    set({ live, spoolDown: true })
    if (parked(horizontalMetres)) get().commit()
  },
  noteVisit: (horizontalMetres, grounded) => {
    if (!grounded || !parked(horizontalMetres)) return
    if (!diverged(get().live, get().savePoint)) return
    get().commit()
  },
  commit: () => {
    const saved = { ...cloneCampaign(get().live), notice: '', noticeId: 0 }
    set({ savePoint: saved })
    useSave.setState(saveFromCampaign(saved))
  },
  restore: () => {
    const noticeId = get().live.noticeId + 1
    const live = { ...cloneCampaign(get().savePoint), notice: 'Restarted from the last save.', noticeId }
    set({ live, spoolDown: true })
  },
  clearNotice: () => {
    const live = get().live
    if (!live.notice) return
    set({ live: { ...live, notice: '' } })
  },
}))

subscribeSaveRehydrate((saved) => {
  useCampaign.setState(applySaved(campaignFromSave(saved)))
})
