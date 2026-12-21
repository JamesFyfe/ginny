import { describe, expect, it } from 'vitest'
import { legTuning } from '../config/legs.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { createFlightState, flightFixedDt, stepFlight, type FlightConfig, type FlightState } from './flight.ts'
import { flightWithLegs, withLegs } from './legs.ts'
import { createPrimitiveSolids } from './physics.ts'
import { createTerrain, terrainHeight } from './terrain.ts'
import { createCampaign } from './campaign.ts'
import { flightConfigFor, legStatsFor } from './upgrades.ts'

const stock = legStatsFor([])
const thick = legStatsFor(['legs-thick'])
const sturdy = legStatsFor(['legs-1'])
const both = legStatsFor(['legs-thick', 'legs-1'])

describe('legs as fitted', () => {
  it('sets the safe touchdown for the sink warning, without lowering the crash speed', () => {
    expect(stock.safeTouchdown).toBe(legTuning.safeTouchdown)
    expect(thick.safeTouchdown).toBeGreaterThan(stock.safeTouchdown)
    expect(sturdy.safeTouchdown).toBeGreaterThan(thick.safeTouchdown)
    expect(both.safeTouchdown).toBeGreaterThan(sturdy.safeTouchdown)
    const sound = withLegs(flightTuning, 0, stock)
    expect(sound.hardLandingSpeed).toBe(flightTuning.hardLandingSpeed)
    expect(sound.safeTouchdown).toBe(legTuning.safeTouchdown)
    expect(sound.legBounce).toBe(0)
    const worn = withLegs(flightTuning, 1, stock)
    expect(worn.hardLandingSpeed).toBe(flightTuning.hardLandingSpeed)
  })

  it('lets Thicker legs take a slightly harder landing, and Sturdy legs more', () => {
    const thickFlight = flightConfigFor(flightTuning, ['legs-thick'])
    expect(thickFlight.hardLandingSpeed).toBeGreaterThan(flightTuning.hardLandingSpeed)
    expect(thickFlight.mass).toBeGreaterThan(flightTuning.mass)
    expect(flightWithLegs(thickFlight, { ...createCampaign(), owned: ['legs-thick'] }).safeTouchdown).toBe(thick.safeTouchdown)
    const upgraded = flightConfigFor(flightTuning, ['legs-1'])
    expect(upgraded.hardLandingSpeed).toBeGreaterThan(thickFlight.hardLandingSpeed)
    expect(flightWithLegs(upgraded, { ...createCampaign(), owned: ['legs-1'] }).safeTouchdown).toBe(sturdy.safeTouchdown)
    const stacked = flightConfigFor(flightTuning, ['legs-thick', 'legs-1'])
    expect(stacked.hardLandingSpeed).toBeGreaterThan(upgraded.hardLandingSpeed)
  })
})

describe('landings with the rigid-body solver', () => {
  const terrain = createTerrain(terrainTuning)
  const calm: FlightConfig = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
  const site = { x: 30, z: -10 }

  /** Drops from 2 m at a steady `descent` with power down held, then reports how it ended. */
  function landAt(descent: number): FlightState {
    const config = withLegs({ ...calm, assistedDescent: descent }, 0, stock)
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
    const state = landAt(flightTuning.assistedDescent)
    expect(state.crashed).toBe(true)
  })

  it('sound legs survive a firm descent under the crash speed once power is eased off', () => {
    const config = withLegs({ ...calm, assistedDescent: 2 }, 0, stock)
    const solids = createPrimitiveSolids([])
    const world = { query: () => [], solids }
    const hover = Math.sqrt(1 / calm.thrustToWeight)
    let state = createFlightState({
      airborne: true,
      collective: hover,
      rotorSpeed: hover,
      assistedClimb: -2,
      velocity: { x: 0, y: -2, z: 0 },
      position: { x: site.x, y: terrainHeight(site.x, site.z, terrainTuning) + 3, z: site.z },
    })
    for (let step = 0; step < 20 / flightFixedDt && state.airborne && !state.crashed; step += 1) {
      const agl = state.position.y - terrainHeight(state.position.x, state.position.z, terrainTuning)
      const collective = agl < 4 ? 0 : -1
      state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, collective, controlMode: 'assisted' }, flightFixedDt, config, terrain, world)
    }
    solids.free()
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
  })

  it('a careful landing is still safe', () => {
    const careful = landAt(0.3)
    expect(careful.crashed).toBe(false)
    expect(careful.airborne).toBe(false)
  })
})
