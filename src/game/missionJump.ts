/**
 * Sandbox: jumps to any mission on the path, forwards or back. Everything before it counts as
 * done, it and everything after it is still to do, and Percy stands where it waits for that
 * mission, with Ginny beside it or on its pad. Pure: the store saves it (state/campaign.ts).
 */
import { depositById } from '../config/deposits.ts'
import { meteoriteTuning } from '../config/meteorite.ts'
import { earthPhotoTuning } from '../config/earthPhoto.ts'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { timeTuning } from '../config/time.ts'
import { refreshMissions, type Campaign, type CraftSpawn } from './campaign.ts'
import { nextEarthEvening } from './earthSky.ts'
import { findById } from './finds.ts'
import type { MeteoriteState } from './meteorite.ts'
import { missionById, missions, type MissionDef, type MissionState } from './mission.ts'
import { nextCrossing } from './phobosSun.ts'
import { fullBattery } from './power.ts'
import { currentHold, roverPoseAt, roverRoute, type RoverState } from './rover.ts'
import { messageDefs, type StoryEvent } from './story.ts'
import { finishInstall, isOwned, missingPrerequisite, missionTools, powerFor, upgradeById } from './upgrades.ts'

/** Metres of slack in telling whether Percy has reached a point on its route. */
const slack = 1e-3

/** The campaign with mission `id` just opened. The same campaign when there is no such mission. */
export function jumpToMission(campaign: Campaign, id: string): Campaign {
  const at = missions.findIndex((def) => def.id === id)
  if (at < 0) return campaign
  const target = missions[at]
  const before = missions.slice(0, at)
  const ahead = missions.slice(at)
  const aheadIds = new Set(ahead.map((def) => def.id))
  const wasDone = new Set(campaign.missions.filter((state) => state.status === 'complete').map((state) => state.id))

  const rover = roverFor(before, target)
  const finds = findsBy(rover, before, target)
  const reopened = new Set(ahead.flatMap((def) => def.sample?.material ?? []))
  const surveys = new Set(ahead.flatMap((def) => def.shots.flatMap((shot) => (shot.work?.kind === 'trace' ? [shot.work.survey] : []))))
  // Paid for what the jump finishes, and paid back for what it opens again, so going to and fro earns nothing.
  const paid = before.reduce((sum, def) => sum + (wasDone.has(def.id) ? 0 : def.insight), 0)
  const owed = ahead.reduce((sum, def) => sum + (wasDone.has(def.id) ? def.insight : 0), 0)

  const moved: Campaign = {
    ...campaign,
    absSeconds: clockFor(target, campaign.absSeconds),
    insight: Math.max(0, campaign.insight + paid - owed),
    missions: missions.map((def) => stateFor(def, aheadIds.has(def.id), campaign.missions)),
    rover,
    finds,
    analysed: before.flatMap((def) => def.sample?.id ?? []),
    messages: [
      ...campaign.messages.filter((item) => !comesAgain(item.id, target, rover, finds, aheadIds)),
      ...rescueCall(target, campaign.absSeconds),
    ],
    // Only what was collected outside missions is still in the box and the lab.
    carried: campaign.carried.filter((item) => item.depositId != null),
    analyses: campaign.analyses.filter((item) => item.depositId != null),
    missionDeposits: (campaign.missionDeposits ?? []).filter((deposit) => !reopened.has(depositById(deposit)?.material ?? '')),
    files: [],
    outbound: [],
    work: Object.fromEntries(Object.entries(campaign.work ?? {}).filter(([key]) => missionById(before, key.split('/')[0]) != null)),
    surveys: Object.fromEntries(Object.entries(campaign.surveys ?? {}).filter(([survey]) => !surveys.has(survey))),
    placed: (campaign.placed ?? []).filter((item) => !aheadIds.has(item.missionId)),
    cargo: null,
    photos: campaign.photos?.map((photo) => (photo.used ? { ...photo, used: photo.used.filter((used) => !aheadIds.has(used)) } : photo)),
    seen: campaign.seen.filter((seen) => !aheadIds.has(seen)),
    focus: id,
    debriefs: [],
    missionSpend: {},
    meteorite: meteoriteFor(target, finds, campaign),
    // Clear air, and no dust still owed to Percy's cameras.
    storms: campaign.storms ? { count: campaign.storms.count, wait: campaign.storms.wait, at: null, fromDeg: campaign.storms.fromDeg } : undefined,
    spawn: spawnBy(rover),
    landed: true,
    peakAgl: 0,
    listened: undefined,
    collecting: undefined,
    chargeLink: undefined,
    besideIdle: undefined,
    percyCalled: undefined,
    visitLatch: undefined,
  }
  const equipped = equip(moved, before, target)
  return refreshMissions({ ...equipped, batteryWh: fullBattery(powerFor(equipped)) })
}

function stateFor(def: MissionDef, ahead: boolean, states: readonly MissionState[]): MissionState {
  if (ahead) return { id: def.id, status: 'locked', taken: [], availableAt: null }
  const known = states.find((state) => state.id === def.id)
  if (known?.status === 'complete') return known
  // Opened long ago: what lives by a mission's clock (the dust devil) is over.
  return { id: def.id, status: 'complete', taken: def.shots.map((_, index) => index), availableAt: 0 }
}

/** Percy where it waits for `target`: at its hold, or where an urgent event stops it. */
function roverFor(before: readonly MissionDef[], target: MissionDef): RoverState {
  const event = target.urgent ? roverRoute.urgent.find((item) => target.finds.includes(item.find)) : undefined
  const distance = event ? event.distance : holdFor(before, target)
  const stop = roverRoute.stopDistances.findLastIndex((reached) => reached <= distance + slack)
  return { distance, stop, ...(target.urgent === 'rescue' ? { stuck: target.finds[0] } : {}) }
}

/** An urgent mission with no place of its own finds Percy where the last mission left it. */
function holdFor(before: readonly MissionDef[], target: MissionDef): number {
  const chain = before.filter((def) => !def.urgent)
  const current = target.urgent ? chain[chain.length - 1] : target
  return currentHold(
    missions.map((def) => ({
      id: def.id,
      status: def.id === current?.id ? 'available' : chain.includes(def) ? 'complete' : 'locked',
    })),
  ).distance
}

/** Finds Percy has driven past, and those the missions done and the one opening came from. */
function findsBy(rover: RoverState, before: readonly MissionDef[], target: MissionDef): string[] {
  return [
    ...new Set([
      // A science stop Percy stands at is still to be worked; an urgent event there has happened.
      ...roverRoute.science.flatMap((site) => (site.find && site.distance < rover.distance - slack ? [site.find] : [])),
      ...roverRoute.urgent.flatMap((site) => (site.distance <= rover.distance + slack ? [site.find] : [])),
      ...[...before, target].flatMap((def) => def.finds),
    ]),
  ]
}

/** A message from something the jump has undone: it goes, so it can be sent again. */
function comesAgain(id: string, target: MissionDef, rover: RoverState, finds: readonly string[], ahead: ReadonlySet<string>): boolean {
  const unanalysed = (sampleId: string) => missions.some((def) => ahead.has(def.id) && def.sample?.id === sampleId)
  if (id.startsWith('find-')) {
    const find = id.slice('find-'.length)
    return !finds.includes(find) || target.finds.includes(find)
  }
  if (id.startsWith('analysis-')) return unanalysed(id.slice('analysis-'.length))
  const on: StoryEvent | undefined = messageDefs.find((def) => def.id === id)?.on
  if (on?.kind === 'mission-complete') return ahead.has(on.id)
  if (on?.kind === 'analysis-done') return unanalysed(on.sampleId)
  if (on?.kind === 'find') return !finds.includes(on.id)
  if (on?.kind === 'stop-reached') return on.stop > rover.stop
  return false
}

/** What Percy says as a rescue opens. Fleeting events announce themselves (refreshMissions). */
function rescueCall(target: MissionDef, at: number): Campaign['messages'] {
  if (target.urgent !== 'rescue') return []
  return target.finds.flatMap((find) => {
    const text = findById(find)?.text
    return text ? [{ id: `find-${find}`, text, at, read: false }] : []
  })
}

/** Ginny on Percy's pad, or on the ground beside Percy as in a new game while it has yet to leave the start. */
function spawnBy(rover: RoverState): CraftSpawn | null {
  if (rover.distance <= slack) return null
  const { x, z, yaw } = roverPoseAt(rover.distance)
  return { x, z, yaw, padYaw: 0 }
}

/** The clock runs on to just before a crossing for the mission that films one, and to late in the day for the picture of Earth. */
function clockFor(target: MissionDef, now: number): number {
  if (target.id === earthPhotoTuning.mission) {
    const evening = nextEarthEvening(now + earthPhotoTuning.lead)
    return evening ? Math.max(now, evening.start - earthPhotoTuning.lead) : now
  }
  if (target.id !== phobosSunTuning.mission) return now
  const crossing = nextCrossing(now + phobosSunTuning.lead)
  return crossing ? crossing.start - phobosSunTuning.lead : now
}

/** Down moments ago for its own mission, with the dust still up; long down after it; and still to fall before it. */
function meteoriteFor(target: MissionDef, finds: readonly string[], { meteorite, absSeconds }: Campaign): MeteoriteState | undefined {
  if (!finds.includes(meteoriteTuning.find)) return undefined
  if (target.id === meteoriteTuning.mission) return { at: absSeconds - meteoriteTuning.missionAfter * timeTuning.clockRate }
  return meteorite && meteorite.at < absSeconds ? meteorite : { at: absSeconds - timeTuning.solSeconds }
}

/** Fits every tool the missions so far and `target` need, and takes off the ones still to be fitted as a step. */
function equip(campaign: Campaign, before: readonly MissionDef[], target: MissionDef): Campaign {
  const later = missions.slice(before.length).flatMap((def) => def.shots.flatMap((shot) => shot.installId ?? []))
  let next: Campaign = { ...campaign, owned: campaign.owned.filter((id) => !later.includes(id)) }
  for (const id of [...before.flatMap(missionTools), ...target.upgrades]) {
    const tool = upgradeById(id)
    while (tool && !isOwned(next, id)) next = finishInstall(next, (missingPrerequisite(next, tool) ?? tool).id)
  }
  return next
}
