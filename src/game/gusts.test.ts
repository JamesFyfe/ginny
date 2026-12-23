import { describe, expect, it } from 'vitest'
import { stormTuning } from '../config/storm.ts'
import { timeTuning } from '../config/time.ts'
import { flightTuning, physics } from '../config/tuning.ts'
import { gustTuning } from '../config/wind.ts'
import { createFlightState, flightFixedDt, stepFlight } from './flight.ts'
import { gustAt, gustySpell, gustWind, withGust } from './gusts.ts'
import { stormAt } from './storm.ts'
import { startSeconds } from './time.ts'
import { windAt, windHeightFactor } from './wind.ts'

const start = startSeconds(timeTuning)
const at = (seconds: number) => start + seconds * timeTuning.clockRate
const storms = { count: 1, wait: null, at: 0, fromDeg: 40 }
const stormy = (age: number) => stormAt(storms, age * timeTuning.clockRate)

/** When each gust begins, real seconds, looking every half second. */
function begins(gust: (t: number) => unknown, from: number, to: number): number[] {
  const found: number[] = []
  for (let t = from, before = false; t < to; t += 0.5) {
    const now = gust(t) != null
    if (now && !before) found.push(t)
    before = now
  }
  return found
}

describe('big gusts', () => {
  const span = 12 * 3600
  const hours = begins((t) => gustAt(at(t)), 0, span)
  const spells = begins((t) => gustySpell(at(t)), 0, span)
  const quiet = begins((t) => (gustySpell(at(t)) ? null : 1), spells[0], span)

  it('come in spells of five to ten minutes, with twenty to thirty quiet minutes between', () => {
    expect(spells[0]).toBeGreaterThan(8 * 60)
    expect(spells[0]).toBeLessThan(14 * 60)
    expect(spells.length).toBeGreaterThan(18)
    quiet.forEach((ends, i) => {
      expect(ends - spells[i]).toBeGreaterThanOrEqual(5 * 60 - 1)
      expect(ends - spells[i]).toBeLessThanOrEqual(10 * 60 + 1)
      if (i + 1 >= spells.length) return
      expect(spells[i + 1] - ends).toBeGreaterThanOrEqual(20 * 60 - 1)
      expect(spells[i + 1] - ends).toBeLessThanOrEqual(30 * 60 + 1)
    })
  })

  it('come every minute or so in a spell, unevenly, and never outside one', () => {
    const gaps: number[] = []
    quiet.forEach((ends, i) => {
      const own = hours.filter((t) => t >= spells[i] && t < ends)
      expect(own.length).toBeGreaterThanOrEqual(4)
      // The word goes out a little before the first.
      expect(own[0] - spells[i]).toBeGreaterThan(5)
      expect(own[0] - spells[i]).toBeLessThan(45)
      for (let k = 1; k < own.length; k += 1) gaps.push(own[k] - own[k - 1])
    })
    expect(hours.every((t) => gustySpell(at(t)) != null)).toBe(true)
    expect(Math.min(...gaps)).toBeGreaterThan(22)
    expect(Math.max(...gaps)).toBeLessThan(98)
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(25)
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeCloseTo(60, -1)
  })

  it('last from about five to sixteen seconds', () => {
    const lengths = hours.map((from) => {
      let t = from
      while (gustAt(at(t))) t += 0.25
      return t - from
    })
    expect(Math.min(...lengths)).toBeGreaterThan(4)
    expect(Math.min(...lengths)).toBeLessThan(7)
    expect(Math.max(...lengths)).toBeGreaterThan(14)
    expect(Math.max(...lengths)).toBeLessThan(16.5)
  })

  it('swell and die in seconds, blowing one way, well over the breeze', () => {
    const dirs = new Set<number>()
    let most = 0
    let last = 0
    for (let t = hours[0] - 1; t < hours[0] + gustTuning.seconds.max + 1; t += 0.1) {
      const gust = gustAt(at(t))
      const strength = gust?.strength ?? 0
      if (gust) dirs.add(gust.fromDeg)
      expect(Math.abs(strength - last)).toBeLessThan(0.1)
      last = strength
      most = Math.max(most, gustWind(windAt(at(t)), gust).speed - windAt(at(t)).speed)
    }
    expect(last).toBe(0)
    expect(dirs.size).toBe(1)
    expect(most).toBeGreaterThan(6)
  })

  it('shove her several metres, but she can hold against them', () => {
    const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }
    let state = createFlightState({ position: { x: 0, y: 12, z: 0 }, airborne: true, rotorSpeed: 0.9, collective: 0.9 })
    const calm = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    for (let t = hours[0]; t < hours[0] + gustTuning.seconds.max; t += flightFixedDt) {
      const config = withGust(calm, gustAt(at(t)), windHeightFactor(state.position.y))
      state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, collective: 0, controlMode: 'assisted' }, flightFixedDt, config, flat)
    }
    const moved = Math.hypot(state.position.x, state.position.z)
    expect(moved).toBeGreaterThan(5)
    expect(moved).toBeLessThan(45)
    expect(state.crashed).toBe(false)
    expect(gustTuning.push * gustTuning.squallStrength.near).toBeLessThan(physics.gravity * Math.tan(flightTuning.maxTilt))
    // Parked or touching down, her feet hold.
    expect(gustTuning.push * gustTuning.squallStrength.near * windHeightFactor(0)).toBeLessThan(flightTuning.legFriction * physics.gravity)
  })
})

describe('gusts round a storm', () => {
  const end = stormTuning.leadSeconds + stormTuning.blowSeconds
  const most = (from: number, to: number) => {
    let best = 0
    for (let t = from; t < to; t += 0.5) best = Math.max(best, gustAt(0, stormy(t))?.strength ?? 0)
    return best
  }

  it('come closer together and harder as it nears', () => {
    const times = begins((t) => gustAt(0, stormy(t)), 0, stormTuning.leadSeconds)
    expect(times.length).toBeGreaterThanOrEqual(4)
    expect(times.length).toBeLessThanOrEqual(6)
    for (let i = 2; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeLessThan(times[i - 1] - times[i - 2])
    expect(most(80, 115)).toBeGreaterThan(most(0, 60) * 1.3)
  })

  it('give way to the storm, then come further and further apart after it, dying away', () => {
    expect(most(stormTuning.leadSeconds + stormTuning.buildSeconds.after, end - stormTuning.clearSeconds)).toBe(0)
    const times = begins((t) => gustAt(0, stormy(t)), end - 10, end + stormTuning.leaveSeconds)
    expect(times.length).toBeGreaterThanOrEqual(3)
    for (let i = 2; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeGreaterThan(times[i - 1] - times[i - 2])
    expect(most(end, end + 25)).toBeGreaterThan(most(end + 40, end + gustTuning.squallAfter))
  })

  it('let one already blowing blow itself out', () => {
    const blowing = begins((t) => gustAt(at(t)), 0, 3600)[0] + 2
    const sighted = { count: 1, wait: null, at: at(blowing), fromDeg: 40 }
    expect(gustAt(at(blowing), stormAt(sighted, at(blowing)))).toEqual(gustAt(at(blowing)))
  })
})
