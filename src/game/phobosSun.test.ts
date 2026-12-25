import { describe, expect, it } from 'vitest'
import { skyLook } from '../config/graphics.ts'
import { phobosSunTuning } from '../config/phobosSun.ts'
import { moons } from '../config/skyBodies.ts'
import { siteById } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { crossingRate, easeRate, nextCrossing, phobosOnSun, realSecondsUntil, sunHidden, type SunCrossing } from './phobosSun.ts'
import { moonAt } from './skyBodies.ts'
import { terrainHeight } from './terrain.ts'
import { sunAt } from './time.ts'
import { dot } from './vec.ts'

const sol = timeTuning.solSeconds

function crossings(sols: number): SunCrossing[] {
  const found: SunCrossing[] = []
  for (let at = 0; ; ) {
    const next = nextCrossing(at)
    if (!next || next.start > sols * sol) return found
    found.push(next)
    at = next.end
  }
}

/** The sky as it is drawn: how far apart Phobos and the sun are, radians. */
function apart(at: number): number {
  return Math.acos(Math.min(1, dot(moonAt(moons[0], at, timeTuning).direction, sunAt(at, timeTuning).direction)))
}

describe('Phobos crossing the sun', () => {
  const all = crossings(40)

  it('comes round every few sols, all through a game', () => {
    expect(all.length).toBeGreaterThanOrEqual(12)
    const times = [0, ...all.map((item) => item.middle / sol)]
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeLessThan(6)
  })

  it('finds the crossings the sky shows, with the sun high and Phobos near the middle', () => {
    for (const { start, end, on, middle, elevation } of all) {
      expect(apart(middle)).toBeLessThan(skyLook.sunDiscRadius * phobosSunTuning.maxMiss)
      expect(apart(start - 30)).toBeGreaterThan(apart(start))
      expect(apart(start)).toBeGreaterThan(skyLook.sunDiscRadius)
      expect(apart(end)).toBeGreaterThan(skyLook.sunDiscRadius)
      expect(elevation).toBeGreaterThanOrEqual(phobosSunTuning.minElevation)
      expect(phobosOnSun(on.start + 1) && phobosOnSun(middle) && phobosOnSun(on.end - 1)).toBe(true)
      expect(phobosOnSun(on.start - 2) || phobosOnSun(on.end + 2)).toBe(false)
    }
  })

  it('misses no good crossing: a plain walk through the sky finds the same ones', () => {
    const seen: number[] = []
    for (let t = 0; t < 12 * sol; t += 20) {
      if (sunAt(t, timeTuning).elevation < phobosSunTuning.minElevation) continue
      if (apart(t) > skyLook.sunDiscRadius * phobosSunTuning.maxMiss) continue
      if (seen.length === 0 || t - seen[seen.length - 1] > 3600) seen.push(t)
    }
    expect(seen.length).toBeGreaterThan(2)
    for (const t of seen) expect(all.some((item) => Math.abs(item.middle - t) < 120)).toBe(true)
  })

  it('takes about 20 real seconds at the slowed clock, with twice the clip on the disc', () => {
    for (const { start, end, on } of all) {
      const real = (end - start) / phobosSunTuning.slowRate
      expect(real).toBeGreaterThan(15)
      expect(real).toBeLessThan(25)
      expect((on.end - on.start) / phobosSunTuning.slowRate).toBeGreaterThan(11)
    }
  })

  it('eases the clock down before it and back up after it', () => {
    const crossing = all[0]
    let now = crossing.start - 900
    let rate: number = timeTuning.clockRate
    let real = 0
    let onDisc = 0
    const wait = realSecondsUntil(crossing, now)
    let waited = 0
    const dt = 1 / 60
    while (now < crossing.end + 900) {
      const before = rate
      rate = easeRate(rate, crossingRate(crossing, now), dt)
      // Never a jump.
      expect(Math.abs(rate - before)).toBeLessThan(0.5)
      if (now >= crossing.start && now <= crossing.end) expect(rate).toBeCloseTo(phobosSunTuning.slowRate)
      now += rate * dt
      real += dt
      if (now < crossing.on.start) waited = real
      if (phobosOnSun(now)) onDisc += dt
    }
    expect(rate).toBe(timeTuning.clockRate)
    expect(onDisc).toBeGreaterThan(11)
    // The countdown on screen tells the truth.
    expect(Math.abs(waited - wait)).toBeLessThan(1.5)
  })

  it('leaves the clock alone with no crossing on the board', () => {
    expect(crossingRate(null, all[0].middle)).toBe(timeTuning.clockRate)
  })
})

describe('the way to the sun', () => {
  const eye = (id: string, up = 0.3) => {
    const site = siteById(id)!
    return { x: site.x, y: terrainHeight(site.x, site.z, terrainTuning) + up, z: site.z }
  }
  const high = sunAt(nextCrossing(0)!.middle, timeTuning).direction

  it('is open on the plain and shut under the roof of the lava tube', () => {
    expect(sunHidden({ x: 0, y: 1, z: 30 }, high)).toBe(false)
    expect(sunHidden(eye('first-light'), { x: 0, y: 1, z: 0 })).toBe(false)
    // The ice patch lies in the dark, off to one side of its skylight.
    expect(sunHidden(eye('dim-eye'), { x: 0, y: 1, z: 0 })).toBe(true)
    expect(sunHidden(eye('dim-eye'), high)).toBe(true)
  })

  it('is shut at night and behind a hill', () => {
    expect(sunHidden({ x: 0, y: 1, z: 30 }, { x: 0, y: -0.2, z: 1 })).toBe(true)
    // At the foot of the canyon's north wall, looking level into it.
    const wall = siteById('north-wall')!
    const foot = siteById('sunbar')!
    const flat = Math.hypot(wall.x - foot.x, wall.z - foot.z)
    const low = { x: (wall.x - foot.x) / flat, y: 0.02, z: (wall.z - foot.z) / flat }
    expect(sunHidden(eye('sunbar'), low)).toBe(true)
  })
})
