import type { Campaign } from '../game/campaign.ts'
import { bearingTo, compassPoint } from '../game/compass.ts'
import { formatCompassDist } from '../game/finding.ts'
import { shotTarget, type MissionDef } from '../game/mission.ts'
import { clearedShare, washBand } from '../game/rotorWash.ts'
import { roverPose } from '../game/rover.ts'
import type { HudState } from './hud.ts'
import type { Readout } from './workReadout.ts'

const exactWithin = 20

/** The board's reading for dust being cleared: how far, then how high, then how much is gone. */
export function clearReadout(def: MissionDef, index: number, hud: HudState, live: Campaign): Readout {
  const shot = def.shots[index]
  const target = shotTarget(shot, roverPose(live.rover))
  if (!target || hud.crashed) return undefined
  const distance = Math.hypot(hud.craftX - target.x, hud.craftZ - target.z)
  if (distance > (shot.radius ?? 0)) {
    const coarse = formatCompassDist(distance)
    // Beside it a few metres decide it, so the last of the way reads exactly.
    const text = distance < exactWithin ? `${Math.ceil(distance)} m` : coarse === '<50' ? '<50 m' : coarse
    return { text: `${text} ${compassPoint(bearingTo(hud.craftX, hud.craftZ, target.x, target.z))}`, good: false }
  }
  if (!hud.airborne) return { text: 'Lift off', good: false }
  const { min, max } = washBand(shot)
  if (hud.agl > max) return { text: 'Hover lower', good: false }
  if (hud.agl < min) return { text: 'Too low', good: false }
  return { text: `${Math.floor(clearedShare(live, shot, def.id, index) * 100)}%`, good: true }
}
