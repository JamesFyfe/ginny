import { create } from 'zustand'
import { campaignTuning } from '../config/campaign.ts'
import { timeTuning } from '../config/time.ts'
import { batteryFraction, fullBattery } from '../game/power.ts'
import { saveConfig } from '../config/tuning.ts'
import { beginInstall, powerFor } from '../game/upgrades.ts'
import { sandboxOn, workshopUpgrades } from './sandbox.ts'
import {
  callMeteorite,
  callStorm,
  campaignFromSave,
  cleanPanel,
  cloneCampaign,
  completeMissionNow,
  exploreAt,
  focusMission,
  planInstall,
  planSleep,
  sleepStep,
  handOverNow,
  stepCampaign,
  takePhoto,
  creditSavedPhotos,
  takeSampleNow,
  toggleLight,
  readMessages,
  hint,
  logNotice,
  logOffers,
  readLog,
  wakeFromSleep,
  type Campaign,
  type CampaignTick,
  type SleepGoal,
  type SleepRun,
} from '../game/campaign.ts'
import { jumpToMission } from '../game/missionJump.ts'
import { wakeFromEnding, withGift } from '../game/ending.ts'
import { closeDebrief, fileDebriefs } from '../game/debrief.ts'
import { discardMaterial } from '../game/lab.ts'
import type { CameraView, ShutterContext } from '../game/mission.ts'
import { dropWaypoint, tagDeposit } from '../game/waypoints.ts'
import { roverPose, spawnMoved, type CraftNearRover, type SpawnPose } from '../game/rover.ts'
import { readResume, saveFromCampaign, subscribeSaveRehydrate, useSave, writeResume, type ResumePose } from './save.ts'

type CampaignStore = {
  live: Campaign
  savePoint: Campaign
  /**
   * The campaign and Ginny's spot at her last liftoff: what a crash (or the restart
   * key) puts back. Null before the first flight, when the save point stands in.
   */
  flightStart: FlightStart | null
  spoolDown: boolean
  /** Board: show mission `id` and aim the shutter at it first. Allowed any time. */
  focus: (id: string) => void
  /** P: `photoId` is the gallery's id for the picture, so the board can show it again later. */
  shutter: (context: ShutterContext, photoId?: string) => void
  /** F, landed at a sample site: scoop or drill. */
  sample: (context: ShutterContext) => void
  /** Hand-over on Percy's pad. The tick also does this on its own. True when samples went over. */
  handOver: (onPad: boolean, rotorsStopped: boolean) => boolean
  /** The message card was closed: mark message `id` read. */
  readMessage: (id: string) => void
  tick: (tick: CampaignTick) => void
  /** The sleep being played forward, or null when awake. Ginny holds still while it runs. */
  sleep: SleepRun | null
  /**
   * Fall asleep toward `goal`: morning, a full battery, every file sent, Percy's
   * next stop or an analysis. The scene plays it with sleepTick.
   */
  startSleep: (goal: SleepGoal, roverDistance: number, onPad?: boolean) => void
  /**
   * One frame of the sleep: `realSeconds` of wall time, fast-forwarded. `onPad`: asleep on Percy's
   * deck pad. `pace`: during an install, Percy's drive speed as a share of full (sleepStep).
   */
  sleepTick: (realSeconds: number, roverDistance: number, onPad: boolean, craft?: CraftNearRover, pace?: number) => void
  /** Skip the rest of the sleep at once. */
  wake: (roverDistance: number, onPad: boolean) => void
  /** Playtest: finish mission `id` and pay it now. */
  completeMission: (id: string, onPad: boolean) => void
  /** Sandbox: go to mission `id`, forwards or back, with Percy where it waits for it. Saved at once. */
  jumpTo: (id: string) => void
  /** The ending is over: Ginny is back on the summit, changed (game/ending.ts). Saved at once. */
  finishEnding: () => void
  /** Bumps on every jump: the scene puts Ginny at her new spawn, and the board takes it as a fresh start. */
  jumps: number
  /**
   * Workshop: pay for an upgrade and start Percy's arm fitting it, or its radio sending it. The install
   * plays like a short sleep and the upgrade goes on at its end, which commits the save.
   */
  buy: (id: string) => void
  /** The arm's tool has reached Ginny: the fitting starts now. */
  installArrived: () => void
  /** Percy's arm has blown the dust off the panel. The scene plays the motion first. */
  clean: (onPad: boolean) => void
  /** Parked on Percy's deck pad: Ginny's spot becomes the restart point, and the save is refreshed. */
  noteVisit: (onPad: boolean, grounded: boolean, craft?: SpawnPose) => void
  /**
   * Parked safely anywhere (not crashed, not asleep): refresh the resume point, so a
   * reload puts Ginny back here with everything done so far. Throttled.
   */
  autosave: (craft: ResumePose) => void
  /** Ginny has just left the ground from `craft`: remember the campaign as it was, for a crash. */
  noteLiftoff: (craft: ResumePose) => void
  commit: () => void
  restore: () => void
  /**
   * The spot a restart or a load gave was blocked and Ginny is at `craft` instead: put that
   * in its place, so the next restart and the next reload start from there.
   */
  moveSpawn: (craft: ResumePose) => void
  /** Dismiss update `id` from the screen (it stays in the log), or every one. */
  dismiss: (id: number | 'all') => void
  /** The debrief window was closed: show the next one, if any. */
  closeDebrief: () => void
  /** Show a short hint for a key that did nothing. It fades; it is not logged. */
  notify: (text: string) => void
  /** L: switch the landing light, when one is fitted. */
  toggleLight: () => void
  /** The Resources window: throw a unit of `material` out of Percy's store, to make room. */
  discard: (material: string) => void
  /** Sandbox: a dust storm comes up now. */
  callStorm: () => void
  /** Sandbox: the meteorite comes down now. */
  callMeteorite: () => void
  /** The board showed the science team's messages. */
  readMessages: () => void
  /** Ginny is at (x, z), `agl` metres up: the map's explored mask grows round her. */
  explore: (x: number, z: number, agl: number) => void
  /** T in the onboard camera: set a waypoint in the middle of `view`, on the ground or a deposit, or take off the one there. */
  tag: (view: CameraView | undefined, scanned?: ReadonlySet<string>) => void
  /** The map: remove the waypoint called `key` (waypointKey). */
  removeWaypoint: (key: string) => void
}

/** Changes when a picture is kept or a saved photo counts for a mission. */
function photoMark(campaign: Campaign): string {
  const photos = campaign.photos ?? []
  return `${photos.length}:${photos[photos.length - 1]?.id ?? ''}:${photos.reduce((sum, item) => sum + (item.used?.length ?? 0), 0)}`
}

function diverged(live: Campaign, saved: Campaign): boolean {
  if (live.insight !== saved.insight) return true
  if (live.files.length !== saved.files.length || live.outbound.length !== saved.outbound.length) {
    return true
  }
  if (Math.abs(live.batteryWh - saved.batteryWh) > 0.02) return true
  if (Math.abs(live.absSeconds - saved.absSeconds) > 2) return true
  if (Math.abs(live.rover.distance - saved.rover.distance) > 0.5 || live.rover.stop !== saved.rover.stop) return true
  if (live.owned.length !== saved.owned.length) return true
  if (live.carried.length !== saved.carried.length || live.analyses.length !== saved.analyses.length) return true
  if (live.analysed.length !== saved.analysed.length || live.finds.length !== saved.finds.length) return true
  if (JSON.stringify(live.store) !== JSON.stringify(saved.store) || JSON.stringify(live.deposits) !== JSON.stringify(saved.deposits)) return true
  if (live.messages.length !== saved.messages.length || live.lightOn !== saved.lightOn) return true
  if (live.seen.length !== saved.seen.length || live.debriefs.length !== saved.debriefs.length) return true
  if (live.messages.filter((item) => item.read).length !== saved.messages.filter((item) => item.read).length) return true
  if (Math.abs(live.panelDust - saved.panelDust) > 0.01) return true
  if (live.legDamage !== saved.legDamage) return true
  if (JSON.stringify(live.cargo ?? null) !== JSON.stringify(saved.cargo ?? null)) return true
  if ((live.placed?.length ?? 0) !== (saved.placed?.length ?? 0)) return true
  if (live.explored !== saved.explored || live.identified.length !== saved.identified.length) return true
  if (JSON.stringify(live.waypoints) !== JSON.stringify(saved.waypoints)) return true
  if (photoMark(live) !== photoMark(saved)) return true
  if (live.spawn && spawnMoved(saved.spawn, live.spawn)) return true
  return live.missions.some(
    (mission, index) =>
      mission.status !== saved.missions[index]?.status ||
      mission.taken.length !== saved.missions[index]?.taken.length,
  )
}

/** The campaign as Ginny left the ground, and where she was parked. */
export type FlightStart = { campaign: Campaign; craft: ResumePose }

type Started = Pick<CampaignStore, 'live' | 'savePoint' | 'flightStart' | 'spoolDown' | 'sleep'>

function applySaved(saved: Campaign): Started {
  const point = cloneCampaign(withGift(saved))
  return { live: point, savePoint: cloneCampaign(point), flightStart: null, spoolDown: false, sleep: null }
}

/**
 * The save at Percy, with the resume point on top when it is as new or newer: the
 * live game picks up where Ginny last landed; a crash still restores the save at Percy.
 */
function startFrom(saved: Campaign): Started {
  const applied = applySaved(saved)
  const resume = readResume()
  if (!resume || resume.state.absSeconds < saved.absSeconds - 1) return applied
  const live = { ...withGift(campaignFromSave(resume.state)), spawn: { ...resume.craft } }
  resumeMark = { campaign: live, craft: { ...resume.craft }, at: 0 }
  // A crash before the first flight of this session goes back to where the game resumed.
  return { ...applied, live, flightStart: { campaign: cloneCampaign(live), craft: { ...resume.craft } } }
}

/** The last resume write: what it held and when (performance seconds). */
let resumeMark: { campaign: Campaign; craft: ResumePose; at: number } | null = null

/** Tests: forget the last resume write, so the next autosave is not throttled. */
export function forgetResumeMark(): void {
  resumeMark = null
}

function nowSeconds(): number {
  return typeof performance === 'undefined' ? Date.now() / 1000 : performance.now() / 1000
}

function storeResume(campaign: Campaign, craft: ResumePose) {
  writeResume(campaign, craft)
  resumeMark = { campaign, craft: { ...craft }, at: nowSeconds() }
}

/** Where the save point restarts Ginny: its parked spot, or the landing pad beside Percy. */
function spawnPose(campaign: Campaign): ResumePose {
  if (campaign.spawn) return { ...campaign.spawn }
  const percy = roverPose(campaign.rover)
  return { x: 0, z: 0, yaw: Math.atan2(-percy.x, -percy.z) }
}

/** The line after a crash restart: it says the charge it restarted with when that is low. */
export function restartNotice(saved: Campaign): string {
  const pct = Math.round(batteryFraction(saved.batteryWh, powerFor(saved)) * 100)
  if (pct >= campaignTuning.restartChargeHint * 100) return 'Back to just before your last flight.'
  return `Back to just before your last flight. Recharge before takeoff (${pct}%).`
}

/** Real seconds a sleep plays over: longer sleeps run longer, up to the cap at a sol. Installs run at the normal clock. */
export function sleepPlaySeconds(gameSeconds: number, goal?: SleepGoal): number {
  if (goal === 'install') return gameSeconds / timeTuning.clockRate

  const { sleepAnimShortGameSeconds, sleepAnimShortSeconds: short, sleepAnimMaxSeconds: high } = campaignTuning
  const root = (seconds: number) => Math.sqrt(Math.min(1, Math.max(0, seconds / timeTuning.solSeconds)))
  const shortRoot = root(sleepAnimShortGameSeconds)
  const played = short + ((high - short) * (root(gameSeconds) - shortRoot)) / (1 - shortRoot)
  return Math.max(campaignTuning.sleepAnimMinSeconds, played)
}

/**
 * How far through a sleep it has played, 0..1, `played` real seconds into `total`: the
 * fast-forward gathers speed over the first stretch and slows down over the last.
 */
export function sleepProgress(played: number, total: number): number {
  const { sleepAnimEaseInSeconds, sleepAnimEaseOutSeconds, sleepAnimEaseMaxShare } = campaignTuning
  if (played >= total) return 1
  if (!(played > 0)) return 0
  const rampIn = Math.min(sleepAnimEaseInSeconds, total * sleepAnimEaseMaxShare)
  const rampOut = Math.min(sleepAnimEaseOutSeconds, total * sleepAnimEaseMaxShare)
  // Speed follows a smoothstep up, a level run and a smoothstep down; each ramp covers half its length.
  const ramp = (x: number) => x * x * x - (x * x * x * x) / 2
  const covered =
    played < rampIn
      ? rampIn * ramp(played / rampIn)
      : played <= total - rampOut
        ? played - rampIn / 2
        : total - rampIn / 2 - rampOut / 2 - rampOut * ramp((total - played) / rampOut)
  return covered / (total - rampIn / 2 - rampOut / 2)
}

/** Game seconds the next `dt` real seconds of `run` cover: never slower than the clock runs awake. */
export function sleepSlice(run: SleepRun, dt: number): number {
  const awake = dt * timeTuning.clockRate
  // An install runs at the normal clock: the arm's work is the thing to watch.
  if (run.goal === 'install') return awake
  const played = (run.played ?? 0) + dt
  return Math.max(awake, run.seconds * sleepProgress(played, sleepPlaySeconds(run.seconds, run.goal)) - run.elapsed)
}

/** Sandbox: the battery never runs down. */
function topUp(live: Campaign): Campaign {
  if (!sandboxOn()) return live
  const full = fullBattery(powerFor(live))
  return live.batteryWh === full ? live : { ...live, batteryWh: full }
}

export const useCampaign = create<CampaignStore>((rawSet, get) => {
  // Every change to the live campaign queues a debrief for each mission it completed,
  // then files its new update (if any) in the log, and any new upgrades on offer. Last, saved
  // photos that fit an open step count for it.
  const set = (partial: Partial<CampaignStore>) => {
    if (!partial.live) {
      rawSet(partial)
      return
    }
    const before = get().live
    rawSet({ ...partial, live: creditSavedPhotos(logOffers(before, logNotice(before, fileDebriefs(before, partial.live)))) })
  }
  return {
  ...startFrom(campaignFromSave(useSave.getState())),
  focus: (id) => {
    set({ live: focusMission(get().live, id) })
  },
  shutter: (context, photoId) => {
    set({ live: takePhoto(get().live, context, photoId) })
  },
  sample: (context) => {
    set({ live: takeSampleNow(get().live, context) })
  },
  handOver: (onPad, rotorsStopped) => {
    const before = get().live
    const live = handOverNow(before, onPad, rotorsStopped)
    set({ live })
    return live.carried.length < before.carried.length
  },
  readMessage: (id) => {
    const live = get().live
    if (!live.messages.some((item) => item.id === id && !item.read)) return
    set({ live: { ...live, messages: live.messages.map((item) => (item.id === id ? { ...item, read: true } : item)) } })
  },
  tick: (tick) => {
    set({ live: topUp(stepCampaign(get().live, tick)) })
  },
  sleep: null,
  startSleep: (goal, roverDistance, onPad = false) => {
    if (get().sleep) return
    const run = planSleep(get().live, goal, roverDistance, onPad)
    if (!run) return
    set({ sleep: run, spoolDown: true })
  },
  sleepTick: (realSeconds, roverDistance, onPad, craft, pace) => {
    const run = get().sleep
    if (!run) return
    const dt = Math.min(Math.max(realSeconds, 0), 0.1)
    const playing = { ...run, played: (run.played ?? 0) + dt }
    const step = sleepStep(get().live, playing, sleepSlice(run, dt), roverDistance, craft, onPad, pace)
    if (!step.done) {
      set({ live: step.campaign, sleep: step.run })
      return
    }
    set({ live: wakeFromSleep(step.campaign, step.run, roverDistance), sleep: null, spoolDown: true })
    if (onPad) get().commit()
  },
  wake: (roverDistance, onPad) => {
    const run = get().sleep
    if (!run) return
    // An install skips to its end (the upgrade must be fitted); a sleep stops where it is.
    const step = run.goal === 'install' ? sleepStep(get().live, { ...run, reaching: undefined }, run.seconds, roverDistance, undefined, onPad) : { campaign: get().live, run }
    set({ live: wakeFromSleep(step.campaign, step.run, roverDistance), sleep: null, spoolDown: true })
    if (onPad) get().commit()
  },
  completeMission: (id, onPad) => {
    set({ live: completeMissionNow(get().live, id) })
    if (onPad) get().commit()
  },
  jumps: 0,
  jumpTo: (id) => {
    if (!sandboxOn()) return
    const live = jumpToMission(get().live, id)
    if (live === get().live) return
    // Past the set above: the missions it finishes open no debriefs and make no news.
    rawSet({ live, sleep: null, spoolDown: true, jumps: get().jumps + 1 })
    get().commit()
  },
  finishEnding: () => {
    const live = wakeFromEnding(get().live)
    set({ live, sleep: null, spoolDown: true, jumps: get().jumps + 1 })
    get().commit()
  },
  buy: (id) => {
    if (get().sleep) return
    const started = beginInstall(get().live, id, workshopUpgrades())
    if (!started.ok) {
      set({ live: started.campaign })
      return
    }
    const run = planInstall(started.campaign, id)
    // The fitting waits for the arm to get to her (installArrived). An upload needs no arm.
    set({ live: started.campaign, sleep: run && (run.software ? run : { ...run, reaching: 0 }), spoolDown: true })
  },
  installArrived: () => {
    const run = get().sleep
    if (run?.goal === 'install' && run.reaching != null) set({ sleep: { ...run, reaching: undefined } })
  },
  clean: (onPad) => {
    set({ live: cleanPanel(get().live) })
    if (onPad) get().commit()
  },
  noteVisit: (onPad, grounded, craft) => {
    if (!grounded || !onPad) return
    if (craft && spawnMoved(get().live.spawn, craft)) set({ live: { ...get().live, spawn: { ...craft } } })
    if (!diverged(get().live, get().savePoint)) return
    get().commit()
  },
  autosave: (craft) => {
    if (get().sleep) return
    const live = get().live
    const mark = resumeMark
    if (mark && nowSeconds() - mark.at < saveConfig.resumeEverySeconds) return
    if (mark && !diverged(live, mark.campaign) && !spawnMoved(mark.craft, craft)) return
    storeResume(cloneCampaign(live), craft)
  },
  noteLiftoff: (craft) => {
    if (get().sleep) return
    const campaign = { ...cloneCampaign(get().live), spawn: { ...craft } }
    set({ flightStart: { campaign, craft: { ...craft } } })
    // A reload mid-flight lands where a crash would: back on the ground here.
    storeResume(cloneCampaign(campaign), craft)
  },
  commit: () => {
    const saved = { ...cloneCampaign(get().live), notice: '', noticeId: 0 }
    // Saved parked: a crash before the next flight comes back here, never to before it.
    set({ savePoint: saved, flightStart: { campaign: cloneCampaign(saved), craft: spawnPose(saved) } })
    useSave.setState(saveFromCampaign(saved))
    storeResume(saved, spawnPose(saved))
  },
  restore: () => {
    const noticeId = get().live.noticeId + 1
    // Back to the last liftoff; before any flight, the save point. Ginny goes back
    // to where she took off: on Percy's pad if that is where she left, even if Percy
    // has moved since, otherwise the ground spot she was parked on.
    const start = get().flightStart
    const from = start ? start.campaign : get().savePoint
    const craft = start ? start.craft : from.spawn
    const point = { ...from, spawn: craft ? { ...craft } : null }
    // The log runs on through a crash: what happened still happened, and the restart joins it.
    // A debrief already closed stays closed; one for a mission the crash undid goes (it will come again).
    const done = (id: string) => point.missions.some((item) => item.id === id && item.status === 'complete')
    const debriefs = cloneCampaign(get().live).debriefs.filter((item) => done(item.missionId))
    const live = { ...cloneCampaign(point), log: get().live.log.map((item) => ({ ...item })), debriefs, notice: restartNotice(point), logOnly: false, noticeId }
    set({ live, spoolDown: true, sleep: null })
    // A reload after a crash must not undo the crash.
    storeResume(cloneCampaign(point), spawnPose(point))
  },
  moveSpawn: (craft) => {
    const start = get().flightStart
    if (start) {
      set({ flightStart: { campaign: { ...start.campaign, spawn: { ...craft } }, craft: { ...craft } } })
    } else {
      const savePoint = { ...get().savePoint, spawn: { ...craft } }
      set({ savePoint })
      useSave.setState(saveFromCampaign(savePoint))
    }
    const live = { ...get().live, spawn: { ...craft } }
    set({ live })
    storeResume(cloneCampaign(live), craft)
  },
  notify: (text) => {
    set({ live: hint(get().live, text) })
  },
  toggleLight: () => {
    set({ live: toggleLight(get().live) })
  },
  discard: (material) => {
    set({ live: discardMaterial(get().live, material) })
  },
  callStorm: () => {
    set({ live: callStorm(get().live) })
  },
  callMeteorite: () => {
    set({ live: callMeteorite(get().live) })
  },
  readMessages: () => {
    set({ live: readMessages(get().live) })
  },
  explore: (x, z, agl) => {
    const live = exploreAt(get().live, x, z, agl)
    if (live !== get().live) set({ live })
  },
  tag: (view, scanned) => {
    set({ live: tagDeposit(get().live, view, scanned) })
  },
  removeWaypoint: (key) => {
    const live = dropWaypoint(get().live, key)
    if (live !== get().live) set({ live })
  },
  dismiss: (id) => {
    set({ live: readLog(get().live, id) })
  },
  closeDebrief: () => {
    set({ live: closeDebrief(get().live) })
  },
}})

subscribeSaveRehydrate((saved) => {
  useCampaign.setState(startFrom(campaignFromSave(saved)))
})
