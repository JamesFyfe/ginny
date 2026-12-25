import { describe, expect, it } from 'vitest'
import { moons, planets } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import { bodyInView, moonAt, planetAt } from './skyBodies.ts'
import { sunAt } from './time.ts'
import { dot, length } from './vec.ts'

const [phobos, deimos] = moons
const sol = timeTuning.solSeconds
/** Seconds at `hour` on `onSol` (1-based). */
const at = (onSol: number, hour: number) => (onSol - 1 + hour / 24) * sol
const planet = (id: string, seconds: number) => planetAt(planets.find((def) => def.id === id)!, seconds, timeTuning)

describe('the moons', () => {
  /** Every rise and set over ten sols. */
  function crossings(def: typeof phobos) {
    const found: { up: boolean; at: number; x: number }[] = []
    let before = moonAt(def, 0, timeTuning).direction.y
    for (let t = 60; t < 10 * sol; t += 60) {
      const { direction } = moonAt(def, t, timeTuning)
      if (direction.y > 0 !== before > 0) found.push({ up: direction.y > 0, at: t, x: direction.x })
      before = direction.y
    }
    return found
  }

  it('bring Phobos up in the west and down in the east, about four hours later, more than twice a sol', () => {
    const all = crossings(phobos)
    const rises = all.filter((item) => item.up)
    expect(rises.length).toBeGreaterThanOrEqual(21)
    for (const rise of rises) expect(rise.x).toBeLessThan(-0.9)
    for (const set of all.filter((item) => !item.up)) expect(set.x).toBeGreaterThan(0.9)
    const first = all.findIndex((item) => item.up)
    const hours = (all[first + 1].at - all[first].at) / 3600
    expect(hours).toBeGreaterThan(3.8)
    expect(hours).toBeLessThan(4.6)
  })

  it('keep Deimos up for more than two sols at a time', () => {
    const all = crossings(deimos)
    const first = all.findIndex((item) => item.up)
    expect(all[first].x).toBeGreaterThan(0.9)
    expect((all[first + 1].at - all[first].at) / sol).toBeGreaterThan(2)
  })

  it('are both up at dusk on the first evening', () => {
    for (const def of moons) {
      const moon = moonAt(def, at(1, 18.4), timeTuning)
      expect(moon.direction.y, def.id).toBeGreaterThan(0.2)
      expect(moon.sunlight, def.id).toBe(1)
      expect(length(moon.direction)).toBeCloseTo(1)
    }
  })

  it('put Phobos in the shadow of Mars at midnight, never by day', () => {
    let shaded = 0
    for (let t = 0; t < 10 * sol; t += 300) {
      const { direction, toMars, sunlight } = moonAt(phobos, t, timeTuning)
      const sun = sunAt(t, timeTuning)
      if (sun.elevation > 0 && direction.y > 0) expect(sunlight).toBe(1)
      // Within 15° of straight behind Mars.
      if (dot(toMars, sun.direction) > 0.966) {
        expect(sunlight).toBe(0)
        shaded += 1
      }
    }
    expect(shaded).toBeGreaterThan(0)
  })
})

describe('the planets', () => {
  it('make Earth and Venus evening stars through a whole playthrough', () => {
    for (let onSol = 1; onSol <= 25; onSol += 1) {
      const dusk = at(onSol, 18.6)
      const earth = planet('earth', dusk)
      const venus = planet('venus', dusk)
      expect(earth.elongation).toBeGreaterThan(36)
      expect(earth.elongation).toBeLessThan(42)
      expect(venus.elongation).toBeGreaterThan(24)
      expect(venus.elongation).toBeLessThan(29)
      for (const { direction } of [earth, venus]) {
        expect(direction.y).toBeGreaterThan(0.2)
        expect(direction.x).toBeLessThan(-0.5)
      }
      // They follow the sun down well before midnight.
      expect(planet('earth', at(onSol, 22)).direction.y).toBeLessThan(0)
    }
  })

  it('stay as far from the sun in the sky as they are along its path', () => {
    for (const def of planets) {
      const t = at(3, 18.6)
      const { direction, elongation } = planetAt(def, t, timeTuning)
      const apart = (Math.acos(dot(direction, sunAt(t, timeTuning).direction)) * 180) / Math.PI
      expect(apart, def.id).toBeCloseTo(Math.abs(elongation), 3)
    }
  })
})

describe('naming what the camera is on', () => {
  const lookAt = (d: { x: number; y: number; z: number }, zoom = 1) => ({ dx: d.x, dy: d.y, dz: d.z, zoom })

  it('names a moon by day and a planet only after dark', () => {
    const dusk = at(1, 18.6)
    expect(bodyInView(lookAt(planet('earth', dusk).direction), dusk, timeTuning)).toBe('Earth')
    expect(bodyInView(lookAt(moonAt(phobos, dusk, timeTuning).direction), dusk, timeTuning)).toBe('Phobos')
    const afternoon = at(1, 16)
    expect(bodyInView(lookAt(planet('earth', afternoon).direction), afternoon, timeTuning)).toBeNull()
  })

  it('names nothing off the middle, and is stricter zoomed in', () => {
    const dusk = at(1, 18.6)
    const { direction } = planet('earth', dusk)
    const near = { ...direction, y: direction.y + 0.03 }
    expect(bodyInView(lookAt(near), dusk, timeTuning)).toBe('Earth')
    expect(bodyInView(lookAt(near, 8), dusk, timeTuning)).toBeNull()
    expect(bodyInView({ dx: 0, dy: -1, dz: 0 }, dusk, timeTuning)).toBeNull()
  })
})
