import { Euler, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { marsBody, planets } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import stars from '../content/stars.json'
import { planetAt } from '../game/skyBodies.ts'
import { sunAt } from '../game/time.ts'
import { starDirection, starRotation } from './stars.ts'

const sol = timeTuning.solSeconds
const degrees = (radians: number) => (radians * 180) / Math.PI
/** Where a place on the star chart, degrees, stands in Ginny's sky. */
const seen = (ra: number, dec: number, seconds: number) =>
  starDirection(ra, dec).applyEuler(starRotation(seconds, new Euler()))
const vector = ({ x, y, z }: { x: number; y: number; z: number }) => new Vector3(x, y, z)

describe('the night sky at Jezero', () => {
  it("turns round Mars' pole, due north and as high as the sun's latitude", () => {
    for (const fraction of [0, 0.25, 0.5, 0.75]) {
      const pole = seen(marsBody.pole[0], marsBody.pole[1], fraction * sol)
      expect(pole.x).toBeCloseTo(0)
      expect(pole.y).toBeCloseTo(Math.sin(timeTuning.latitude))
      expect(pole.z).toBeLessThan(0)
    }
  })

  it('moves the southern stars from east to west', () => {
    // Diphda, up around the first midnight.
    const before = seen(10.9, -17.99, -0.15 * sol)
    const after = seen(10.9, -17.99, 0.15 * sol)
    expect(before.x).toBeGreaterThan(0.2)
    expect(after.x).toBeLessThan(-0.2)
    expect(seen(10.9, -17.99, 0).y).toBeGreaterThan(0.5)
  })

  it('shows the middle of the Milky Way, the Pleiades and Orion in one night, on the first sols and the fortieth', () => {
    for (const onSol of [0, 20, 39]) {
      /** Mars hours of full dark with it 15° up or more, and the first of them. */
      const hours = (ra: number, dec: number) => {
        const up: number[] = []
        for (let hour = 12; hour < 36; hour += 0.1) {
          const t = (onSol + hour / 24) * sol
          if (sunAt(t, timeTuning).elevation < -0.21 && degrees(Math.asin(seen(ra, dec, t).y)) > 15) up.push(hour)
        }
        return { long: up.length / 10, from: up[0] }
      }
      const middle = hours(268, -27)
      const pleiades = hours(56.75, 24.12)
      const orion = hours(84, -1.2)
      expect(middle.long).toBeGreaterThan(2.5)
      expect(middle.from).toBeLessThan(19.5)
      expect(pleiades.long).toBeGreaterThan(5)
      expect(orion.long).toBeGreaterThan(3.5)
    }
  })

  it('keeps the planets as near the zodiac as the turned stars allow', () => {
    // The pole of Earth's orbit: everything in the zodiac is about 90° from it.
    for (let onSol = 0; onSol < 40; onSol += 1) {
      const t = (onSol + 18.6 / 24) * sol
      const pole = seen(270, 66.56, t)
      for (const def of planets) {
        const { direction } = planetAt(def, t, timeTuning)
        expect(Math.abs(90 - degrees(pole.angleTo(vector(direction)))), def.id).toBeLessThan(36)
      }
    }
  })

  it('keeps each planet by the same stars all night', () => {
    // A star's angle to the planet, dusk against dawn: only the planet's own slow orbit is left.
    for (const def of planets) {
      const [dusk, dawn] = [0.78 * sol, 1.22 * sol]
      for (const [ra, dec] of [[84, -1.2], [310, 45], [152, 12]]) {
        const apart = (t: number) => degrees(seen(ra, dec, t).angleTo(vector(planetAt(def, t, timeTuning).direction)))
        expect(Math.abs(apart(dawn) - apart(dusk)), def.id).toBeLessThan(0.7)
      }
    }
  })

  it('charts every part of the sky that rises, down to the southern horizon', () => {
    const lowest = Math.max(...stars.map(([ra, dec]) => degrees(starDirection(ra, dec).angleTo(new Vector3(0, 0, -1)))))
    expect(lowest).toBeGreaterThan(161)
    expect(lowest).toBeLessThan(161.7)
  })
})
