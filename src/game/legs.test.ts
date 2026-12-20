import { describe, expect, it } from 'vitest'
import { campaignTuning } from '../config/campaign.ts'
import { legRepairTuning, legTuning } from '../config/legs.ts'
import { timeTuning } from '../config/time.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { createCampaign, wakeFromSleep } from './campaign.ts'
import { createFlightState, flightFixedDt, stepFlight, type FlightConfig, type FlightState } from './flight.ts'
import {
  beginRepair,
  finishRepair,
  landOnLegs,
  legPercent,
  legRepairCost,
  legSeverity,
  planRepair,
  touchdownDamage,
  withLegs,
} from './legs.ts'
import { createPrimitiveSolids } from './physics.ts'
import { createTerrain, terrainHeight } from './terrain.ts'
import { flightConfigFor, legStatsFor } from './upgrades.ts'

const stock = legStatsFor([])
const sturdy = legStatsFor(['legs-1'])
const touch = (closing: number, slide = 0, tilt = 0) => ({ closing, slide, tilt })

describe('leg damage from a touchdown', () => {
  it('does nothing at or under the safe touchdown', () => {
    expect(stock.safeTouchdown).toBe(legTuning.safeTouchdown)
    expect(touchdownDamage(touch(legTuning.safeTouchdown), stock)).toBe(0)
    expect(touchdownDamage(touch(0.5, legTuning.safeSlide, legTuning.safeTilt), stock)).toBe(0)
  })

  it('grows with the excess vertical speed, sideways speed and tilt', () => {
    const firm = touchdownDamage(touch(1.5), stock)
    const hard = touchdownDamage(touch(2), stock)
    expect(firm).toBeGreaterThan(0)
    expect(hard).toBeCloseTo(legTuning.damagePerSpeed * (2 - legTuning.safeTouchdown), 6)
    expect(hard).toBeGreaterThan(firm)
    expect(touchdownDamage(touch(1.5, 3), stock)).toBeGreaterThan(firm)
    expect(touchdownDamage(touch(1.5, 0, 0.5), stock)).toBeGreaterThan(firm)
  })

  it('Sturdy legs take a firmer touchdown without harm and half the damage of a hard one', () => {
    expect(sturdy.safeTouchdown).toBeGreaterThan(stock.safeTouchdown)
    expect(touchdownDamage(touch(1.2), sturdy)).toBe(0)
    expect(touchdownDamage(touch(1.2), stock)).toBeGreaterThan(0)
    expect(touchdownDamage(touch(2.5), sturdy)).toBeLessThan(touchdownDamage(touch(2.5), stock) / 2)
  })
})

describe('what damage does', () => {
  it('lowers the crash threshold to the safe touchdown at 100%', () => {
    const sound = withLegs(flightTuning, 0, stock)
    const half = withLegs(flightTuning, 0.5, stock)
    const full = withLegs(flightTuning, 1, stock)
    expect(sound.hardLandingSpeed).toBe(flightTuning.hardLandingSpeed)
    expect(sound.safeTouchdown).toBe(legTuning.safeTouchdown)
    expect(sound.legBounce).toBe(0)
    expect(half.hardLandingSpeed).toBeLessThan(sound.hardLandingSpeed)
    expect(full.hardLandingSpeed).toBeCloseTo(legTuning.safeTouchdown, 6)
    expect(full.legBreakImpulse).toBeLessThan(sound.legBreakImpulse)
    expect(full.legBounce).toBeGreaterThan(half.legBounce ?? 0)
  })

  it('keeps Sturdy legs stronger at the same damage', () => {
    const upgraded = flightConfigFor(flightTuning, ['legs-1'])
    expect(withLegs(upgraded, 0.5, sturdy).hardLandingSpeed).toBeGreaterThan(withLegs(flightTuning, 0.5, stock).hardLandingSpeed)
  })

  it('colours by severity and never shows 0% once there is any', () => {
    expect(legSeverity(0)).toBe('ok')
    expect(legSeverity(legTuning.warnAt)).toBe('worn')
    expect(legSeverity(legTuning.badAt)).toBe('bad')
    expect(legPercent(0)).toBe(0)
    expect(legPercent(0.001)).toBe(1)
    expect(legPercent(1)).toBe(100)
  })
})

describe('landing on the legs', () => {
  it('adds damage with a short hint, and caps at 100%', () => {
    const campaign = createCampaign()
    const landed = landOnLegs(campaign, touch(2))
    expect(landed.legDamage).toBeCloseTo(legTuning.damagePerSpeed * (2 - legTuning.safeTouchdown), 6)
    expect(landed.hint).toBe(`Hard landing: legs ${Math.round(legTuning.damagePerSpeed * (2 - legTuning.safeTouchdown) * 100)}%`)
    expect(landed.hintId).toBe(campaign.hintId + 1)
    expect(landOnLegs({ ...campaign, legDamage: 0.9 }, touch(3)).legDamage).toBe(1)
  })

  it('says nothing for a soft landing, and the sandbox never damages', () => {
    const campaign = createCampaign()
    expect(landOnLegs(campaign, touch(0.5))).toBe(campaign)
    expect(landOnLegs(campaign, touch(2.5), true)).toBe(campaign)
  })
})

describe('repair at Percy', () => {
  const damaged = { ...createCampaign(), legDamage: 0.5, insight: 100, store: { [legRepairTuning.material]: 2 } }

  it('costs Insight scaled with the damage, plus a common material', () => {
    expect(legRepairCost(0)).toBeNull()
    const half = legRepairCost(0.5)!
    const full = legRepairCost(1)!
    expect(full.insight).toBe(legRepairTuning.insightAtFull)
    expect(half.insight).toBeLessThan(full.insight)
    expect(legRepairCost(0.02)!.insight).toBe(legRepairTuning.minInsight)
    expect(half.materials).toEqual({ [legRepairTuning.material]: legRepairTuning.units })
  })

  it('pays, then the arm clears the damage at the end of an install-length run', () => {
    const started = beginRepair(damaged)
    expect(started.ok).toBe(true)
    expect(started.campaign.insight).toBe(100 - legRepairCost(0.5)!.insight)
    expect(started.campaign.store[legRepairTuning.material]).toBe(1)
    expect(started.campaign.legDamage).toBe(0.5)
    const run = planRepair(started.campaign)
    expect(run.goal).toBe('install')
    expect(run.seconds).toBe(campaignTuning.installSeconds * timeTuning.clockRate)
    expect(wakeFromSleep(started.campaign, run, 4).legDamage).toBe(0)
    expect(finishRepair(started.campaign).legDamage).toBe(0)
  })

  it('refuses with a plain line when it cannot be paid for', () => {
    const poor = beginRepair({ ...damaged, insight: 2 })
    expect(poor.ok).toBe(false)
    expect(poor.campaign.hint).toMatch(/needs \d+ Insight/)
    expect(poor.campaign.legDamage).toBe(0.5)
    const empty = beginRepair({ ...damaged, store: {} })
    expect(empty.ok).toBe(false)
    expect(empty.campaign.hint).toMatch(/basalt sand/i)
    expect(beginRepair({ ...damaged, legDamage: 0 }).ok).toBe(false)
  })
})

describe('landings with the rigid-body solver', () => {
  const terrain = createTerrain(terrainTuning)
  const calm: FlightConfig = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
  const site = { x: 30, z: -10 }

  /** Drops from 2 m at a steady `descent` with power down held, then reports how it ended. */
  function landAt(descent: number, damage: number): FlightState {
    const config = withLegs({ ...calm, assistedDescent: descent }, damage, stock)
    const solids = createPrimitiveSolids([])
    const world = { query: () => [], solids }
    const hover = Math.sqrt(1 / calm.thrustToWeight)
    let state = createFlightState({
      airborne: true,
      collective: hover,
      rotorSpeed: hover,
      assistedClimb: -descent,
      velocity: { x: 0, y: -descent, z: 0 },
      position: { x: site.x, y: terrainHeight(site.x, site.z, terrainTuning) + 3, z: site.z },
    })
    for (let step = 0; step < 20 / flightFixedDt && state.airborne && !state.crashed; step += 1) {
      state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, collective: -1, controlMode: 'assisted' }, flightFixedDt, config, terrain, world)
    }
    solids.free()
    return state
  }

  it('sound legs crash when assisted power down is held into the ground', () => {
    const state = landAt(flightTuning.assistedDescent, 0)
    expect(state.crashed).toBe(true)
  })

  it('sound legs survive a firm held descent under the crash speed, and the touchdown is measured as hard', () => {
    const state = landAt(2, 0)
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
    expect(touchdownDamage(state.touchdown, stock)).toBeGreaterThan(0.1)
  })

  it('at 100% a hard landing breaks a leg, but a careful one is still safe', () => {
    expect(landAt(1.5, 1).crashed).toBe(true)
    const careful = landAt(0.3, 1)
    expect(careful.crashed).toBe(false)
    expect(careful.airborne).toBe(false)
    expect(touchdownDamage(careful.touchdown, stock)).toBe(0)
  })
})
