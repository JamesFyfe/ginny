/**
 * Taking samples at resource deposits (src/config/deposits.ts): F inside a
 * deposit's circle with the right tool and room in the sample box: the scoop landed,
 * the drill landed or hovering low. The sample is carried and handed over like a
 * mission's, then goes straight into the store with no analysis (src/game/lab.ts).
 * Each deposit gives one sample, to a mission or to the store, then its stones fade away (src/scene/Deposits.tsx).
 */
import { missionTuning } from '../config/campaign.ts'
import { depositAt, deposits, depositDistance, depositsNear, storeTuning, type Deposit } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { Campaign } from './campaign.ts'
import { materialFound } from './lab.ts'
import { materialName } from './materials.ts'
import { missions, openMissions, openShots, patchFrame, type ShutterContext } from './mission.ts'
import { terrainHeight } from './terrain.ts'

/** What the game knows of the deposits: which are used up, and the missions that may still want one. */
export type DepositState = Pick<Campaign, 'deposits' | 'missionDeposits' | 'missions'>

/**
 * Whether a deposit still gives its one sample. The one laid out for a mission (`site`) is
 * back while a mission wants its material, even if it was taken before, so there is always
 * a patch left to find.
 */
export function depositRemaining(campaign: DepositState, deposit: Deposit): boolean {
  const taken = (campaign.deposits[deposit.id] ?? 0) > 0 || (campaign.missionDeposits ?? []).includes(deposit.id)
  return !taken || (deposit.site !== undefined && wantedMaterials(campaign.missions).includes(deposit.material))
}

/** Materials the open missions want any patch of, for a sample or a picture. */
export function wantedMaterials(states: Campaign['missions']): string[] {
  return openMissions(states, missions).flatMap(({ def, state }) => openShots(def, state).flatMap((index) => def.shots[index].patch ?? []))
}

/** The nearest patch with samples left to a camera at (x, z), of what a mission wants a picture of any patch of. */
export function framedPatch(campaign: DepositState, x: number, z: number): ShutterContext['framedPatch'] {
  const material = openMissions(campaign.missions, missions)
    .flatMap(({ def, state }) => openShots(def, state).map((index) => def.shots[index]))
    .find((shot) => shot.frame === patchFrame)?.patch
  if (material === undefined) return undefined
  const nearest = depositsNear(x, z, framedPatchMetres).find((deposit) => deposit.material === material && depositRemaining(campaign, deposit))
  return nearest && { material, x: nearest.x, z: nearest.z, label: 'the patch' }
}

/** A patch farther than this is not what the camera is on, m. */
const framedPatchMetres = 60

/** The deposit whose circle holds (x, z) and that still gives samples, or undefined. */
export function depositUnder(campaign: DepositState, x: number, z: number): Deposit | undefined {
  const deposit = depositAt(x, z)
  return deposit && depositRemaining(campaign, deposit) ? deposit : undefined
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
export function judgeDeposit(campaign: DepositState, deposit: Deposit, ctx: ShutterContext): DepositVerdict {
  if (ctx.crashed) return { ok: false, message: 'The helicopter is down.' }
  if (!depositRemaining(campaign, deposit)) return { ok: false, message: 'Already sampled. Find another patch.' }
  if (!(ctx.tools ?? []).includes(deposit.tool)) {
    return deposit.tool === 'drill'
      ? { ok: false, message: 'Needs the drill. Fit the Drill sampler in the workshop.' }
      : { ok: false, message: 'Needs the Sample scoop. Fit it in the workshop.' }
  }
  if ((ctx.freeSlots ?? 1) <= 0) return { ok: false, message: 'Hands full: land on Percy\'s pad and stop the rotors.' }
  if (!ctx.grounded && deposit.tool === 'scoop') return { ok: false, message: 'Land to use the scoop.' }
  if (!ctx.grounded) {
    if (!ctx.airborne) return { ok: false, message: 'Land or hover low to sample.' }
    if (ctx.agl > missionTuning.sampleReachAgl) {
      return { ok: false, message: `Too high for the arm. Land, or hover under ${missionTuning.sampleReachAgl} m.` }
    }
  }
  const distance = depositDistance(deposit, ctx.x, ctx.z)
  if (distance > deposit.radius) {
    return { ok: false, message: `The deposit is ${Math.round(distance)} m away, get within ${deposit.radius} m.` }
  }
  return { ok: true }
}

/** A mission took its sample here: the deposit is used up like any other. */
export function spendDeposit(campaign: Campaign, deposit: Deposit): Campaign {
  const used = campaign.missionDeposits ?? []
  return used.includes(deposit.id) ? campaign : { ...campaign, missionDeposits: [...used, deposit.id] }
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
    hint: `${materialFound(campaign, deposit.material) ? materialName(deposit.material) : 'Unknown sample'} in the sample box. Land on Percy's pad for automatic pickup.`,
    hintId: campaign.hintId + 1,
  }
}
