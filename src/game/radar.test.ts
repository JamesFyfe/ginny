import { describe, expect, it } from 'vitest'
import { holdPoint } from '../config/holds.ts'
import { rockKeepOuts } from '../config/keepOuts.ts'
import { mapLayout, plan } from '../config/map.ts'
import { playArea } from '../config/playArea.ts'
import { radarTuning } from '../config/radar.ts'
import { rockAssets } from '../config/rocks.ts'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { cloneCampaign, createCampaign, campaignFromSave, stepCampaign, takePhoto, type Campaign, type CampaignTick } from './campaign.ts'
import { missions, missionById, type MissionState } from './mission.ts'
import { outsideWorld, playDetail } from './playArea.ts'
import { foundParts, radarCue, radarRuns, radarSight, readStations, surveyProgress } from './radar.ts'
import { polylineDistance } from './map.ts'
import { rockHeightRatio, scatterRocks } from './rocks.ts'
import { lineInPicture, radarStand, surveyById, surveys, underground, type Survey } from './survey.ts'
import { terrainHeight } from './terrain.ts'
import { tubeSpace } from './tube.ts'
import { powerConfigFor } from './upgrades.ts'
import { workDone } from './work.ts'
import { saveFromCampaign } from '../state/save.ts'
import { doWork } from '../test/work.ts'

/** Hovering on the stock rotors (docs/plan.md). */
const hoverWatts = 336

/** The board with `id` as the open mission and the radar fitted. */
function openAt(id: string, owned = ['radar-1']): Campaign {
  const campaign = createCampaign()
  const index = campaign.missions.findIndex((state) => state.id === id)
  return {
    ...campaign,
    owned,
    missions: campaign.missions.map((state, i): MissionState => {
      const chain = !missions[i].urgent
      return { ...state, status: chain && i < index ? 'complete' : i === index ? 'available' : 'locked' }
    }),
  }
}

const traced = missions.flatMap((def) =>
  def.shots.flatMap((shot, index) => (shot.work?.kind === 'trace' ? [{ def, index, shot, work: shot.work, survey: surveyById(shot.work.survey)! }] : [])),
)
const [polygons, tube, foothills] = ['cracked-ground', 'under-the-skylights', 'through-the-lava'].map((id) => traced.find((item) => item.def.id === id)!)

const taken = (campaign: Campaign, id: string) => campaign.missions.find((state) => state.id === id)!.taken
const stationsOf = (campaign: Campaign, survey: Survey) => campaign.surveys?.[survey.def.id]?.stations ?? []

/** One tick over a point, legal unless `tick` says otherwise. */
function over(campaign: Campaign, at: { x: number; z: number }, tick: Partial<CampaignTick> = {}): Campaign {
  const agl = tick.agl ?? 8
  return stepCampaign(campaign, { dt: 0.05, drawWatts: 0, roverDistance: 300, airborne: true, rotorSpeed: 1, speed: 6, agl, craft: { x: at.x, z: at.z, agl }, ...tick })
}

describe('what is under the ground', () => {
  it('has the lava tube where the map has it, from above', () => {
    for (const point of [[2742, 1055], [2835, 1080], [2920, 1118], [3075, 1175]] as const) {
      const { x, z } = plan(point)
      const { hollow } = underground(x, z)
      const space = tubeSpace(x, z, terrainTuning)!
      expect(hollow, point.join()).not.toBeNull()
      expect(hollow!.depth).toBeCloseTo(space.top - space.roof)
      expect(hollow!.depth).toBeGreaterThan(3)
      expect(space.floor).toBeCloseTo(terrainHeight(x, z, terrainTuning))
      expect(hollow!.height).toBeGreaterThan(6)
      // Well to the side of it there is rock.
      expect(underground(x, z - 100).hollow, point.join()).toBeNull()
    }
    // Open to the sky under a skylight.
    const eye = plan(mapLayout.skylights[1].at)
    expect(underground(eye.x, eye.z).hollow!.depth).toBe(0)
  })

  it('has ice too deep for the seasons to reach under the cracked ground, thinning to nothing at its edge', () => {
    const { survey } = polygons
    const { x, z } = sites.polygons
    expect(underground(x, z).ice!.depth).toBeGreaterThan(6)
    expect(underground(x, z).ice!.depth).toBeLessThan(9)
    for (const station of survey.stations) {
      const out = Math.hypot(station.x - x, station.z - z)
      const toward = (metres: number) => ({ x: x + ((station.x - x) / out) * (out + metres), z: z + ((station.z - z) / out) * (out + metres) })
      const inside = toward(-8)
      const outside = toward(2)
      expect(underground(inside.x, inside.z).ice).not.toBeNull()
      expect(underground(outside.x, outside.z).ice).toBeNull()
      const near = toward(-0.7)
      expect(underground(near.x, near.z).ice!.thickness).toBeLessThan(underground(inside.x, inside.z).ice!.thickness)
    }
    // The edge wanders well off the ring of the stain, so the ground does not give it away.
    const out = survey.stations.map((station) => Math.hypot(station.x - x, station.z - z))
    expect(Math.max(...out) - Math.min(...out)).toBeGreaterThan(15)
  })

  it('has the tube ice thickest at the patch she drills, and none in the sun or the cave-in', () => {
    const ice = (at: { x: number; z: number }) => underground(at.x, at.z, true).ice?.thickness ?? 0
    const best = tube.survey.stations.reduce((a, b) => (ice(b) > ice(a) ? b : a))
    expect(Math.hypot(best.x - sites['dim-eye'].x, best.z - sites['dim-eye'].z)).toBeLessThan(tube.survey.def.spacing)
    expect(ice(best)).toBeGreaterThan(3)
    expect(ice(tube.survey.stations[0])).toBeLessThan(ice(best) - 1)
    expect(ice(sites['middle-eye'])).toBe(0)
    expect(ice(plan([3140, 1221]))).toBe(0)
  })

  it('has the hollows along Percy\'s track, with solid rock between them', () => {
    const { survey } = foothills
    for (const station of survey.stations) {
      const { hollow } = underground(station.x, station.z)
      expect(hollow!.depth).toBeGreaterThan(0.8)
      expect(hollow!.depth).toBeLessThan(2.6)
      // Flying the track shows every one in the picture.
      expect(polylineDistance(station.x, station.z, survey.track).distance).toBeLessThan(radarTuning.swath - 3)
    }
    const solid = survey.track.filter((point) => !underground(point.x, point.z).hollow)
    expect(solid.length / survey.track.length).toBeGreaterThan(0.5)
  })
})

describe('the surveys', () => {
  it('has one for every trace step, and a step for every one', () => {
    expect(traced.map((item) => item.def.id)).toEqual(['cracked-ground', 'under-the-skylights', 'through-the-lava'])
    expect(traced.map((item) => item.survey)).toEqual([...surveys])
    for (const { def, shot } of traced) {
      expect(def.upgrades, def.id).toContain('radar-1')
      expect(shot.bytes).toBeGreaterThan(0)
    }
  })

  it('takes a minute or two to fly, with a station every 8 to 10 m', () => {
    for (const { def, survey } of traced) {
      const { stations } = survey
      for (const [i, station] of stations.entries()) {
        if (i === 0 || stations[i - 1].part !== station.part) continue
        const gap = Math.hypot(station.x - stations[i - 1].x, station.z - stations[i - 1].z)
        expect(gap, def.id).toBeGreaterThan(5.5)
        expect(gap, def.id).toBeLessThan(10)
      }
    }
    const length = (survey: Survey) => survey.stations.length * survey.def.spacing
    expect(length(polygons.survey)).toBeGreaterThan(200)
    expect(length(polygons.survey)).toBeLessThan(340)
    expect(length(tube.survey)).toBeLessThan(90)
  })

  it('puts every station over open ground in the play area, clear of the rocks', () => {
    for (const { def, shot, survey } of [polygons, foothills]) {
      const bounds = {
        minX: survey.centre.x - survey.reach - 12, maxX: survey.centre.x + survey.reach + 12,
        minZ: survey.centre.z - survey.reach - 12, maxZ: survey.centre.z + survey.reach + 12,
      }
      const rocks = scatterRocks(terrainTuning, rockAssets, bounds, rockKeepOuts)
      for (const station of survey.stations) {
        const label = `${def.id} ${station.x.toFixed(0)},${station.z.toFixed(0)}`
        expect(outsideWorld(station.x, station.z, playArea), label).toBe(false)
        expect(playDetail(station.x, station.z, playArea), label).toBe(1)
        expect(tubeSpace(station.x, station.z, terrainTuning), label).toBeNull()
        const ground = terrainHeight(station.x, station.z, terrainTuning)
        for (const rock of rocks) {
          const radius = rockAssets[rock.asset].radius * rock.scale
          if (Math.hypot(rock.x - station.x, rock.z - station.z) > radius + 1) continue
          const top = terrainHeight(rock.x, rock.z, terrainTuning) + radius * rockHeightRatio[rockAssets[rock.asset].role]
          expect(top - ground, `${label}: rock in the band`).toBeLessThan(shot.minAgl! + 1)
        }
        // No step in the ground she could fly into at the bottom of the band.
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2
          expect(terrainHeight(station.x + 6 * Math.cos(a), station.z + 6 * Math.sin(a), terrainTuning) - ground, label).toBeLessThan(shot.maxAgl! / 2)
        }
      }
    }
  })

  it('leaves room to fly the whole band in the tube', () => {
    const { survey, shot } = tube
    expect(survey.inside).toBe(true)
    for (const station of survey.stations) {
      for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const space = tubeSpace(station.x + dx, station.z + dz, terrainTuning)
        expect(space).not.toBeNull()
        expect(space!.roof - space!.floor, `${station.x.toFixed(0)}`).toBeGreaterThan(shot.maxAgl!)
      }
      expect(terrainHeight(station.x, station.z, terrainTuning)).toBeCloseTo(mapLayout.tube.floor, 0)
    }
  })
})

describe('reading a survey', () => {
  const station = polygons.survey.stations[4]

  it('reads a station flown over low and slow, and keeps it', () => {
    const read = over(openAt('cracked-ground'), station)
    expect(stationsOf(read, polygons.survey)).toEqual([4])
    expect(workDone(read, 'cracked-ground', 0)).toBeGreaterThan(0)
    expect(stationsOf(over(read, { x: station.x + 60, z: station.z }), polygons.survey)).toEqual([4])
  })

  it('reads nothing too high, too low, too fast, too far off, on the ground or without the radar', () => {
    const board = openAt('cracked-ground')
    const none = (campaign: Campaign) => expect(stationsOf(campaign, polygons.survey)).toEqual([])
    none(over(board, station, { agl: 21 }))
    none(over(board, station, { agl: 2.5 }))
    none(over(board, station, { speed: radarTuning.maxSpeed }))
    none(over(board, station, { speed: 14 }))
    none(over(board, { x: station.x * 2 - sites.polygons.x, z: station.z * 2 - sites.polygons.z }))
    none(over(board, station, { airborne: false, grounded: true }))
    none(over(openAt('cracked-ground', []), station))
    none(over(openAt('green-sand'), station))
    expect(stationsOf(over(board, station, { agl: 20, speed: 8.9 }), polygons.survey)).toHaveLength(1)
  })

  it('breaks up toward the speed limit and the top of the band before it is lost', () => {
    const sight = (height: number, speed: number) => radarSight(polygons.survey, polygons.shot, { inside: false, height }, speed)
    expect(sight(8, 6)).toEqual({ sight: 'ok', clear: 1 })
    expect(sight(8, 8.5)).toMatchObject({ sight: 'ok', clear: 0.5 })
    expect(sight(8, 9)).toEqual({ sight: 'fast', clear: 0 })
    expect(sight(19.5, 6).clear).toBeLessThan(0.5)
    expect(sight(20.1, 6)).toEqual({ sight: 'high', clear: 0 })
    expect(sight(2, 12)).toEqual({ sight: 'low', clear: 0 })
  })

  it('counts height from the ground over the tube\'s roof, and reads its ice only from inside', () => {
    const at = tube.survey.stations[3]
    const space = tubeSpace(at.x, at.z, terrainTuning)!
    const onTop = space.top - space.floor + 5
    expect(radarStand(at.x, at.z, 5)).toEqual({ inside: true, height: 5 })
    expect(radarStand(at.x, at.z, onTop).inside).toBe(false)
    expect(radarStand(at.x, at.z, onTop).height).toBeCloseTo(5)
    expect(stationsOf(over(openAt('under-the-skylights'), at, { agl: onTop }), tube.survey)).toEqual([])
    expect(stationsOf(over(openAt('under-the-skylights'), at, { agl: 5 }), tube.survey)).toHaveLength(1)
  })

  it('runs only near the survey, and not from high up', () => {
    const { survey } = foothills
    const start = survey.track[0]
    expect(radarRuns(survey, start.x, start.z, { inside: false, height: 40 })).toBe(true)
    expect(radarRuns(survey, start.x, start.z, { inside: false, height: 100 })).toBe(false)
    expect(radarRuns(survey, start.x - 80, start.z, { inside: false, height: 8 })).toBe(false)
  })

  it.each(['cracked-ground', 'under-the-skylights', 'through-the-lava'])('finishes %s at its share, with one file to send', (id) => {
    const { def, index, survey, work } = traced.find((item) => item.def.id === id)!
    const flown = doWork(openAt(id), def, index)
    expect(taken(flown, id)).toEqual([index])
    const read = readStations(survey, flown.surveys![survey.def.id])
    expect(read.size).toBeGreaterThanOrEqual(Math.ceil(work.share * survey.stations.length))
    expect(surveyProgress(survey, read, work.share)).toBe(1)
    expect(flown.files.map((file) => file.id)).toEqual([`reading-${id}-${index}`])
    // Not a station short of it.
    const before = { ...openAt(id), surveys: { [survey.def.id]: { stations: [...read].slice(0, Math.ceil(work.share * survey.stations.length) - 2) } } }
    const nearly = over(before, survey.stations[[...read][0]], { agl: 5 })
    expect(taken(nearly, id)).toEqual([])
    expect(workDone(nearly, id, index)).toBeLessThan(1)
  })

  it('takes no press of P for it', () => {
    const shutter = { x: station.x, z: station.z, yaw: 0, agl: 8, airborne: true, grounded: false, crashed: false, rover: { x: 0, z: 0 } }
    const pressed = takePhoto(openAt('cracked-ground'), shutter)
    expect(taken(pressed, 'cracked-ground')).toEqual([])
    expect(pressed.files).toEqual([])
  })

  it('keeps what is read through a save, and gives it back after a crash', () => {
    const board = openAt('through-the-lava')
    const resume = cloneCampaign(over(board, foothills.survey.stations[0]))
    const further = over(resume, foothills.survey.stations[1])
    const back = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(further))))
    expect(back.surveys).toEqual(further.surveys)
    expect(workDone(back, 'through-the-lava', 0)).toBe(workDone(further, 'through-the-lava', 0))
    expect(stationsOf(resume, foothills.survey)).toEqual([0])
    // And it goes on from there.
    expect(stationsOf(over(back, foothills.survey.stations[2]), foothills.survey)).toHaveLength(3)
  })

  it('loads older saves with these missions part done', () => {
    const older = (id: string, state: Partial<MissionState>, files: string[]) => {
      const board = openAt(id)
      const saved = saveFromCampaign({
        ...board,
        missions: board.missions.map((item) => (item.id === id ? { ...item, ...state } : item)),
        files: files.map((file) => ({ id: file, missionId: id, bytes: 1000, agl: 5 })),
      })
      return campaignFromSave({ ...saved, work: undefined, surveys: undefined })
    }
    // On the board and not begun: the survey is still to fly.
    const fresh = older('cracked-ground', { status: 'available' }, [])
    expect(taken(fresh, 'cracked-ground')).toEqual([])
    expect(stationsOf(over(fresh, station), polygons.survey)).toHaveLength(1)
    // The old radar press counts for the survey; the drilling is still open.
    const pressed = older('under-the-skylights', { status: 'active', taken: [0] }, ['reading-dim-eye-0'])
    expect(taken(pressed, 'under-the-skylights')).toEqual([0])
    expect(pressed.missions.find((state) => state.id === 'under-the-skylights')!.status).toBe('active')
    // Two photos have become one survey: one taken is enough, and it sends.
    for (const photos of [[0], [0, 1]]) {
      const half = older('through-the-lava', { status: photos.length > 1 ? 'captured' : 'active', taken: photos }, photos.map((i) => `photo-foothills-scout-${i}`))
      expect(taken(half, 'through-the-lava')).toEqual([0])
      expect(half.missions.find((state) => state.id === 'through-the-lava')!.status).toBe('captured')
      expect(half.outbound).toHaveLength(photos.length)
    }
    // Only the last one: nothing to keep, and the survey is open.
    const last = older('through-the-lava', { status: 'active', taken: [1] }, ['photo-foothills-scout-1'])
    expect(taken(last, 'through-the-lava')).toEqual([])
    const flown = doWork(last, missionById(missions, 'through-the-lava')!, 0)
    expect(taken(flown, 'through-the-lava')).toEqual([0])
  })

  it('forgets stations a changed survey no longer has', () => {
    expect([...readStations(tube.survey, { stations: [0, 0, 3, 99, -1] })]).toEqual([0, 3])
  })
})

/**
 * Flies by the picture alone: what is under a strip square to the nose, 14 m to each side,
 * sampled every half metre. Nothing here knows where the stations are.
 */
function pilot(item: (typeof traced)[number], start: { x: number; z: number; heading: number }, seconds: number) {
  const { def, index, survey } = item
  let campaign = openAt(def.id)
  let { x, z, heading } = start
  let last: number | null = null
  let drift = 0
  let time = 0
  const dt = 0.1
  const agl = 8
  const { swath } = radarTuning
  const see = (): number | null => {
    const a = (heading * Math.PI) / 180
    const hit: number[] = []
    let ice: boolean | null = null
    for (let off = -swath; off <= swath; off += 0.5) {
      const { ice: here, hollow } = underground(x + Math.cos(a) * off, z + Math.sin(a) * off)
      // Ice kept on the left: the edge is where it stops. A hollow: its middle.
      if (survey.def.kind === 'edge') {
        if (ice === true && !here) hit.push(off - 0.25)
        ice = here != null
      } else if (hollow) hit.push(off)
    }
    if (hit.length === 0) return null
    if (survey.def.kind === 'edge') return hit.reduce((best, off) => (Math.abs(off - (last ?? 0)) < Math.abs(best - (last ?? 0)) ? off : best))
    return hit.reduce((sum, off) => sum + off, 0) / hit.length
  }
  let following = survey.def.kind !== 'edge'
  let covered = 0
  while (time < seconds && !taken(campaign, def.id).includes(index)) {
    time += dt
    let speed = 7
    let rate = 0
    const off = see()
    if (!following) {
      // Outward until the ice stops, then round to the left until its edge is in the picture.
      if (!underground(x, z).ice) {
        speed = 1
        rate = -60
        if (off != null) following = true
      }
    } else if (off != null) {
      // Ease in toward the middle, never cutting across it: at most about a 30° approach.
      drift += ((last == null ? 0 : (off - last) / dt) - drift) * 0.3
      rate = 8 * Math.min(5, Math.max(-5, off)) + 13 * drift
    } else {
      if (survey.def.kind === 'edge') {
        // Off the picture: turn back to the side it went.
        rate = Math.sign(last ?? -1) * 50
        speed = 3
      } else {
        // Between hollows: along the dashed track, which shows on the ground.
        const hit = polylineDistance(x, z, survey.track)
        covered = Math.max(covered, hit.segment)
        const ahead = survey.track[Math.min(survey.track.length - 1, covered + 5)]
        const want = (Math.atan2(ahead.x - x, -(ahead.z - z)) * 180) / Math.PI
        rate = ((((want - heading) % 360) + 540) % 360 - 180) * 3
      }
    }
    if (off != null || survey.def.kind !== 'edge') last = off
    heading += Math.min(60, Math.max(-60, rate)) * dt
    const a = (heading * Math.PI) / 180
    x += Math.sin(a) * speed * dt
    z -= Math.cos(a) * speed * dt
    campaign = stepCampaign(campaign, { dt, drawWatts: 0, roverDistance: 300, airborne: true, rotorSpeed: 1, agl, speed, craft: { x, z, agl } })
  }
  return { done: taken(campaign, def.id).includes(index), time, progress: workDone(campaign, def.id, index), campaign }
}

describe('flying by the picture alone', () => {
  it.each([0, 72, 144, 216, 288])('goes round the ice from the cracked ground, leaving on heading %i', (heading) => {
    const { x, z } = sites.polygons
    const flight = pilot(polygons, { x, z, heading }, 120)
    expect(flight.progress).toBe(1)
    expect(flight.time).toBeGreaterThan(30)
    expect(flight.time).toBeLessThan(65)
  })

  it('finds and follows the hollows along the track in one pass', () => {
    const [start, next] = foothills.survey.track
    const heading = (Math.atan2(next.x - start.x, -(next.z - start.z)) * 180) / Math.PI
    const flight = pilot(foothills, { ...start, heading }, 150)
    expect(flight.progress).toBe(1)
    // With the flight out from Percy, even on the stock pack.
    const pack = powerConfigFor([]).capacityWh
    const out = Math.hypot(start.x - holdPoint(9).x, start.z - holdPoint(9).z) / 11
    expect(((flight.time + out) * hoverWatts * 1.05) / 3600, `${flight.time}`).toBeLessThan(pack * 0.9)
    expect(foundParts(foothills.survey, readStations(foothills.survey, flight.campaign.surveys![foothills.survey.def.id])).length).toBeGreaterThanOrEqual(3)
  })
})

describe('the way back', () => {
  const { survey } = polygons
  const read = new Set([0, 1])
  // Station 0 is due east of the middle, where the edge runs north and south.
  const east = survey.stations[0]

  it('says nothing while the edge is in the picture, or before any of it is found', () => {
    expect(lineInPicture(survey, east.x + 8, east.z, 0, radarTuning.swath)).toBe(true)
    expect(radarCue(survey, read, east.x + 8, east.z, 0)).toBeNull()
    expect(radarCue(survey, new Set(), east.x + 25, east.z, 0)).toBeNull()
  })

  it('points to the side it went, by the way her nose points', () => {
    const cue = (heading: number) => radarCue(survey, read, east.x + 25, east.z, heading)
    expect(cue(0)).toMatchObject({ side: 'left' })
    expect(cue(180)).toMatchObject({ side: 'right' })
    expect(cue(90)).toMatchObject({ side: 'behind' })
    expect(cue(270)).toMatchObject({ side: 'ahead' })
    expect(cue(0)!.metres).toBeLessThanOrEqual(25)
    expect(radarCue(survey, read, east.x + 100, east.z, 0)).toBeNull()
  })

  it('calls her back only to a hollow she has begun and not finished', () => {
    const hollows = foothills.survey
    const first = hollows.stations.flatMap((station, i) => (station.part === 0 ? [i] : []))
    const at = hollows.stations[first[first.length - 1]]
    const away = { x: at.x, z: at.z + 30 }
    expect(radarCue(hollows, new Set([first[0]]), away.x, away.z, 0)).not.toBeNull()
    expect(radarCue(hollows, new Set(first), away.x, away.z, 0)).toBeNull()
    expect(foundParts(hollows, new Set(first))).toEqual([0])
  })
})
