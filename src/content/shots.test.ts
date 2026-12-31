import { describe, expect, it } from 'vitest'
import { siteById, siteScatters } from '../config/sites.ts'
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
  if (shot.work?.kind === 'winch') return `winch ${shot.work.job}`
  return 'photo'
}

describe('multi-shot sites', () => {
  it.each([
    ['lines-in-the-sand', 50],
    ['the-view-from-the-butte', 900],
    ['the-tone', 50],
  ] as const)('separates the two targets actually assigned to %s', (id, minimum) => {
    const sites = targets(id)
    expect(sites).toHaveLength(2)
    const [first, second] = sites
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThanOrEqual(minimum)
  })

  it('listens at two visually distinct sites', () => {
    const colours = targets('the-tone').map((site) => siteScatters.find((scatter) => scatter.site === site.id)?.color)
    expect(colours).not.toContain(undefined)
    expect(colours[0]).not.toBe(colours[1])
    expect(byId.get('the-tone')!.shots.every((shot) => shot.arrive)).toBe(true)
  })

  it('briefs each second site relative to the first, and only takes sites in any order when they are all pictures', () => {
    for (const { id, briefing = '' } of raw) {
      const def = byId.get(id)!
      const places = [...new Set(def.shots.map((shot) => shot.site).filter((site) => site && site !== 'rover'))]
      if (places.length < 2) continue
      expect(def.ordered || def.shots.every((shot) => shot.frame), id).toBe(true)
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
    for (const id of ['lines-in-the-sand', 'a-way-up', 'the-old-delta']) {
      const shots = byId.get(id)!.shots
      expect(shots.length, id).toBeGreaterThanOrEqual(1)
      expect(shots.length, id).toBeLessThanOrEqual(2)
    }
  })

  it.each([
    ['the-river-layer-by-layer', 'north-wall', 3],
  ] as const)('keeps the height bands on one wall in ascending order for %s', (id, site, count) => {
    const def = byId.get(id)!
    expect(def.ordered).toBe(true)
    if (id === 'the-river-layer-by-layer') expect(def.shots[0]).toMatchObject({ site: 'sunbar', arrive: true })
    const photos = def.shots.filter((shot) => actionKind(shot) === 'photo')
    expect(photos).toHaveLength(count)
    for (const [index, shot] of photos.entries()) {
      expect(shot.site).toBe(site)
      expect(shot.minAgl).toBeGreaterThanOrEqual(photos[index - 1]?.maxAgl ?? 0)
      expect(shot.maxAgl).toBeGreaterThan(shot.minAgl!)
    }
  })

  it('takes all three levels of the crater\'s edge, in any order, from within 30 m', () => {
    const def = byId.get('the-crater-wall')!
    expect(def.ordered).toBe(false)
    expect(def.shots.map((shot) => shot.part)).toEqual(['cliff', 'talus', 'slope'])
    for (const shot of def.shots) {
      expect(shot).toMatchObject({ reach: 30, orLanded: true })
      expect(shot.site ?? shot.minAgl ?? shot.maxAgl).toBeUndefined()
    }
  })

  it('keeps the route, the reading on the rock tower and both named skylights', () => {
    expect(targets('a-way-up').map((site) => site.id)).toEqual(['stair-2', 'stair-3'])
    expect(byId.get('the-rock-tower')!.shots).toMatchObject([
      { site: 'temple', landed: true, instrument: 'spectrometer' },
    ])
    expect(byId.get('warm-skylights')!.shots).toMatchObject([
      { site: 'first-light', night: true, light: true, work: { kind: 'winch', job: 'probe' } },
      { site: 'middle-eye', night: true, light: true, work: { kind: 'winch', job: 'probe' } },
      { site: 'rover', arrive: true },
    ])
  })

  it('reserves longer sequences of one action for routes, wall heights and rescue views', () => {
    const longer = missions.filter((def) => def.shots.length > 2 && new Set(def.shots.map(actionKind)).size === 1)
    expect(longer.map((def) => def.id).sort()).toEqual(['stuck-on-the-ramp', 'the-climb', 'the-crater-wall', 'three-ears'])
  })
})
