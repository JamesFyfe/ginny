import { washTuning } from '../config/rotorWash.ts'
import type { Campaign, CampaignTick } from './campaign.ts'
import { rotorsTurning } from './flight.ts'
import { shotDistance, type ShotDef } from './mission.ts'
import { roverPose } from './rover.ts'
import { openWork, setWork, workDone, type WorkResult } from './work.ts'

/**
 * Dust cleared by hovering low: "clear" steps. The step's progress (Campaign.work) is seconds
 * of clearing at full pace. It grows while Ginny is in the air, rotors turning, inside the
 * step's radius and height band, faster lower down, and never falls: cleared dust stays
 * cleared. There is no rule about speed. The radius is a few metres, so she is out of it in a
 * second unless she hovers, and drifting round a boulder is the natural way to clear its foot.
 */

/** What clearing needs to know about Ginny, from the tick or from the HUD. */
export type WashCraft = { x: number; z: number; agl: number; rotorSpeed: number; airborne: boolean }

/** The heights a clear step works between, m above the ground. */
export function washBand(shot: Pick<ShotDef, 'minAgl' | 'maxAgl'>): { min: number; max: number } {
  return { min: shot.minAgl ?? washTuning.minAgl, max: shot.maxAgl ?? washTuning.maxAgl }
}

/** How fast this step clears from where Ginny is: 0 not at all, topRate at the top of its band, 1 at the bottom. */
export function washRate(shot: ShotDef, craft: WashCraft, rover: { x: number; z: number }): number {
  if (!craft.airborne || !rotorsTurning(craft.rotorSpeed)) return 0
  const { min, max } = washBand(shot)
  if (craft.agl < min || craft.agl > max) return 0
  const distance = shotDistance(shot, { x: craft.x, z: craft.z, rover })
  if (distance == null || distance > (shot.radius ?? 0)) return 0
  return 1 - (1 - washTuning.topRate) * ((craft.agl - min) / (max - min))
}

/** Share of a clear step's dust that is gone, 0..1: all of it once the step is done, and once its mission is. */
export function clearedShare(campaign: Pick<Campaign, 'missions' | 'work'>, shot: ShotDef | undefined, missionId: string, index: number): number {
  const state = campaign.missions.find((mission) => mission.id === missionId)
  if (state?.status === 'complete' || state?.taken.includes(index)) return 1
  if (shot?.work?.kind !== 'clear') return 0
  return Math.min(1, workDone(campaign, missionId, index) / shot.work.seconds)
}

/** The fastest any open step is being cleared right now, 0..1: how hard the scene shows the dust flying. */
export function clearingNow(campaign: Pick<Campaign, 'missions' | 'rover'>, craft: WashCraft): number {
  const open = openWork(campaign, 'clear')
  if (open.length === 0) return 0
  const rover = roverPose(campaign.rover)
  return Math.max(...open.map(({ shot }) => washRate(shot, craft, rover)))
}

export function stepRotorWash(campaign: Campaign, tick: CampaignTick): WorkResult {
  if (!tick.craft || tick.airborne !== true) return { campaign, done: [] }
  const craft: WashCraft = {
    x: tick.craft.x,
    z: tick.craft.z,
    agl: tick.agl ?? tick.craft.agl,
    rotorSpeed: tick.rotorSpeed ?? 0,
    airborne: true,
  }
  let next = campaign
  const done: WorkResult['done'] = []
  for (const { def, index, shot, step } of openWork(campaign, 'clear')) {
    const rate = washRate(shot, craft, roverPose(campaign.rover))
    if (rate <= 0) continue
    const seconds = Math.min(step.seconds, workDone(next, def.id, index) + rate * tick.dt)
    next = setWork(next, def.id, index, seconds)
    if (seconds >= step.seconds - 1e-6) done.push({ def, index })
  }
  return { campaign: next, done }
}
