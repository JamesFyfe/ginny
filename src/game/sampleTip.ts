/**
 * The HUD's tip at a resource (docs/resources.md): F to collect, for a mission's sample
 * or a deposit, or what is in the way when the tool is missing or the sample box is
 * full. Judged by the same rules as F itself (takeSampleNow), so the tip never lies.
 * Hovering where she only has to land says nothing.
 */
import { equipContext, shutterHit, type Campaign } from './campaign.ts'
import { depositInView, judgeDeposit } from './deposits.ts'
import { depositName } from './lab.ts'
import { missionTuning } from '../config/campaign.ts'
import { judgeShot, missions, openMissions, openShots, type ShutterContext } from './mission.ts'

export type SampleTip =
  /** F takes `name` right now, with this tool. */
  | { ready: true; tool: 'scoop' | 'drill'; name: string }
  /** She is over `name`, but Ginny lacks the tool or the room. */
  | { ready: false; name: string; message: string }

export function sampleTip(campaign: Campaign, shutter: ShutterContext): SampleTip | null {
  if (shutter.crashed) return null
  const hit = shutterHit(campaign, shutter, 'sample')
  if (hit) return { ready: true, tool: hit.def.shots[hit.index].sample!, name: hit.def.sample?.name ?? hit.def.title }
  const ctx = equipContext(campaign, shutter)
  const deposit = depositInView(ctx.x, ctx.z)
  const verdict = deposit ? judgeDeposit(campaign, deposit, ctx) : null
  if (deposit && verdict?.ok) return { ready: true, tool: deposit.tool, name: depositName(campaign, deposit.material) }

  // Not now, even with her feet down. With every tool and an empty box, would it work from here? Then only those are in the way.
  const low = ctx.airborne && ctx.agl <= missionTuning.sampleReachAgl
  const landed: ShutterContext = low ? { ...ctx, airborne: false, grounded: true } : ctx
  const equipped: ShutterContext = { ...landed, tools: ['scoop', 'drill'], freeSlots: 1 }
  for (const { def, state } of openMissions(campaign.missions, missions)) {
    for (const index of openShots(def, state)) {
      const shot = def.shots[index]
      if (!shot.sample || !judgeShot(shot, equipped).ok) continue
      const refusal = judgeShot(shot, landed)
      if (!refusal.ok) return { ready: false, name: def.sample?.name ?? def.title, message: refusal.message }
    }
  }
  if (!deposit || !judgeDeposit(campaign, deposit, equipped).ok) return null
  const refusal = judgeDeposit(campaign, deposit, landed)
  return refusal.ok ? null : { ready: false, name: depositName(campaign, deposit.material), message: refusal.message }
}
