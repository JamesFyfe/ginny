/**
 * Taking samples at resource deposits (src/config/deposits.ts): F inside a
 * deposit's circle, landed or hovering low, with the right tool and room in the
 * sample box. The sample is carried and handed over like a mission's
 * (src/game/lab.ts); each deposit gives `uses` samples.
 */
import { missionTuning } from '../config/campaign.ts'
import { deposits, depositDistance, storeTuning, type Deposit } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { Campaign } from './campaign.ts'
import { materialName } from './materials.ts'
import type { ShutterContext } from './mission.ts'
import { terrainHeight } from './terrain.ts'

/** Samples a deposit still gives. */
export function depositRemaining(campaign: Pick<Campaign, 'deposits'>, deposit: Deposit): number {
  return Math.max(0, deposit.uses - (campaign.deposits[deposit.id] ?? 0))
}

/**
 * The point to frame or check line of sight to: the middle of the deposit, a little
 * above its ground. Its size across is depositSize (config/deposits.ts).
 */
export function depositSubject(deposit: Deposit): { x: number; y: number; z: number } {
  return { x: deposit.x, y: terrainHeight(deposit.x, deposit.z, terrainTuning) + storeTuning.subjectHeight, z: deposit.z }
}

export type DepositVerdict = { ok: true } | { ok: false; message: string }

/** Whether F would take a sample at `deposit` right now, and why not. Same order as a mission's sample shot. */
export function judgeDeposit(campaign: Pick<Campaign, 'deposits'>, deposit: Deposit, ctx: ShutterContext): DepositVerdict {
  if (ctx.crashed) return { ok: false, message: 'The helicopter is down.' }
  if (depositRemaining(campaign, deposit) <= 0) return { ok: false, message: 'Nothing left here worth sampling.' }
  if (!(ctx.tools ?? []).includes(deposit.tool)) {
    return deposit.tool === 'drill'
      ? { ok: false, message: 'Needs the drill: this is rock or ice. Percy can fit the Drill sampler.' }
      : { ok: false, message: 'Needs the Sample scoop. Percy can fit one at its workshop.' }
  }
  if ((ctx.freeSlots ?? 1) <= 0) return { ok: false, message: 'Hands full: land on Percy\'s pad and stop the rotors.' }
  if (!ctx.grounded) {
    if (!ctx.airborne) return { ok: false, message: 'Land or hover low. Samples are taken with the side arm.' }
    if (ctx.agl > missionTuning.sampleReachAgl) {
      return { ok: false, message: `Too high for the arm. Land, or hover under ${missionTuning.sampleReachAgl} m.` }
    }
  }
  const distance = depositDistance(deposit, ctx.x, ctx.z)
  if (distance > deposit.radius) {
    return { ok: false, message: `${materialName(deposit.material)} is ${Math.round(distance)} m away, get within ${deposit.radius} m.` }
  }
  return { ok: true }
}

/** How far from a deposit F still explains a refusal, as a multiple of its radius plus metres. */
const liningUp = { times: 2, plus: 10 }

/** The deposit nearest Ginny that she could be lining up a sample at, or undefined. */
export function depositInView(x: number, z: number): Deposit | undefined {
  let best: Deposit | undefined
  let bestDistance = Infinity
  for (const deposit of deposits) {
    const distance = depositDistance(deposit, x, z)
    if (distance > deposit.radius * liningUp.times + liningUp.plus || distance >= bestDistance) continue
    best = deposit
    bestDistance = distance
  }
  return best
}

/** F at a deposit: Ginny now carries a sample of its material. Call only when judgeDeposit says ok. */
export function takeDepositSample(campaign: Campaign, deposit: Deposit): Campaign {
  return {
    ...campaign,
    carried: [...campaign.carried, { sampleId: deposit.material, missionId: '', depositId: deposit.id }],
    deposits: { ...campaign.deposits, [deposit.id]: (campaign.deposits[deposit.id] ?? 0) + 1 },
    hint: `${materialName(deposit.material)} in the sample box. Stop the rotors on Percy's pad for automatic pickup.`,
    hintId: campaign.hintId + 1,
  }
}
