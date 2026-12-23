import { describe, expect, it } from 'vitest'
import { dustDevilTracks, siteById, siteScatters } from '../config/sites.ts'
import { craterParts } from '../game/map.ts'
import { missions, type ShotDef } from '../game/mission.ts'
import raw from './missions.json'

const byId = new Map(missions.map((def) => [def.id, def]))

function targets(id: string) {
  return byId.get(id)!.shots.map((shot) => siteById(shot.site!)!)
}

function actionKind(shot: ShotDef): string {
  if (shot.sample) return 'sample'
  if (shot.arrive) return 'arrive'
  if (shot.instrument) return 'reading'
  return 'photo'
}

describe('multi-shot sites', () => {
  it.each([
    ['dust-devil-tracks', 50],
    ['secondary-chain', 200],
    ['foothills-scout', 50],
    ['the-tone', 50],
  ] as const)('separates the two targets actually assigned to %s', (id, minimum) => {
    const sites = targets(id)
    expect(sites).toHaveLength(2)
    const [first, second] = sites
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThanOrEqual(minimum)
  })

  it('puts the dust-devil photographs on two separate drawn streaks', () => {
    const tracks = targets('dust-devil-tracks').map((site) =>
      dustDevilTracks.find((track) => track.points.some(([x, z]) => x === site.x && z === site.z)),
    )
    expect(tracks[0]).toBeDefined()
    expect(tracks[1]).toBeDefined()
    expect(tracks[1]).not.toBe(tracks[0])
  })

  it('uses two distinct craters and two visually distinct listening sites', () => {
    expect(targets('secondary-chain').map((site) => site.kind)).toEqual(['crater', 'crater'])
    const colours = targets('the-tone').map((site) => siteScatters.find((scatter) => scatter.site === site.id)?.color)
    expect(colours).not.toContain(undefined)
    expect(colours[0]).not.toBe(colours[1])
    expect(byId.get('the-tone')!.shots.every((shot) => shot.arrive)).toBe(true)
  })

  it('briefs each second site relative to the first and opens the sites in order', () => {
    for (const { id, briefing } of raw) {
      const def = byId.get(id)!
      const places = [...new Set(def.shots.map((shot) => shot.site).filter((site) => site && site !== 'rover'))]
      if (places.length < 2) continue
      expect(def.ordered, id).toBe(true)
      const [first, second] = places
      for (const key of ['dist', 'dir']) {
        const start = briefing.indexOf(`{${key}:${first}}`)
        expect(start, id).toBeGreaterThanOrEqual(0)
        expect(briefing.indexOf(`{${key}:${first}>${second}}`), id).toBeGreaterThan(start)
      }
    }
  })
})

describe('multi-shot missions', () => {
  it('cuts similar repeats to one or two shots', () => {
    for (const id of ['boulder-tracks', 'lobate-ejecta', 'fin-yard', 'carbonate-vein']) {
      const shots = byId.get(id)!.shots
      expect(shots.length, id).toBeGreaterThanOrEqual(1)
      expect(shots.length, id).toBeLessThanOrEqual(2)
    }
  })

  it.each([
    ['canyon-section', 'north-wall', 4],
  ] as const)('keeps the height bands on one wall in ascending order for %s', (id, site, count) => {
    const def = byId.get(id)!
    expect(def.ordered).toBe(true)
    if (id === 'canyon-section') expect(def.shots[0]).toMatchObject({ site: 'sunbar', arrive: true })
    const photos = def.shots.filter((shot) => actionKind(shot) === 'photo')
    expect(photos).toHaveLength(count)
    for (const [index, shot] of photos.entries()) {
      expect(shot.site).toBe(site)
      expect(shot.minAgl).toBeGreaterThanOrEqual(photos[index - 1]?.maxAgl ?? 0)
      expect(shot.maxAgl).toBeGreaterThan(shot.minAgl!)
    }
  })

  it('takes each part of the crater edge once, in any order, from within 10 m', () => {
    const def = byId.get('wall-strata')!
    expect(def.ordered).toBe(false)
    expect(def.shots.map((shot) => shot.part)).toEqual([...craterParts])
    for (const shot of def.shots) {
      expect(shot).toMatchObject({ reach: 10, orLanded: true })
      expect(shot.site ?? shot.minAgl ?? shot.maxAgl).toBeUndefined()
    }
  })

  it('keeps the route, the two views of the rock tower and both named skylights', () => {
    expect(targets('stair-scout').map((site) => site.id)).toEqual(['stair-1', 'stair-2', 'stair-3'])
    expect(byId.get('the-temple')!.shots).toMatchObject([
      { site: 'temple', overhead: true, whole: true },
      { site: 'temple-foot', minAgl: 3, maxAgl: 15 },
    ])
    expect(byId.get('warm-skylights')!.shots).toMatchObject([
      { site: 'first-light', night: true, light: true },
      { site: 'middle-eye', night: true, light: true },
      { site: 'rover', arrive: true },
    ])
  })

  it('reserves longer sequences of one action for routes, wall heights and rescue views', () => {
    const longer = missions.filter((def) => def.shots.length > 2 && new Set(def.shots.map(actionKind)).size === 1)
    expect(longer.map((def) => def.id).sort()).toEqual(['stair-scout', 'stuck-stair', 'the-climb', 'wall-strata'])
  })
})
