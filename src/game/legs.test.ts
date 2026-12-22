import { describe, expect, it } from 'vitest'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { createFlightState, flightFixedDt, stepFlight, type FlightConfig, type FlightState } from './flight.ts'
import { createPrimitiveSolids } from './physics.ts'
import { createTerrain, terrainHeight } from './terrain.ts'
import { craftStats, flightConfigFor } from './upgrades.ts'

describe('legs as fitted', () => {
  it('Thicker legs take 5 m/s, Sturdy legs 7 m/s, and Sturdy wins when both are fitted', () => {
    expect(flightConfigFor(flightTuning, []).hardLandingSpeed).toBe(3)
    const thick = flightConfigFor(flightTuning, ['legs-thick'])
    const sturdy = flightConfigFor(flightTuning, ['legs-1'])
    const both = flightConfigFor(flightTuning, ['legs-thick', 'legs-1'])
    expect(thick.hardLandingSpeed).toBe(5)
    expect(sturdy.hardLandingSpeed).toBe(7)
    expect(both.hardLandingSpeed).toBe(7)
    expect(thick.mass).toBeGreaterThan(flightTuning.mass)
    // The airframe stays tougher than the legs, so a leg-rated landing never breaks it apart.
    for (const config of [thick, sturdy, both]) expect(config.breakupSpeed).toBeGreaterThan(config.hardLandingSpeed)
    expect(sturdy.legDamping ?? 0).toBeGreaterThan(20)
    expect(sturdy.touchdownBrake ?? 0).toBeGreaterThan(0)
    expect(thick.touchdownBrake ?? 0).toBe(0)
  })

  it('shows Max landing speed in the workshop, with no separate safe-touchdown stat', () => {
    expect(craftStats([]).maxLandingSpeed).toBe(3)
    expect(craftStats(['legs-thick']).maxLandingSpeed).toBe(5)
    expect(craftStats(['legs-1']).maxLandingSpeed).toBe(7)
    expect('safeLandingSpeed' in craftStats([])).toBe(false)
  })
})

describe('landings with the rigid-body solver', () => {
  const terrain = createTerrain(terrainTuning)
  const calm: FlightConfig = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
  const site = { x: 30, z: -10 }

  /**
   * Meets the ground at `descent` m/s, from 0.8 m up, with `drift` m/s sideways, on the legs
   * `owned` fits. With `hold`, power down is held into the ground (the rotor cuts);
   * otherwise power is released, as a player eases off. Reports how it ended, and the
   * sideways speed and highest rebound after the first touch.
   */
  function landAt(descent: number, owned: string[] = [], drift = 0, hold = false) {
    const config = flightConfigFor({ ...calm, assistedDescent: descent }, owned)
    const solids = createPrimitiveSolids([])
    const world = { query: () => [], solids }
    const hover = Math.sqrt(1 / calm.thrustToWeight)
    let state: FlightState = createFlightState({
      airborne: true,
      collective: hover,
      rotorSpeed: hover,
      assistedClimb: -descent,
      velocity: { x: drift, y: -descent, z: 0 },
      position: { x: site.x, y: terrainHeight(site.x, site.z, terrainTuning) + (hold ? 3 : 0.8), z: site.z },
    })
    let touched = false
    let rebound = 0
    let slideAfter = 0
    let stepsSinceTouch = 0
    for (let step = 0; step < 20 / flightFixedDt && state.airborne && !state.crashed; step += 1) {
      state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, collective: hold ? -1 : 0, controlMode: 'assisted' }, flightFixedDt, config, terrain, world)
      if (state.touching) touched = true
      if (touched) {
        stepsSinceTouch += 1
        rebound = Math.max(rebound, state.velocity.y)
        if (stepsSinceTouch === 6) slideAfter = Math.hypot(state.velocity.x, state.velocity.z)
      }
    }
    solids.free()
    return { state, rebound, slideAfter }
  }

  it('sound legs crash when assisted power down is held into the ground', () => {
    expect(landAt(flightTuning.assistedDescent, [], 0, true).state.crashed).toBe(true)
  })

  it('a careful landing is still safe', () => {
    const careful = landAt(0.3, [], 0, true).state
    expect(careful.crashed).toBe(false)
    expect(careful.airborne).toBe(false)
  })

  it('a 4.5 m/s touchdown breaks stock legs and is safe on Thicker legs', () => {
    expect(landAt(4.5).state.crashed).toBe(true)
    const thick = landAt(4.5, ['legs-thick']).state
    expect(thick.crashed).toBe(false)
    expect(thick.airborne).toBe(false)
  })

  it('a 6.5 m/s touchdown breaks Thicker legs and is safe on Sturdy legs', () => {
    expect(landAt(6.5, ['legs-thick']).state.crashed).toBe(true)
    const sturdy = landAt(6.5, ['legs-1']).state
    expect(sturdy.crashed).toBe(false)
    expect(sturdy.airborne).toBe(false)
  })

  it('Sturdy legs bleed off drift on touchdown and rebound less than Thicker legs', () => {
    const thick = landAt(2.5, ['legs-thick'], 2)
    const sturdy = landAt(2.5, ['legs-1'], 2)
    expect(thick.state.crashed).toBe(false)
    expect(sturdy.state.crashed).toBe(false)
    expect(sturdy.slideAfter).toBeLessThan(thick.slideAfter * 0.7)
    expect(sturdy.rebound).toBeLessThanOrEqual(thick.rebound + 1e-9)
  })
})
