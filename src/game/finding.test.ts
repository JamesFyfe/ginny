import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { formatBriefingDist, formatCompassDist, insideSearchArea, roundMissionMetres, searchAreaFor, searchMark } from './finding.ts'
import type { ShotDef } from './mission.ts'
import { trackForSite } from './siteGround.ts'

describe('coarse mission distance', () => {
  it('shows <50 inside 50 m, nearest 50 m from 50–300 m, nearest 100 m above 300 m', () => {
    expect(roundMissionMetres(0)).toBeNull()
    expect(roundMissionMetres(49.9)).toBeNull()
    expect(roundMissionMetres(50)).toBe(50)
    expect(roundMissionMetres(63)).toBe(50)
    expect(roundMissionMetres(80)).toBe(100)
    expect(roundMissionMetres(275)).toBe(300)
    expect(roundMissionMetres(300)).toBe(300)
    expect(roundMissionMetres(301)).toBe(300)
    expect(roundMissionMetres(350)).toBe(400)
    expect(roundMissionMetres(436)).toBe(400)
    expect(roundMissionMetres(1240)).toBe(1200)
  })

  it('formats briefing and compass text from the same steps', () => {
    expect(formatBriefingDist(40)).toBe('<50 metres')
    expect(formatBriefingDist(63)).toBe('50 metres')
    expect(formatBriefingDist(436)).toBe('400 metres')
    expect(formatCompassDist(40)).toBe('<50')
    expect(formatCompassDist(80)).toBe('100 m')
    expect(formatCompassDist(1240)).toBe('1.2 km')
  })
})

describe('search area', () => {
  it('is larger than the true landing and hides the compass once Ginny is inside', () => {
    const shot: ShotDef = { label: 'Land', site: 'first-hop', radius: 3, landed: true, arrive: true, bytes: 0 }
    const area = searchAreaFor(shot)
    expect(area).not.toBeNull()
    expect(area!.x).toBe(sites['first-hop'].x)
    expect(area!.z).toBe(sites['first-hop'].z)
    expect(area!.radius).toBeGreaterThan(3)
    expect(insideSearchArea(sites['first-hop'].x, sites['first-hop'].z, area!)).toBe(true)
    expect(insideSearchArea(sites['first-hop'].x + area!.radius + 1, sites['first-hop'].z, area!)).toBe(false)
  })

  it.each(['tracks-1', 'tracks-2'])('includes the full length of %s in the search area', (site) => {
    const area = searchAreaFor({ label: 'Line', site, landed: false, bytes: 1, frame: 'site' })!
    expect(trackForSite(site)!.every(({ x, z }) => insideSearchArea(x, z, area))).toBe(true)
  })

  it('grows with a large subject, and skips Percy', () => {
    const crater: ShotDef = { label: 'Crater', site: 'pedestal-crater', landed: false, bytes: 1, frame: 'site' }
    const area = searchAreaFor(crater)
    expect(area!.radius).toBeGreaterThan(14)
    const percy: ShotDef = { label: 'Percy', site: 'rover', landed: true, bytes: 1, frame: 'rover' }
    expect(searchAreaFor(percy)).toBeNull()
  })

  it('aims at the rendezvous for a shot of Percy there and hides the pip on entry', () => {
    const shot: ShotDef = { label: 'Meet', site: 'stair-2', frame: 'rover', radius: 10, landed: true, bytes: 1 }
    const area = searchAreaFor(shot)!
    const { x, z } = sites['stair-2']
    expect(searchMark(x - 100, z, area)?.bearing).toBeCloseTo(90)
    expect(searchMark(x, z + area.radius, area)).toBeNull()
    expect(searchMark(x, z + area.radius + 1, area)?.bearing).toBeCloseTo(0)
  })

  it('points truly at the target and turns smoothly on a pass close by', () => {
    // Flying past just outside each mission's search area, a metre at a time: the tick
    // follows the real bearing and never jumps.
    for (const site of ['ventifacts', 'route-south', 'stair-2'] as const) {
      const area = searchAreaFor({ label: 'Pass', site, bytes: 1 } as ShotDef)!
      let last: number | null = null
      for (let along = -300; along <= 300; along += 1) {
        const x = area.x + along
        const z = area.z + area.radius + 5
        const { bearing } = searchMark(x, z, area)!
        const real = (Math.atan2(area.x - x, z - area.z) * 180) / Math.PI
        expect(Math.abs(((bearing - real + 540) % 360) - 180)).toBeLessThan(1e-6)
        if (last != null) expect(Math.abs(((bearing - last + 540) % 360) - 180)).toBeLessThan(2)
        last = bearing
      }
    }
  })

  it('honours an optional searchRadius override', () => {
    const shot: ShotDef = { label: 'Land', site: 'first-hop', radius: 3, landed: true, arrive: true, bytes: 0 }
    expect(searchAreaFor(shot, 80)?.radius).toBe(80)
  })
})
