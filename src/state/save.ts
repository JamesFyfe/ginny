import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { saveConfig } from '../config/tuning.ts'
import {
  cloneWork,
  createCampaign,
  type Analysis,
  type CarriedSample,
  type Campaign,
  type CraftSpawn,
  type Debrief,
  type LogEntry,
  type Outbound,
  type StoredFile,
  type TeamMessage,
} from '../game/campaign.ts'
import type { FlightRecord } from '../game/flightRecord.ts'
import { encodeMask } from '../game/explored.ts'
import type { MaterialCounts } from '../game/materials.ts'
import type { Waypoint } from '../game/waypoints.ts'
import type { PhotoRecord } from '../game/savedPhoto.ts'
import type { MeteoriteState } from '../game/meteorite.ts'
import type { StormState } from '../game/storm.ts'
import type { MissionState } from '../game/mission.ts'
import { roverRoute, soundSpawn, type RoverState } from '../game/rover.ts'
import { withCurrentMissionIds } from './missionIds.ts'

export type SaveState = {
  schemaVersion: typeof saveConfig.schemaVersion
  absSeconds: number
  batteryWh: number
  insight: number
  missions: MissionState[]
  files: StoredFile[]
  outbound: Outbound[]
  rover: RoverState
  /** Metres of the whole route when this was saved. Saves from before the December 2026 route leave it out. */
  routeLength?: number
  owned: string[]
  panelDust: number
  /** Landing leg damage, 0..1. Older saves leave it out. */
  legDamage?: number
  spawn: CraftSpawn | null
  carried: CarriedSample[]
  analyses: Analysis[]
  /** Mission sample ids analysed. Older saves call it `materials`. */
  analysed?: string[]
  materials?: string[]
  /** Percy's store, units by material. Older saves leave it out. */
  store?: MaterialCounts
  /** Samples taken at each deposit. Older saves leave it out. */
  deposits?: Record<string, number>
  /** Deposits used up by a mission's sample. Older saves leave it out. */
  missionDeposits?: string[]
  /** Deposits whose first analysis is back. Older saves leave it out. */
  depositsAnalysed?: string[]
  legacyDiscoveries?: string[]
  /** The map's explored mask, base64 (src/game/explored.ts). Older saves leave it out. */
  explored?: string
  /** Waypoints, on deposits or spots of ground. Older saves hold only deposits, or leave it out. */
  waypoints?: Waypoint[]
  /** Materials identified by tagging. Older saves leave it out. */
  identified?: string[]
  /** How recent pictures were taken, for saved-photo reuse. Older saves leave it out. */
  photos?: PhotoRecord[]
  finds: string[]
  messages: TeamMessage[]
  lightOn: boolean
  /** Missions opened on the board. Older saves leave it out. */
  seen?: string[]
  /** The update log. Older saves leave it out. */
  log?: LogEntry[]
  /** Battery spent on each open mission, Wh. Older saves leave it out. */
  missionSpend?: Record<string, number>
  /** Dust storms so far and the one under way. Older saves, and saves from before the first area with storms, leave it out. */
  storms?: StormState
  /** The last gusty spell the player was told of. */
  gustsTold?: number
  /** The meteorite, once one is on its way. */
  meteorite?: MeteoriteState
  /** Every flight so far. Older saves leave it out. */
  record?: FlightRecord
  /** Debriefs not yet closed. Older saves leave it out. */
  debriefs?: Debrief[]
  /** Worked steps, radar surveys and the winch's cargo. Older saves leave them out. */
  work?: Campaign['work']
  surveys?: Campaign['surveys']
  cargo?: Campaign['cargo']
  placed?: Campaign['placed']
}

const memory = new Map<string, string>()

/**
 * localStorage in the browser. A memory map under Vitest, where `window` is absent.
 */
const storage = createJSONStorage(() => {
  if (typeof window === 'undefined') {
    return {
      getItem: (name) => memory.get(name) ?? null,
      setItem: (name, value) => {
        memory.set(name, value)
      },
      removeItem: (name) => {
        memory.delete(name)
      },
    }
  }

  return localStorage
})

const rehydrateListeners = new Set<(state: SaveState) => void>()

export function subscribeSaveRehydrate(listener: (state: SaveState) => void): () => void {
  rehydrateListeners.add(listener)
  return () => {
    rehydrateListeners.delete(listener)
  }
}

export function saveFromCampaign(campaign: Campaign): SaveState {
  return {
    schemaVersion: saveConfig.schemaVersion,
    absSeconds: campaign.absSeconds,
    batteryWh: campaign.batteryWh,
    insight: campaign.insight,
    missions: campaign.missions.map((mission) => ({ ...mission })),
    files: campaign.files.map((file) => ({ ...file })),
    outbound: campaign.outbound.map((item) => ({
      ...item,
      transfer: { ...item.transfer },
    })),
    rover: { ...campaign.rover },
    routeLength: roverRoute.stopDistances.at(-1),
    owned: [...campaign.owned],
    panelDust: campaign.panelDust,
    legDamage: campaign.legDamage,
    spawn: campaign.spawn ? { ...campaign.spawn } : null,
    carried: campaign.carried.map((item) => ({ ...item })),
    analyses: campaign.analyses.map((item) => ({ ...item })),
    analysed: [...campaign.analysed],
    store: { ...campaign.store },
    deposits: { ...campaign.deposits },
    missionDeposits: [...(campaign.missionDeposits ?? [])],
    depositsAnalysed: [...campaign.depositsAnalysed],
    ...(campaign.legacyDiscoveries && { legacyDiscoveries: [...campaign.legacyDiscoveries] }),
    explored: encodeMask(campaign.explored),
    waypoints: campaign.waypoints.map((item) => ({ ...item })),
    identified: [...campaign.identified],
    photos: campaign.photos?.map((item) => ({ ...item })),
    finds: [...campaign.finds],
    messages: campaign.messages.map((item) => ({ ...item })),
    lightOn: campaign.lightOn,
    seen: [...campaign.seen],
    log: campaign.log.map((item) => ({ ...item })),
    missionSpend: { ...campaign.missionSpend },
    storms: campaign.storms ? { ...campaign.storms } : undefined,
    gustsTold: campaign.gustsTold,
    meteorite: campaign.meteorite ? { ...campaign.meteorite } : undefined,
    record: { ...campaign.record },
    debriefs: campaign.debriefs.map((item) => ({ ...item, materials: { ...item.materials }, team: [...item.team], ...(item.upgrades ? { upgrades: [...item.upgrades] } : {}) })),
    ...cloneWork(campaign),
  }
}

/**
 * Metres to each stop on the routes Percy drove before this one. The first was graded, and its
 * saves hold no length. The second went over the plateau before it was cut into benches.
 */
const olderRoutes: readonly { saved?: number; stops: readonly number[] }[] = [
  { stops: [0, 371.49, 746.22, 1501.23, 1884.28, 2371.09, 2648.82, 5674.98, 6341.95, 7036.42, 8154.4] },
  { saved: 7774.28, stops: [0, 372.67, 748.24, 1509.71, 1948.49, 2441.75, 2724.43, 5308.17, 5996.54, 6557.98, 7774.28] },
]

/** A save from an older route, with Percy the same share of the way along the same leg of this one. */
export function onCurrentRoute(state: SaveState): SaveState {
  const now = roverRoute.stopDistances
  const routeLength = now.at(-1)
  const older = olderRoutes.find(({ saved }) => (state.routeLength === undefined ? saved === undefined : saved !== undefined && Math.abs(saved - state.routeLength) < 0.1))
  if (!older || state.routeLength === routeLength) return state
  const { stops } = older
  const { stop, distance } = state.rover
  const was = stops[stop + 1] - stops[stop]
  if (!(was > 0) || !(stop + 1 < now.length)) return { ...state, routeLength, rover: { ...state.rover, distance: now[stop] ?? distance } }
  const share = Math.min(1, Math.max(0, (distance - stops[stop]) / was))
  // A parked Percy sits on its stop exactly; the table is rounded.
  const along = share * was < 0.05 ? 0 : share
  return { ...state, routeLength, rover: { ...state.rover, distance: now[stop] + along * (now[stop + 1] - now[stop]) } }
}

function freshSave(): SaveState {
  return saveFromCampaign(createCampaign())
}

function isSaveState(value: unknown): value is SaveState {
  if (typeof value !== 'object' || value === null) return false
  const saved = value as Partial<SaveState>
  return (
    typeof saved.absSeconds === 'number' &&
    typeof saved.batteryWh === 'number' &&
    typeof saved.insight === 'number' &&
    Array.isArray(saved.missions) &&
    Array.isArray(saved.files) &&
    Array.isArray(saved.outbound) &&
    typeof saved.rover === 'object' &&
    saved.rover !== null &&
    Array.isArray(saved.owned) &&
    typeof saved.panelDust === 'number' &&
    Array.isArray(saved.carried) &&
    Array.isArray(saved.analyses) &&
    Array.isArray(saved.analysed ?? saved.materials) &&
    Array.isArray(saved.finds) &&
    Array.isArray(saved.messages)
  )
}

/** A stored save as this version has it, or null when it is too old or not one. */
function upgraded(stored: unknown, version: number | undefined): SaveState | null {
  if (!isSaveState(stored)) return null
  if (version === saveConfig.schemaVersion) return stored
  if (version === 4) return { ...withCurrentMissionIds(stored), schemaVersion: saveConfig.schemaVersion }
  return null
}

export const useSave = create<SaveState>()(
  persist(freshSave, {
    name: saveConfig.key,
    version: saveConfig.schemaVersion,
    storage,
    migrate: (persisted, version) => upgraded(persisted, version) ?? freshSave(),
    merge: (persisted, current) => (isSaveState(persisted) ? { ...current, ...onCurrentRoute(persisted) } : current),
    onRehydrateStorage: () => (state) => {
      if (!state || !isSaveState(state)) return
      for (const listener of rehydrateListeners) listener(state)
    },
  }),
)

// The creator returns state without calling `set`, so persist would not write
// until the first real change. Seed the key when the module loads.
useSave.setState(useSave.getState())

/** Where Ginny was parked when the resume point was written. `padYaw`: on Percy's deck pad; `y`: her feet's height (CraftSpawn). */
export type ResumePose = { x: number; z: number; yaw: number; padYaw?: number; y?: number }

export type ResumePoint = { schemaVersion: typeof saveConfig.schemaVersion; state: SaveState; craft: ResumePose }

function rawStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  if (typeof window === 'undefined') {
    return {
      getItem: (name) => memory.get(name) ?? null,
      setItem: (name, value) => {
        memory.set(name, value)
      },
      removeItem: (name) => {
        memory.delete(name)
      },
    }
  }
  return localStorage
}

/** Stores the resume point: the campaign at Ginny's latest safe landing and where she sits. */
export function writeResume(campaign: Campaign, craft: ResumePose): void {
  const point: ResumePoint = { schemaVersion: saveConfig.schemaVersion, state: saveFromCampaign(campaign), craft: { ...craft } }
  try {
    rawStorage().setItem(saveConfig.resumeKey, JSON.stringify(point))
  } catch {
    // Storage full or blocked: the save at Percy still holds.
  }
}

/** The stored resume point, or null when there is none or it is from another version. */
export function readResume(): ResumePoint | null {
  try {
    const text = rawStorage().getItem(saveConfig.resumeKey)
    if (!text) return null
    const point = JSON.parse(text) as { schemaVersion?: number; state?: unknown; craft?: ResumePose }
    const state = upgraded(point.state, point.schemaVersion)
    if (!state) return null
    const craft = soundSpawn(point.craft)
    if (!craft) return null
    return { schemaVersion: saveConfig.schemaVersion, craft, state: onCurrentRoute(state) }
  } catch {
    return null
  }
}

export function clearResume(): void {
  rawStorage().removeItem(saveConfig.resumeKey)
}

/** Wipes the stored game. The caller reloads the page so every store starts fresh. */
export function eraseSave(): void {
  useSave.persist.clearStorage()
  clearResume()
}
