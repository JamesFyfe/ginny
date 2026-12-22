/**
 * Tagging (T in the onboard camera) and the waypoints it sets (docs/resources.md). T puts
 * a waypoint where the middle of the picture meets the ground, or on the deposit there,
 * which also identifies its material when it is in identify range (longer with zoom).
 * T on a waypoint takes it off again. At most waypointTuning.max, each its own colour;
 * the map removes them too, and a deposit sampled out loses its own.
 */
import { depositById, deposits, depositSize, storeTuning, type Deposit } from '../config/deposits.ts'
import { identifyTuning, waypointTuning } from '../config/exploration.ts'
import { playArea } from '../config/playArea.ts'
import { terrainTuning } from '../config/tuning.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining, depositSubject } from './deposits.ts'
import { materialFound } from './lab.ts'
import { materialName } from './materials.ts'
import { hiddenByGround, type CameraView } from './mission.ts'
import { outsideWorld } from './playArea.ts'
import { terrainHeight } from './terrain.ts'
import { maxZoomFor } from './upgrades.ts'
import { zoomedOffAxis } from './zoom.ts'

/** A waypoint on a deposit, in colour slot `color` (waypointTuning.colors). Older saves hold only these. */
export type DepositWaypoint = { deposit: string; color: number }
/** A waypoint on a bare spot of ground, world metres. */
export type PlaceWaypoint = { x: number; z: number; color: number }
export type Waypoint = DepositWaypoint | PlaceWaypoint

/** What a new waypoint goes on. */
export type WaypointTarget = { deposit: string } | { x: number; z: number }

export type AddWaypoint =
  | { ok: true; waypoints: Waypoint[]; color: number }
  | { ok: false; reason: 'full' | 'already'; message: string }

export const waypointsFullHint = `${waypointTuning.max} waypoints set: press T on one, or click it on the map (M), to remove it.`

/** The waypoint colour for slot `color`. */
export function waypointColor(color: number): string {
  const colors = waypointTuning.colors
  return colors[((color % colors.length) + colors.length) % colors.length]
}

/** Names a waypoint for removing it: its deposit's id, or its spot. */
export function waypointKey(item: WaypointTarget): string {
  return 'deposit' in item ? item.deposit : `${item.x},${item.z}`
}

/** Where a waypoint is, with a height a little above the ground, or null when its deposit is gone. */
export function waypointPoint(item: WaypointTarget): { x: number; y: number; z: number } | null {
  if ('deposit' in item) {
    const deposit = depositById(item.deposit)
    return deposit ? depositSubject(deposit) : null
  }
  return { x: item.x, y: terrainHeight(item.x, item.z, terrainTuning) + storeTuning.subjectHeight, z: item.z }
}

/** Short name for the compass: the material, or "Waypoint 2" for a spot. */
export function waypointLabel(item: Waypoint): string {
  const deposit = 'deposit' in item ? depositById(item.deposit) : undefined
  return deposit ? materialName(deposit.material) : `Waypoint ${item.color + 1}`
}

/** A stored waypoint this version can still show: a known deposit, or a real spot. */
export function validWaypoint(item: Waypoint): boolean {
  if ('deposit' in item) return depositById(item.deposit) != null
  return Number.isFinite(item.x) && Number.isFinite(item.z)
}

/** A waypoint on `target` in the first free colour, or why not (full, or already there). */
export function addWaypoint(list: readonly Waypoint[], target: WaypointTarget): AddWaypoint {
  if (list.some((item) => waypointKey(item) === waypointKey(target))) {
    return { ok: false, reason: 'already', message: 'Already a waypoint.' }
  }
  if (list.length >= waypointTuning.max) return { ok: false, reason: 'full', message: waypointsFullHint }
  let color = 0
  while (list.some((item) => item.color === color)) color += 1
  return { ok: true, waypoints: [...list, { ...target, color }], color }
}

/** The list without the waypoint called `key` (waypointKey). */
export function removeWaypoint(list: readonly Waypoint[], key: string): Waypoint[] {
  return list.filter((item) => waypointKey(item) !== key)
}

/** Waypoints on open ground, and on deposits that still exist and still give samples. */
export function liveWaypoints(campaign: Pick<Campaign, 'waypoints' | 'deposits'>): Waypoint[] {
  return campaign.waypoints.filter((item) => {
    if (!('deposit' in item)) return true
    const deposit = depositById(item.deposit)
    return deposit != null && depositRemaining(campaign, deposit) > 0
  })
}

/** The campaign without the waypoint called `key` (a click on the map, or T on it). */
export function dropWaypoint(campaign: Campaign, key: string): Campaign {
  if (!campaign.waypoints.some((item) => waypointKey(item) === key)) return campaign
  return { ...campaign, waypoints: removeWaypoint(campaign.waypoints, key) }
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

/** How far off the middle of the picture `at` looks from `view` (1× terms), and how far away it is, m. */
function lookAt(at: { x: number; y: number; z: number }, view: CameraView, zoom: number): { off: number; distance: number } {
  const tx = at.x - view.x
  const ty = at.y - view.y
  const tz = at.z - view.z
  const distance = Math.hypot(tx, ty, tz)
  if (distance < 1e-6) return { off: 0, distance }
  const cos = (tx * view.dx + ty * view.dy + tz * view.dz) / distance
  return { off: zoomedOffAxis(Math.acos(Math.min(1, Math.max(-1, cos))), zoom), distance }
}

/**
 * Where the middle of the picture meets the ground, or null when it looks at the sky, past
 * waypointTuning.maxMetres, or off the edge of the world.
 */
export function groundInView(view: CameraView): { x: number; z: number; metres: number } | null {
  const above = (t: number) => view.y + view.dy * t - terrainHeight(view.x + view.dx * t, view.z + view.dz * t, terrainTuning)
  let near = 0
  // Steps grow with distance: what a step could miss far off is too small to see.
  for (let t = waypointTuning.stepMetres; near < waypointTuning.maxMetres; t += Math.max(waypointTuning.stepMetres, t * waypointTuning.stepShare)) {
    const far = Math.min(t, waypointTuning.maxMetres)
    if (above(far) > 0) {
      near = far
      continue
    }
    let low = near
    let high = far
    for (let i = 0; i < 16; i += 1) {
      const middle = (low + high) / 2
      if (above(middle) > 0) low = middle
      else high = middle
    }
    const x = view.x + view.dx * high
    const z = view.z + view.dz * high
    return outsideWorld(x, z, playArea) ? null : { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, metres: high }
  }
  return null
}

export type TagVerdict =
  | { kind: 'remove'; waypoint: Waypoint }
  | { kind: 'deposit'; deposit: Deposit }
  /** `unnamed`: a deposit is there, too far to make out; within this many metres T names it. */
  | { kind: 'ground'; x: number; z: number; metres: number; unnamed?: number }
  | { kind: 'none'; message: string }

/**
 * What T does from the onboard camera `view`: take off the waypoint in the middle of the
 * picture, else tag the deposit there (in range and in sight), else mark the ground.
 * Waypoints answer over a few degrees at any distance, hidden or not, since their markers
 * show through the ground.
 */
export function judgeTag(campaign: Pick<Campaign, 'deposits' | 'owned' | 'waypoints'>, view: CameraView | undefined): TagVerdict {
  if (!view) return { kind: 'none', message: 'Switch to the onboard camera (C) to set a waypoint.' }
  const zoom = Math.max(1, view.zoom ?? 1)
  const pinned = liveWaypoints(campaign)
  let waypoint: { item: Waypoint; off: number } | null = null
  for (const item of pinned) {
    const at = waypointPoint(item)
    if (!at) continue
    const { off, distance } = lookAt(at, view, zoom)
    // Close by, the marker's own few metres are wider than the angle.
    const close = zoomedOffAxis(Math.atan(waypointTuning.removeMetres / Math.max(distance, 1e-6)), zoom)
    const allowed = Math.max(waypointTuning.removeAngle, Math.min(close, waypointTuning.removeAngle * 2))
    if (off <= allowed && (!waypoint || off < waypoint.off)) waypoint = { item, off }
  }
  let deposit: { item: Deposit; off: number } | null = null
  let far: { range: number; off: number } | null = null
  for (const item of deposits) {
    if (depositRemaining(campaign, item) <= 0 || pinned.some((other) => 'deposit' in other && other.deposit === item.id)) continue
    const range = identifyRange(item, zoom)
    const subject = depositSubject(item)
    const { off, distance } = lookAt(subject, view, zoom)
    const size = zoomedOffAxis(Math.atan(depositSize(item) / 2 / Math.max(distance, 1e-6)), zoom)
    // Far past range it is not what she is aiming at.
    if (distance > range * 3 || off > Math.max(identifyTuning.aimAngle, size)) continue
    if (hiddenByGround(view, subject, depositSize(item))) continue
    if (distance > range) {
      if (!far || off < far.off) far = { range, off }
    } else if (!deposit || off < deposit.off) deposit = { item, off }
  }
  if (waypoint && (!deposit || waypoint.off <= deposit.off)) return { kind: 'remove', waypoint: waypoint.item }
  if (deposit) return { kind: 'deposit', deposit: deposit.item }
  const ground = groundInView(view)
  if (!ground) return { kind: 'none', message: `No ground within ${waypointTuning.maxMetres / 1000} km in the middle of the picture.` }
  return { kind: 'ground', ...ground, ...(far ? { unnamed: far.range } : {}) }
}

/**
 * T in the onboard camera: set a waypoint where the camera points, naming the deposit
 * there if it can be made out, or take off the one already there. A hint says which.
 */
export function tagDeposit(campaign: Campaign, view: CameraView | undefined): Campaign {
  const hint = (text: string, next: Campaign = campaign): Campaign => ({ ...next, hint: text, hintId: campaign.hintId + 1 })
  const verdict = judgeTag(campaign, view)
  if (verdict.kind === 'none') return hint(verdict.message)
  if (verdict.kind === 'remove') {
    return hint(`${waypointLabel(verdict.waypoint)}: waypoint removed.`, dropWaypoint(campaign, waypointKey(verdict.waypoint)))
  }
  if (verdict.kind === 'ground') {
    const added = addWaypoint(liveWaypoints(campaign), { x: verdict.x, z: verdict.z })
    if (!added.ok) return hint(added.message)
    const metres = Math.round(verdict.metres)
    const naming = verdict.unnamed != null ? ` Get within ${Math.round(verdict.unnamed)} m${maxZoomFor(campaign.owned) > 1 ? ' or zoom in' : ''} to name the material there.` : ''
    return hint(`Waypoint set, ${metres} m away.${naming}`, { ...campaign, waypoints: added.waypoints })
  }
  const deposit = verdict.deposit
  const name = materialName(deposit.material)
  const added = addWaypoint(liveWaypoints(campaign), { deposit: deposit.id })
  if (!added.ok) return hint(added.message)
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
