import { winchRules, winchTuning } from '../config/winch.ts'
import type { Campaign } from '../game/campaign.ts'
import type { MissionDef, ShotDef } from '../game/mission.ts'
import { hasWinch } from '../game/upgrades.ts'
import { loadDistance, loadShare, placedFor, probeState } from '../game/winch.ts'
import { workDone } from '../game/work.ts'
import type { WorkStep } from '../game/workSteps.ts'
import type { HudState } from './hud.ts'
import type { Readout } from './workReadout.ts'

const todo = (text: string): Readout => ({ text, good: false })
const good = (text: string): Readout => ({ text, good: true })

type Step = Extract<WorkStep, { kind: 'winch' }>
type Hud = Pick<HudState, 'winch' | 'onPad' | 'rotor' | 'airborne' | 'craftX' | 'craftZ'>

/** The board's reading for a winch job. */
export function winchReadout(def: MissionDef, index: number, hud: Hud, live: Campaign): Readout {
  const shot = def.shots[index]
  const step = shot.work
  if (step?.kind !== 'winch') return undefined
  if (!hasWinch(live.owned)) return todo('Needs the winch')
  const standing = placedFor(live, def.id, step.cargo)
  if (step.job === 'overnight' && standing) return good('Wait for morning')
  if (step.job === 'collect' && standing) return hookReadout(standing, hud)
  if (live.cargo?.missionId !== def.id) return loadReadout(hud, live)
  // Nothing standing out there (an older save): the one she carries goes where the mission sets it.
  const place = step.job === 'set' || step.job === 'probe' ? shot : (def.shots.find((item) => item.work?.kind === 'winch' && item.work.job === 'set') ?? shot)
  return step.job === 'probe' ? probeReadout(def, index, shot, step, hud, live) : setReadout(place, hud)
}

function loadReadout(hud: Hud, live: Campaign): Readout {
  if (!hud.onPad) return todo("Load at Percy's pad")
  return hud.rotor > 0 ? todo('Stop rotors to load') : good(`Loading ${Math.round(loadShare(live) * 100)}%`)
}

const away = (metres: number) => (metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`)

/** Near enough that the load, not Ginny, is what to steer by, m past the circle. */
const closeBy = 15

function setReadout(shot: ShotDef, hud: Hud): Readout {
  const radius = shot.radius ?? 0
  const at = hud.winch ?? { x: hud.craftX, z: hud.craftZ }
  const distance = loadDistance(at, shot)
  if (distance > radius + closeBy) return todo(away(distance))
  if (!hud.airborne || !hud.winch) return todo('Lower it from the air')
  if (distance > radius) return todo(`${(distance - radius).toFixed(1)} m to the circle`)
  if (!hud.winch.resting) return hud.winch.height > 0.3 ? todo(lowerText(hud.winch)) : todo('Hold B')
  return hud.winch.speed < winchRules.gentle ? good('Hold still') : todo('Let it settle')
}

/** The line reaches this far; higher than that she has to come down first. */
function lowerText(winch: NonNullable<HudState['winch']>): string {
  const left = winchTuning.maxLength - winch.length
  return winch.height > left + 0.3 ? `Descend ${(winch.height - left).toFixed(1)} m, hold B` : `${winch.height.toFixed(1)} m to go, hold B`
}

function probeReadout(def: MissionDef, index: number, shot: ShotDef, step: Step, hud: Hud, live: Campaign): Readout {
  const at = hud.winch ?? { x: hud.craftX, z: hud.craftZ }
  const distance = loadDistance(at, shot)
  if (distance > (shot.radius ?? 0) + closeBy || !hud.winch) return todo(away(distance))
  if (!hud.airborne) return todo('Lower it from the air')
  const left = Math.max(1, Math.ceil(step.seconds - workDone(live, def.id, index)))
  switch (probeState(live, shot, hud.winch)) {
    case 'away':
      return todo('Over the opening')
    case 'above':
      return todo('Lower (hold B)')
    case 'wall':
      return todo('Off the side')
    case 'day':
      return todo('Wait until dark')
    case 'dark':
      return todo('Light on (L)')
    case 'held':
      return good(`Hold still ${left} s`)
  }
}

function hookReadout(standing: { x: number; z: number }, hud: Hud): Readout {
  const at = hud.winch ?? { x: hud.craftX, z: hud.craftZ }
  const distance = Math.hypot(at.x - standing.x, at.z - standing.z)
  if (distance > closeBy) return todo(away(distance))
  if (!hud.airborne) return todo('Hook it from the air')
  if (distance > winchRules.hookReach) return todo(`${distance.toFixed(1)} m to the ring`)
  return todo('Hook it (hold B)')
}
