import { savedPhotoTuning } from '../config/photos.ts'
import {
  judgeShot,
  openShots,
  roverSite,
  type MissionDef,
  type MissionState,
  type ShotDef,
  type ShutterContext,
} from './mission.ts'
import { zoomReachScale } from './zoom.ts'

/**
 * Saved photos (docs/missions.md "Saved photos"): every picture keeps a compact
 * record of how it was taken, so a later mission's shot of a static subject (a
 * site, a wall, a crater) can be met by a photo taken before, without flying back.
 */
export type PhotoRecord = {
  /** The gallery's id for the same picture, so the board can show its thumbnail. */
  id: string
  /** Campaign seconds it was taken. */
  at: number
  /** The craft, m (0.1 m), and its height above the ground. */
  x: number
  z: number
  agl: number
  /** The onboard camera: position x, y, z (0.1 m), unit look dx, dy, dz (0.001), zoom (0.01). Absent: no view. */
  cam?: [number, number, number, number, number, number, number]
  /** Where she was: in the air, on the ground, on Percy's pad, or neither (sliding, tipping). */
  on: 'air' | 'ground' | 'pad' | 'none'
  /** Sun elevation, radians (0.001). */
  sun: number
  /** The landing light was shining. */
  lit?: true
  /** Missions this picture already counted for: it counts once per mission. */
  used?: string[]
  /** Steps it was credited to after the fact, as "mission/shot index": the board says so under each. */
  credited?: string[]
}

const round = (value: number, step: number) => Math.round(value / step) * step

/**
 * The record for a picture taken now. `ctx` is the shutter context after
 * equipContext (sun, light and the zoom already clamped to the fitted camera).
 */
export function photoRecord(id: string, ctx: ShutterContext, absSeconds: number, zoom: number): PhotoRecord {
  const view = ctx.view
  return {
    id,
    at: Math.round(absSeconds),
    x: round(ctx.x, 0.1),
    z: round(ctx.z, 0.1),
    agl: round(ctx.agl, 0.1),
    ...(view
      ? {
          cam: [
            round(view.x, 0.1),
            round(view.y, 0.1),
            round(view.z, 0.1),
            round(view.dx, 0.001),
            round(view.dy, 0.001),
            round(view.dz, 0.001),
            round(zoom, 0.01),
          ] as PhotoRecord['cam'],
        }
      : {}),
    on: ctx.onPad && ctx.grounded ? 'pad' : ctx.grounded ? 'ground' : ctx.airborne ? 'air' : 'none',
    sun: round(ctx.sunElevation ?? 1, 0.001),
    ...(ctx.lightOn ? { lit: true as const } : {}),
  }
}

/** Adds a record, newest last, keeping only the most recent savedPhotoTuning.max. */
export function keepPhoto(photos: readonly PhotoRecord[] | undefined, record: PhotoRecord): PhotoRecord[] {
  const list = [...(photos ?? []), record]
  return list.length > savedPhotoTuning.max ? list.slice(list.length - savedPhotoTuning.max) : list
}

/** Marks photo `id` as counted for mission `missionId`. */
export function markPhotoUsed(photos: readonly PhotoRecord[] | undefined, id: string, missionId: string): PhotoRecord[] {
  return (photos ?? []).map((photo) =>
    photo.id === id && !photo.used?.includes(missionId) ? { ...photo, used: [...(photo.used ?? []), missionId] } : photo,
  )
}

const creditKey = (missionId: string, index: number) => `${missionId}/${index}`

/** Notes that photo `id` met shot `index` of the mission without being taken for it. */
export function markPhotoCredited(photos: readonly PhotoRecord[] | undefined, id: string, missionId: string, index: number): PhotoRecord[] {
  return markPhotoUsed(photos, id, missionId).map((photo) =>
    photo.id === id ? { ...photo, credited: [...(photo.credited ?? []), creditKey(missionId, index)] } : photo,
  )
}

/** The saved photo that was credited to shot `index` of the mission, if one was. */
export function creditedPhoto(photos: readonly PhotoRecord[] | undefined, missionId: string, index: number): PhotoRecord | undefined {
  return photos?.find((photo) => photo.credited?.includes(creditKey(missionId, index)))
}

/**
 * Shot fields a saved photo can be judged by: where the camera was, what it looked
 * at, how high, on the ground or not, the sun and the light. Anything else (Percy,
 * the dust devil, instruments, samples, arrivals, and any condition added later)
 * depends on the moment, so a shot that uses it never takes a saved photo.
 */
const staticKeys = new Set<string>([
  'label',
  'site',
  'radius',
  'minAgl',
  'maxAgl',
  'landed',
  'orLanded',
  'fromPad',
  'frame',
  'overhead',
  'reach',
  'part',
  'standOff',
  'whole',
  'subjectHeight',
  'bytes',
  'night',
  'light',
])

/** A picture of a fixed place: a saved photo can meet it. */
export function takesSavedPhoto(shot: ShotDef): boolean {
  if ((!shot.site && !shot.part) || shot.site === roverSite || shot.bytes <= 0) return false
  if (shot.frame !== undefined && shot.frame !== 'site') return false
  return Object.entries(shot).every(([key, value]) => value === undefined || staticKeys.has(key))
}

/** The shutter context the photo was taken with, as far as static shots need it. */
export function photoContext(record: PhotoRecord): ShutterContext {
  const zoom = record.cam?.[6] ?? 1
  return {
    x: record.x,
    z: record.z,
    yaw: 0,
    agl: record.agl,
    airborne: record.on === 'air',
    grounded: record.on === 'ground' || record.on === 'pad',
    onPad: record.on === 'pad',
    crashed: false,
    // Static shots never look at Percy; the judge needs something here.
    rover: { x: Number.NaN, z: Number.NaN },
    view: record.cam
      ? { x: record.cam[0], y: record.cam[1], z: record.cam[2], dx: record.cam[3], dy: record.cam[4], dz: record.cam[5], zoom }
      : undefined,
    sunElevation: record.sun,
    lightOn: record.lit === true,
    radiusScale: zoomReachScale(zoom),
  }
}

/** Whether a saved photo meets `shot`, by the shutter's own judge. Shots of Percy or anything passing never do. */
export function savedPhotoFits(shot: ShotDef, record: PhotoRecord): boolean {
  return takesSavedPhoto(shot) && judgeShot(shot, photoContext(record)).ok
}

// Whether a record fits a shot never changes (both are fixed), so the board can ask every frame.
const fitCache = new WeakMap<ShotDef, Map<string, boolean>>()

function fitsCached(shot: ShotDef, record: PhotoRecord): boolean {
  let byPhoto = fitCache.get(shot)
  if (!byPhoto) fitCache.set(shot, (byPhoto = new Map()))
  const key = `${record.id}@${record.at}`
  let fits = byPhoto.get(key)
  if (fits === undefined) byPhoto.set(key, (fits = savedPhotoFits(shot, record)))
  return fits
}

/**
 * The newest saved photo that meets shot `index` of the mission, when that shot can be
 * taken now (ordered missions: only the next one) and the photo has not already counted
 * for this mission. Undefined otherwise.
 */
export function savedPhotoFor(
  def: MissionDef,
  state: MissionState,
  index: number,
  photos: readonly PhotoRecord[] | undefined,
): PhotoRecord | undefined {
  const shot = def.shots[index]
  // A picture of what the rotor wash has just uncovered cannot have been taken before it did.
  if (def.shots.slice(0, index).some((earlier) => earlier.work?.kind === 'clear')) return undefined
  if (!photos?.length || !shot || !takesSavedPhoto(shot) || !openShots(def, state).includes(index)) return undefined
  for (let i = photos.length - 1; i >= 0; i--) {
    const photo = photos[i]
    if (photo.used?.includes(def.id)) continue
    if (fitsCached(shot, photo)) return photo
  }
  return undefined
}
