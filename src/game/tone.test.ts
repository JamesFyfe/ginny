import { describe, expect, it } from 'vitest'
import { plan, routeStops } from '../config/map.ts'
import { siteById, type SiteId } from '../config/sites.ts'
import { toneTuning } from '../config/tone.ts'
import { initialMissions, missions } from './mission.ts'
import { toneAloud, toneAt, toneClarity, toneFacing, toneHeard, toneKnown, tonePulse } from './tone.ts'

const at = (id: SiteId) => {
  const site = siteById(id)!
  return toneAt(site.x, site.z)
}

describe('the tone', () => {
  it('is unknown until Percy finds it', () => {
    expect(toneKnown([])).toBe(false)
    expect(toneKnown(['the-tone'])).toBe(true)
  })

  it('is clearly stronger at the second listening stop, and comes from the east at both', () => {
    const [brown, green] = [at('tone-1'), at('tone-3')]
    expect(brown.strength).toBeGreaterThan(toneTuning.floor * 2)
    expect(green.strength).toBeGreaterThan(brown.strength * 1.4)
    for (const spot of [brown, green]) {
      expect(spot.bearing).toBeGreaterThan(60)
      expect(spot.bearing).toBeLessThan(135)
    }
  })

  it('grows and clears up chamber by chamber through the tube', () => {
    const levels = (['first-light', 'middle-eye', 'dim-eye', 'the-choke'] as const).map((id) => at(id).strength)
    for (let i = 1; i < levels.length; i += 1) expect(levels[i]).toBeGreaterThan(levels[i - 1])
    expect(toneClarity(levels[0])).toBeLessThan(0.8)
    expect(toneClarity(levels[3])).toBeGreaterThan(0.95)
  })

  it('points at the volcano from the foothills and grows on every ledge to the vent', () => {
    const camp = plan(routeStops.at(-1)!.at)
    const ledges = (['lava-bench', 'spatter-rim', 'collapse-shelf', 'shoulder', 'summit-rim', 'summit-vent'] as const).map((id) => at(id))
    const levels = [toneAt(camp.x, camp.z), ...ledges]
    for (let i = 1; i < levels.length; i += 1) expect(levels[i].strength).toBeGreaterThan(levels[i - 1].strength)
    expect(levels.at(-1)!.strength).toBeCloseTo(1, 2)
    expect(levels[1].bearing).toBeGreaterThan(80)
    expect(levels[1].bearing).toBeLessThan(115)
  })

  it('is lost under the rotors at the springs, but not in the tube or over the vent', () => {
    const field = at('tone-3')
    expect(toneHeard(field, 0, field.bearing)).toBeGreaterThan(0)
    expect(toneHeard(field, 1, field.bearing)).toBe(0)
    for (const id of ['the-choke', 'summit-vent'] as const) {
      expect(toneHeard(at(id), 1, at(id).bearing), id).toBeGreaterThan(0.2)
    }
  })

  it('plays aloud only near a source, or at a listening stop of the open mission', () => {
    const aloud = (id: SiteId, open = 'none') => toneAloud({ missions: initialMissions(missions).map((state) => (state.id === open ? { ...state, status: 'active' as const } : state)) }, siteById(id)!.x, siteById(id)!.z)
    for (const id of ['the-choke', 'dim-eye', 'summit-rim', 'summit-vent'] as const) expect(aloud(id), id).toBe(1)
    for (const id of ['tone-1', 'tone-3', 'lava-bench', 'collapse-shelf', 'first-light'] as const) expect(aloud(id), id).toBe(0)
    expect(aloud('tone-1', 'the-tone')).toBe(1)
    // The meter still leads the way there.
    expect(at('collapse-shelf').strength).toBeGreaterThan(toneTuning.floor)
  })

  it('peaks with the view on it', () => {
    expect(toneFacing(0)).toBeCloseTo(1)
    expect(toneFacing(360)).toBeCloseTo(1)
    expect(toneFacing(45)).toBeLessThan(0.9)
    expect(toneFacing(180)).toBeCloseTo(toneTuning.behind)
  })

  it('beats once a period', () => {
    expect(tonePulse(toneTuning.period / 4)).toBeCloseTo(1)
    expect(tonePulse(toneTuning.period * 0.75)).toBe(0)
    expect(tonePulse(toneTuning.period * 5.25)).toBeCloseTo(1)
  })
})
