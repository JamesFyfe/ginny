/**
 * Tagging resource deposits and the waypoints it sets (docs/upgrades.md,
 * "Materials"). In the onboard camera, T on a deposit near the middle of the
 * picture, in sight and within identify range (longer with zoom), identifies its
 * material and puts a waypoint on it. At most waypointTuning.max waypoints, each
 * its own colour; the map removes them, and a deposit sampled out loses its own.
 */
import { depositById, deposits, depositSize, type Deposit } from '../config/deposits.ts'
import { identifyTuning, waypointTuning } from '../config/exploration.ts'
import { missionTuning } from '../config/campaign.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining, depositSubject } from './deposits.ts'
import { materialFound } from './lab.ts'
import { materialName } from './materials.ts'
import { framing, hiddenByGround, type CameraView } from './mission.ts'
import { maxZoomFor } from './upgrades.ts'
import { zoomedOffAxis } from './zoom.ts'

/** A waypoint on a deposit, in colour slot `color` (waypointTuning.colors). */
export type Waypoint = { deposit: string; color: number }

export type AddWaypoint =
  | { ok: true; waypoints: Waypoint[]; color: number }
  | { ok: false; reason: 'full' | 'already'; message: string }

export const waypointsFullHint = `${waypointTuning.max} waypoints set: remove one on the map (M).`

/** The waypoint colour for slot `color`. */
export function waypointColor(color: number): string {
  const colors = waypointTuning.colors
  return colors[((color % colors.length) + colors.length) % colors.length]
}

/** A waypoint on `depositId` in the first free colour, or why not (full, or already there). */
export function addWaypoint(list: readonly Waypoint[], depositId: string): AddWaypoint {
  if (list.some((item) => item.deposit === depositId)) {
    return { ok: false, reason: 'already', message: 'Already a waypoint.' }
  }
  if (list.length >= waypointTuning.max) return { ok: false, reason: 'full', message: waypointsFullHint }
  let color = 0
  while (list.some((item) => item.color === color)) color += 1
  return { ok: true, waypoints: [...list, { deposit: depositId, color }], color }
}

/** The list without the waypoint on `depositId`. */
export function removeWaypoint(list: readonly Waypoint[], depositId: string): Waypoint[] {
  return list.filter((item) => item.deposit !== depositId)
}

/** Waypoints on deposits that still exist and still give samples. */
export function liveWaypoints(campaign: Pick<Campaign, 'waypoints' | 'deposits'>): Waypoint[] {
  return campaign.waypoints.filter((item) => {
    const deposit = depositById(item.deposit)
    return deposit != null && depositRemaining(campaign, deposit) > 0
  })
}

/** The campaign with the waypoint on `depositId` removed (a click on the map). */
export function dropWaypoint(campaign: Campaign, depositId: string): Campaign {
  if (!campaign.waypoints.some((item) => item.deposit === depositId)) return campaign
  return { ...campaign, waypoints: removeWaypoint(campaign.waypoints, depositId) }
}

/** How far off a deposit can be identified, m, at `zoom`. */
export function identifyRange(deposit: Deposit, zoom = 1): number {
  const { baseMetres, perSize, zoomExponent } = identifyTuning
  return (baseMetres + perSize * depositSize(deposit)) * Math.max(1, zoom) ** zoomExponent
}

/** Whether a material has been identified: found (materialFound), or tagged from the camera. */
export function materialIdentified(campaign: Pick<Campaign, 'identified'>, id: string, found: boolean): boolean {
  return found || campaign.identified.includes(id)
}

export type TagVerdict = { ok: true; deposit: Deposit } | { ok: false; message: string }

type Candidate = { deposit: Deposit; off: number; distance: number; range: number; hidden: boolean }

/** A deposit's place in the picture from `view`: how far off the middle it looks (1× terms) and how far away it is. */
function look(deposit: Deposit, view: CameraView, zoom: number): { off: number; allowed: number; distance: number } {
  const subject = depositSubject(deposit)
  const tx = subject.x - view.x
  const ty = subject.y - view.y
  const tz = subject.z - view.z
  const distance = Math.hypot(tx, ty, tz)
  if (distance < 1e-6) return { off: 0, allowed: Math.PI, distance }
  const cos = (tx * view.dx + ty * view.dy + tz * view.dz) / distance
  const off = zoomedOffAxis(Math.acos(Math.min(1, Math.max(-1, cos))), zoom)
  const angularRadius = zoomedOffAxis(Math.atan(depositSize(deposit) / 2 / distance), zoom)
  const cone = framing.halfAngle * identifyTuning.coneShare
  return { off, allowed: cone + Math.min(angularRadius * missionTuning.edgeShare, cone), distance }
}

/**
 * Whether T would tag a deposit from the onboard camera `view`: the most centred
 * deposit near the middle of the picture, in range and in sight. Deposits sampled
 * out show nothing and are skipped. On a miss, says why for the nearest try.
 */
export function judgeTag(campaign: Pick<Campaign, 'deposits' | 'owned'>, view: CameraView | undefined): TagVerdict {
  if (!view) return { ok: false, message: 'Switch to the onboard camera (C) to tag a deposit.' }
  const zoom = Math.max(1, view.zoom ?? 1)
  let best: Candidate | null = null
  let miss: Candidate | null = null
  for (const deposit of deposits) {
    if (depositRemaining(campaign, deposit) <= 0) continue
    const range = identifyRange(deposit, zoom)
    const seen = look(deposit, view, zoom)
    // Far past range it is not what she is aiming at.
    if (seen.distance > range * 3 || seen.off > seen.allowed) continue
    const inRange = seen.distance <= range
    const hidden = hiddenByGround(view, depositSubject(deposit), depositSize(deposit))
    const candidate = { deposit, off: seen.off, distance: seen.distance, range, hidden }
    if (inRange && !hidden) {
      if (!best || candidate.off < best.off) best = candidate
    } else if (!miss || candidate.off < miss.off) {
      miss = candidate
    }
  }
  if (best) return { ok: true, deposit: best.deposit }
  if (!miss) return { ok: false, message: 'No deposit in the middle of the picture. Aim at one and press T.' }
  if (miss.hidden && miss.distance <= miss.range) return { ok: false, message: 'That deposit is behind the ground from here. Climb, or find a clear line to it.' }
  const zoomIn = zoom < maxZoomFor(campaign.owned) - 0.05 ? ', or zoom in' : ''
  return {
    ok: false,
    message: `That deposit is ${Math.round(miss.distance)} m away: get within ${Math.round(miss.range)} m${zoomIn}.`,
  }
}

/**
 * T in the onboard camera: identify the deposit in the middle of the picture and
 * set a waypoint on it, with a hint saying what it is. A refusal is only a hint.
 */
export function tagDeposit(campaign: Campaign, view: CameraView | undefined): Campaign {
  const hint = (text: string, next: Campaign = campaign): Campaign => ({ ...next, hint: text, hintId: campaign.hintId + 1 })
  const verdict = judgeTag(campaign, view)
  if (!verdict.ok) return hint(verdict.message)
  const deposit = verdict.deposit
  const name = materialName(deposit.material)
  const added = addWaypoint(liveWaypoints(campaign), deposit.id)
  if (!added.ok) {
    return hint(added.reason === 'already' ? `${name}: ${deposit.label} is already a waypoint.` : added.message)
  }
  const isNew = !materialIdentified(campaign, deposit.material, materialFound(campaign, deposit.material))
  const next: Campaign = {
    ...campaign,
    waypoints: added.waypoints,
    identified: campaign.identified.includes(deposit.material) ? campaign.identified : [...campaign.identified, deposit.material],
  }
  return hint(isNew ? `New material: ${name} (${deposit.label}). Waypoint set; see Resources (R).` : `${name}: ${deposit.label}. Waypoint set.`, next)
}

/**
 * The Multispectral filter: deposits the onboard camera at `view` outlines, those
 * with samples left, within identify range at its zoom and in sight. Whether each
 * is on screen is left to the renderer.
 */
export function filterOutlines(campaign: Pick<Campaign, 'deposits'>, view: CameraView): Deposit[] {
  const zoom = Math.max(1, view.zoom ?? 1)
  return deposits.filter((deposit) => {
    if (depositRemaining(campaign, deposit) <= 0) return false
    const subject = depositSubject(deposit)
    const distance = Math.hypot(subject.x - view.x, subject.y - view.y, subject.z - view.z)
    if (distance > identifyRange(deposit, zoom)) return false
    // Behind her: not in the picture, and not worth a line-of-sight walk.
    if ((subject.x - view.x) * view.dx + (subject.y - view.y) * view.dy + (subject.z - view.z) * view.dz < 0) return false
    return !hiddenByGround(view, subject, depositSize(deposit))
  })
}
