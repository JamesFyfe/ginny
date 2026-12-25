import { equipContext, type Campaign } from '../game/campaign.ts'
import { bearingTo, compassPoint } from '../game/compass.ts'
import { formatCompassDist } from '../game/finding.ts'
import { judgeShot, phobosFrame, shotRadius, shotTarget, type MissionDef, type ShotDef, type ShotRefusal } from '../game/mission.ts'
import { crossingToFilm } from '../game/phobosMission.ts'
import { realSecondsUntil } from '../game/phobosSun.ts'
import { roverActivity, roverPose } from '../game/rover.ts'
import { filmHeld } from '../game/video.ts'
import { openWork, type OpenWork } from '../game/work.ts'
import { hudShutterContext, type HudState } from './hud.ts'
import { recordingNow } from './recording.ts'
import { roverDriving } from './roverRig.ts'
import type { Readout } from './workReadout.ts'

/** Why a clip does not count right now, in the board's few words. */
const brief: Partial<Record<ShotRefusal, string>> = {
  land: 'Land',
  'lift-off': 'Lift off',
  'too-far': 'Fly closer',
  'too-low': 'Climb',
  'too-high': 'Fly lower',
  'too-close': 'Back off',
  'not-in-frame': 'Not in frame',
  'not-overhead': 'Move overhead',
  'wrong-side': 'Wrong side',
  'rover-idle': 'Wait for Percy',
  hidden: 'Hidden',
  gone: 'Gone',
  'need-night': 'Wait until dark',
  'need-light': 'Light: L',
}

/** Refusals to put right by flying, not by aiming. */
const places = new Set<ShotRefusal>(['land', 'lift-off', 'too-far', 'too-low', 'too-high', 'wrong-side', 'rover-idle', 'gone', 'need-night', 'need-light'])

/** Out of range, which way and how far to the subject, as for a photo; or null. */
function away(live: Campaign, hud: HudState, shot: ShotDef): string | null {
  const ctx = equipContext(live, context(live, hud))
  const target = shotTarget(shot, ctx.rover, ctx.dustDevil)
  if (!target) return null
  const metres = Math.hypot(ctx.x - target.x, ctx.z - target.z)
  if (metres <= (shotRadius(shot, ctx.radiusScale) ?? Infinity)) return null
  const distance = formatCompassDist(metres)
  return `${distance === '<50' ? '<50 m' : distance} ${compassPoint(bearingTo(ctx.x, ctx.z, target.x, target.z))}`
}

/** The board's reading for a clip: what is in the way, then the key, then the seconds held. */
export function filmReadout(def: MissionDef, index: number, hud: HudState, live: Campaign): Readout {
  const shot = def.shots[index]
  if (shot.work?.kind !== 'film' || hud.crashed) return undefined
  const phobos = shot.frame === phobosFrame
  const wait = phobos ? phobosWait(live) : null
  const verdict = judge(live, hud, shot)
  // Getting there comes first, whichever view is on screen.
  if (!verdict.ok && places.has(verdict.reason)) return { text: away(live, hud, shot) ?? brief[verdict.reason] ?? 'Not yet', good: false }
  if (hud.cameraMode !== 'drone') return { text: 'C', good: false }
  if (verdict.ok) return { text: recordingNow() ? held(live, { def, index, shot, step: shot.work }) : 'V', good: true }
  if (verdict.reason === 'wait') return { text: wait ? `Phobos in ${wait}` : 'Wait for Phobos', good: false }
  if (phobos && verdict.reason === 'not-in-frame') return { text: 'Aim at the sun', good: false }
  return { text: brief[verdict.reason] ?? 'Not yet', good: false }
}

function context(live: Campaign, hud: HudState) {
  return hudShutterContext(hud, roverPose(live.rover), roverActivity(live.rover) != null, roverDriving())
}

function judge(live: Campaign, hud: HudState, shot: ShotDef) {
  return judgeShot(shot, equipContext(live, context(live, hud)))
}

/** "3.2 / 6 s". */
function held(live: Campaign, { def, index, step }: OpenWork<'film'>): string {
  return `${filmHeld(live, def.id, index).toFixed(1)} / ${step.seconds} s`
}

/** "2:05": real time until Phobos is on the sun, or null once it is, or with no crossing to film. */
function phobosWait(live: Campaign): string | null {
  const crossing = crossingToFilm(live)
  const seconds = crossing ? Math.ceil(realSecondsUntil(crossing, live.absSeconds)) : 0
  return seconds > 0 ? clockText(seconds) : null
}

/** "0:07", "2:05". */
export function clockText(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/**
 * The viewfinder's line for the film steps on the board, or null when none is near being filmed.
 * Recording: how long the subject has been held, or why it is not counting. Not recording: the
 * key, once a clip would count; and for Phobos, landed, what is missing all along: it cannot wait.
 */
export function filmHint(live: Campaign, hud: HudState): { text: string; good: boolean } | null {
  let missing: string | null = null
  for (const open of openWork(live, 'film')) {
    const verdict = judge(live, hud, open.shot)
    if (verdict.ok) return { text: recordingNow() ? `Held ${held(live, open)}` : `V to film · counts for ${open.def.title}`, good: true }
    if (open.shot.frame === phobosFrame && (hud.grounded || recordingNow())) {
      const wait = phobosWait(live)
      missing = !wait ? verdict.message : verdict.reason === 'wait' ? `Wait for Phobos: ${wait}` : `${verdict.message} Phobos in ${wait}.`
    } else if (recordingNow()) missing ??= verdict.message
  }
  return missing ? { text: missing, good: false } : null
}
