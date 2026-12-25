import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { savedPhotoTuning } from '../config/photos.ts'
import { applySavedPhoto, createCampaign, takePhoto, type Campaign } from './campaign.ts'
import { missionById, missions, parseMissions, type MissionState, type ShutterContext } from './mission.ts'
import { keepPhoto, photoRecord, savedPhotoFits, savedPhotoFor, takesSavedPhoto } from './savedPhoto.ts'
import { terrainHeight } from './terrain.ts'
import { trackForSite } from './siteGround.ts'

/** Hovering `agl` m straight over the pedestal crater, camera looking down at it. */
function overCrater(agl: number, crater: { x: number; z: number } = sites['pedestal-crater']): ShutterContext {
  const ground = terrainHeight(crater.x, crater.z, terrainTuning)
  return {
    x: crater.x,
    z: crater.z,
    yaw: 0,
    agl,
    airborne: true,
    grounded: false,
    crashed: false,
    rover: { x: 0, z: 0 },
    view: { x: crater.x, y: ground + agl, z: crater.z, dx: 0, dy: -1, dz: 0 },
  }
}

const [pedestal] = parseMissions([
  {
    id: 'saved-crater', title: 'T', briefing: 'b', purpose: ['science'], insight: 1,
    shots: [{ label: 'Crater', site: 'pedestal-crater', minAgl: 50, overhead: true, whole: true, bytes: 1 }],
  },
])
const percy = missionById(missions, 'test-flight')!

function open(campaign: Campaign, id: string): Campaign {
  return {
    ...campaign,
    missions: campaign.missions.map((state) => (state.id === id ? { ...state, status: 'available', availableAt: campaign.absSeconds } : state)),
  }
}

describe('saved photos', () => {
  it('a site photo taken before the mission opened meets it, once', () => {
    const before = createCampaign()
    expect(before.missions.find((state) => state.id === 'ventifacts')?.status).toBe('locked')
    const shot = takePhoto(before, overCrater(24, trackForSite('tracks-1')!.at(-1)!), 'g1')
    // Nothing counted, but the picture is remembered.
    expect(shot.files).toHaveLength(0)
    expect(shot.photos?.map((item) => item.id)).toEqual(['g1'])

    const later = open(shot, 'ventifacts')
    const state = later.missions.find((item) => item.id === 'ventifacts')!
    expect(savedPhotoFor(missionById(missions, 'ventifacts')!, state, 0, later.photos)?.id).toBe('g1')

    const used = applySavedPhoto(later, 'ventifacts', 0, 'g1')
    const after = used.missions.find((item) => item.id === 'ventifacts')!
    expect(after.taken).toEqual([0])
    expect(after.status).toBe('active')
    expect(used.files.map((file) => file.id)).toEqual(['photo-ventifacts-0'])
    expect(used.photos?.[0].used).toEqual(['ventifacts'])
    // Applying again does nothing.
    expect(applySavedPhoto(used, 'ventifacts', 0, 'g1')).toBe(used)
  })

  it('fails a photo outside the height band', () => {
    const low = photoRecord('low', overCrater(30), 0, 1)
    expect(savedPhotoFits(pedestal.shots[0], low)).toBe(false)
    expect(savedPhotoFits(pedestal.shots[0], photoRecord('high', overCrater(80), 0, 1))).toBe(true)
  })

  it('never matches Percy, the dust devil, samples, readings or arrivals', () => {
    expect(takesSavedPhoto(percy.shots[0])).toBe(false)
    const record = photoRecord('any', { ...overCrater(80), grounded: true, airborne: false, onPad: true }, 0, 1)
    expect(savedPhotoFits(percy.shots[0], record)).toBe(false)
    for (const def of missions) {
      for (const shot of def.shots) {
        if (shot.frame === 'rover' || shot.frame === 'dust-devil' || shot.roverDriving || shot.roverWorking || shot.side || shot.sample || shot.instrument || shot.arrive || shot.work) {
          expect(takesSavedPhoto(shot), `${def.id}: ${shot.label}`).toBe(false)
        }
      }
    }
  })

  it('offers only the current shot of an ordered mission, and a photo once per mission', () => {
    const [def] = parseMissions([
      {
        id: 'saved-test',
        title: 'T',
        briefing: 'b',
        purpose: ['science'],
        insight: 1,
        shots: [
          { label: 'Ventifacts', site: 'ventifacts', bytes: 1 },
          { label: 'Crater', site: 'pedestal-crater', minAgl: 50, overhead: true, whole: true, bytes: 1 },
          { label: 'Crater again', site: 'pedestal-crater', minAgl: 50, bytes: 1 },
        ],
      },
    ])
    const photos = [photoRecord('c', overCrater(80), 0, 1)]
    const state: MissionState = { id: def.id, status: 'available', taken: [], availableAt: 0 }
    expect(savedPhotoFor(def, state, 1, photos)).toBeUndefined()
    const next: MissionState = { ...state, status: 'active', taken: [0] }
    expect(savedPhotoFor(def, next, 1, photos)?.id).toBe('c')
    // Counted for shot 1, it cannot also be shot 2 of the same mission.
    const used = [{ ...photos[0], used: [def.id] }]
    expect(savedPhotoFor(def, { ...next, taken: [0, 1] }, 2, used)).toBeUndefined()
    expect(savedPhotoFor({ ...def, id: 'other' }, { ...next, id: 'other', taken: [0, 1] }, 2, used)?.id).toBe('c')
  })

  it('keeps only the most recent records', () => {
    let photos = keepPhoto(undefined, photoRecord('0', overCrater(80), 0, 1))
    for (let i = 1; i < savedPhotoTuning.max + 5; i++) photos = keepPhoto(photos, photoRecord(String(i), overCrater(80), i, 1))
    expect(photos).toHaveLength(savedPhotoTuning.max)
    expect(photos[photos.length - 1].id).toBe(String(savedPhotoTuning.max + 4))
  })
})
