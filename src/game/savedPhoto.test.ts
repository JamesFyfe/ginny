import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { savedPhotoTuning } from '../config/photos.ts'
import { createCampaign, creditSavedPhotos, takePhoto, type Campaign } from './campaign.ts'
import { missionById, missions, parseMissions, type MissionState, type ShutterContext } from './mission.ts'
import { creditedPhoto, keepPhoto, photoRecord, savedPhotoFits, savedPhotoFor, takesSavedPhoto } from './savedPhoto.ts'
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
    id: 'saved-crater', title: 'T', briefing: 'b', insight: 1,
    shots: [{ label: 'Crater', site: 'pedestal-crater', minAgl: 50, overhead: true, whole: true, bytes: 1 }],
  },
])
const percy = missionById(missions, 'check-on-percy')!

function open(campaign: Campaign, id: string): Campaign {
  return {
    ...campaign,
    missions: campaign.missions.map((state) => (state.id === id ? { ...state, status: 'available', availableAt: campaign.absSeconds } : state)),
  }
}

describe('saved photos', () => {
  it('a site photo taken before the mission opened meets it, once', () => {
    const before = createCampaign()
    expect(before.missions.find((state) => state.id === 'lines-in-the-sand')?.status).toBe('locked')
    const shot = takePhoto(before, overCrater(24, trackForSite('tracks-1')!.at(-1)!), 'g1')
    // Nothing counted, but the picture is remembered.
    expect(shot.files).toHaveLength(0)
    expect(shot.photos?.map((item) => item.id)).toEqual(['g1'])

    const later = open(shot, 'lines-in-the-sand')
    const state = later.missions.find((item) => item.id === 'lines-in-the-sand')!
    expect(savedPhotoFor(missionById(missions, 'lines-in-the-sand')!, state, 0, later.photos)?.id).toBe('g1')

    const used = creditSavedPhotos({ ...later, focus: null, seen: [] })
    const after = used.missions.find((item) => item.id === 'lines-in-the-sand')!
    expect(after.taken).toEqual([0])
    expect(after.status).toBe('active')
    expect(used.files.map((file) => file.id)).toEqual(['photo-lines-in-the-sand-0'])
    expect(used.photos?.[0].used).toEqual(['lines-in-the-sand'])
    // The player is told, and the board can say which photo it was.
    expect(used.log.at(-1)).toMatchObject({
      text: 'Lines in the sand: a photo you took earlier was used for “Photograph the first line”.',
      read: false,
    })
    expect(creditedPhoto(used.photos, 'lines-in-the-sand', 0)?.id).toBe('g1')
    expect(creditedPhoto(used.photos, 'lines-in-the-sand', 1)).toBeUndefined()
    // The mission still shows as new, and the board has not switched to it.
    expect(used.seen).toEqual([])
    expect(used.focus).toBeNull()
    // Again, it does nothing.
    expect(creditSavedPhotos(used)).toBe(used)
  })

  it('credits every step of an ordered mission in one go, with one update', () => {
    let campaign = createCampaign()
    for (const [id, site] of [['b', 'tracks-2'], ['a', 'tracks-1']] as const) {
      campaign = takePhoto(campaign, overCrater(24, trackForSite(site)!.at(-1)!), id)
    }
    const used = creditSavedPhotos(open(campaign, 'lines-in-the-sand'))
    expect(used.missions.find((item) => item.id === 'lines-in-the-sand')).toMatchObject({ taken: [0, 1], status: 'captured' })
    expect(used.outbound).toHaveLength(2)
    expect(used.log.map((item) => item.text)).toEqual([
      'Lines in the sand: photos you took earlier were used for “Photograph the first line” and “Photograph the second line”.',
    ])
  })

  it('leaves a picture just taken for a step unmarked', () => {
    const shot = takePhoto(open(createCampaign(), 'lines-in-the-sand'), overCrater(24, trackForSite('tracks-1')!.at(-1)!), 'g1')
    expect(shot.missions.find((item) => item.id === 'lines-in-the-sand')?.taken).toEqual([0])
    expect(creditSavedPhotos(shot)).toBe(shot)
    expect(creditedPhoto(shot.photos, 'lines-in-the-sand', 0)).toBeUndefined()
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

  it('fits only the current shot of an ordered mission, and a photo once per mission', () => {
    const [def] = parseMissions([
      {
        id: 'saved-test',
        title: 'T',
        briefing: 'b',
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
