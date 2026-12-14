import { describe, expect, it } from 'vitest'
import { Euler, Vector3 } from 'three'
import { flightTuning, terrainTuning, viewConfigFromLeva, defaultFlightLeva } from '../config/tuning.ts'
import {
  aerodynamicDrag,
  bodyAxes,
  createFlightState,
  flightFixedDt,
  flightReadout,
  advanceFlight,
  groundEffectFactor,
  landingVerdict,
  rotorPowerWatts,
  simulateFlight,
  stepFlight,
  zeroFlightInput,
  type FlightConfig,
  type FlightInput,
  type FlightState,
} from './flight.ts'
import { createTerrain, terrainHeight } from './terrain.ts'
import { length } from './vec.ts'

const terrain = createTerrain(terrainTuning)

function calm(): FlightConfig {
  return { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
}

function hoverRotor(config: FlightConfig = flightTuning): number {
  return Math.sqrt(1 / config.thrustToWeight)
}

function flying(overrides: Partial<FlightState> = {}): FlightState {
  const rotor = hoverRotor()
  return createFlightState({
    airborne: true,
    collective: rotor,
    rotorSpeed: rotor,
    ...overrides,
    position: { x: 0, y: 30, z: 0, ...overrides.position },
    velocity: { x: 0, y: 0, z: 0, ...overrides.velocity },
  })
}

describe('body axes', () => {
  it('matches three.js YXZ, with the nose along -Z', () => {
    const samples = [
      [0, 0, 0],
      [0.2, 0, 0],
      [0, 0.25, 0],
      [0, 0, 0.8],
      [0.15, -0.2, 1.1],
      [-0.3, 0.1, -0.6],
    ]
    for (const [pitch, roll, yaw] of samples) {
      const euler = new Euler(pitch, yaw, roll, 'YXZ')
      const up = new Vector3(0, 1, 0).applyEuler(euler)
      const forward = new Vector3(0, 0, -1).applyEuler(euler)
      const right = new Vector3(1, 0, 0).applyEuler(euler)
      const axes = bodyAxes(pitch, roll, yaw)
      expect(axes.up.x).toBeCloseTo(up.x, 5)
      expect(axes.up.y).toBeCloseTo(up.y, 5)
      expect(axes.up.z).toBeCloseTo(up.z, 5)
      expect(axes.forward.x).toBeCloseTo(forward.x, 5)
      expect(axes.forward.y).toBeCloseTo(forward.y, 5)
      expect(axes.forward.z).toBeCloseTo(forward.z, 5)
      expect(axes.right.x).toBeCloseTo(right.x, 5)
      expect(axes.right.y).toBeCloseTo(right.y, 5)
      expect(axes.right.z).toBeCloseTo(right.z, 5)
    }
  })
})

describe('forces', () => {
  it('falls at Mars gravity with the rotors stopped', () => {
    const config = calm()
    const next = simulateFlight(
      createFlightState({ airborne: true, position: { x: 0, y: 80, z: 0 } }),
      zeroFlightInput(),
      1,
      config,
      terrain,
    )
    expect(next.velocity.y).toBeCloseTo(-config.gravity, 1)
    expect(next.airborne).toBe(true)
  })

  it('hovers when thrust matches weight, away from the ground', () => {
    const config = calm()
    const next = simulateFlight(flying(), zeroFlightInput(), 2, config, terrain)
    expect(next.airborne).toBe(true)
    expect(Math.abs(next.velocity.y)).toBeLessThan(0.05)
    expect(next.position.y).toBeGreaterThan(25)
  })

  it('adds lift in ground effect', () => {
    const config = calm()
    expect(groundEffectFactor(0, config)).toBeGreaterThan(groundEffectFactor(30, config))
    const rotor = hoverRotor(config)
    const shared = {
      airborne: true,
      collective: rotor,
      rotorSpeed: rotor,
    }
    const low = simulateFlight(
      createFlightState({ ...shared, position: { x: 0, y: 0.4, z: 0 } }),
      zeroFlightInput(),
      0.45,
      config,
      terrain,
    )
    const high = simulateFlight(
      createFlightState({ ...shared, position: { x: 0, y: 40, z: 0 } }),
      zeroFlightInput(),
      0.45,
      config,
      terrain,
    )
    expect(low.velocity.y).toBeGreaterThan(high.velocity.y + 0.15)
  })

  it('keeps cruise drag far smaller than the weight', () => {
    const drag = aerodynamicDrag({ x: 0, y: 0, z: -10 }, calm())
    const weight = flightTuning.mass * flightTuning.gravity
    expect(length(drag)).toBeLessThan(weight * 0.02)
  })

  it('brakes by tilting, not by drag', () => {
    const config = calm()
    const moving = flying({ velocity: { x: 0, y: 0, z: -8 } })
    const coast = simulateFlight(moving, zeroFlightInput(), 2, config, terrain)
    const brake = simulateFlight(moving, { ...zeroFlightInput(), pitch: 1 }, 2, config, terrain)
    const coastSpeed = -coast.velocity.z
    const brakeSpeed = -brake.velocity.z
    expect(coastSpeed).toBeGreaterThan(7.5)
    expect(brakeSpeed).toBeLessThan(coastSpeed - 1.5)
  })

  it('accelerates forward when the nose goes down', () => {
    const next = simulateFlight(flying(), { ...zeroFlightInput(), pitch: -1 }, 1.5, calm(), terrain)
    expect(next.velocity.z).toBeLessThan(-0.6)
    expect(next.airborne).toBe(true)
  })

  it('drops the right wing and yaws right from positive stick', () => {
    const config = calm()
    const rolled = simulateFlight(flying(), { ...zeroFlightInput(), roll: 1 }, 0.6, config, terrain)
    expect(bodyAxes(rolled.pitch, rolled.roll, rolled.yaw).right.y).toBeLessThan(-0.08)

    const yawed = simulateFlight(flying(), { ...zeroFlightInput(), yaw: 1 }, 0.8, config, terrain)
    const heading = flightReadout(yawed, config, terrain).headingDeg
    expect(heading).toBeGreaterThan(20)
    expect(heading).toBeLessThan(180)
  })

  it('lets a light wind drift a hands-off hover', () => {
    const next = simulateFlight(flying(), zeroFlightInput(), 8, flightTuning, terrain)
    expect(next.velocity.x).toBeGreaterThan(0.1)
  })
})

describe('rotor and power', () => {
  it('lags the collective instead of jumping to it', () => {
    const started = createFlightState({ airborne: true, position: { x: 0, y: 20, z: 0 } })
    const input = { ...zeroFlightInput(), collective: 1 }
    const one = stepFlight(started, input, flightFixedDt, flightTuning, terrain)
    expect(one.rotorSpeed).toBeGreaterThan(0)
    expect(one.rotorSpeed).toBeLessThan(0.2)
    expect(started.rotorSpeed).toBe(0)

    const spooled = simulateFlight(started, input, 3, flightTuning, terrain)
    expect(spooled.rotorSpeed).toBeGreaterThan(0.9)
  })

  it('draws more power as the rotor speeds up', () => {
    const hover = hoverRotor()
    expect(rotorPowerWatts(hover, flightTuning)).toBeCloseTo(flightTuning.hoverPowerWatts, 5)
    expect(rotorPowerWatts(1, flightTuning)).toBeGreaterThan(flightTuning.hoverPowerWatts)
    expect(rotorPowerWatts(0, flightTuning)).toBe(0)
  })

  it('lifts off only once the rotor is carrying the weight', () => {
    const config = calm()
    const weak = simulateFlight(
      createFlightState({ collective: 0.35, rotorSpeed: 0.35 }),
      zeroFlightInput(),
      1,
      config,
      terrain,
    )
    expect(weak.airborne).toBe(false)
    expect(weak.position.y).toBeCloseTo(0, 4)

    const strong = simulateFlight(
      createFlightState({ collective: 1, rotorSpeed: 1 }),
      zeroFlightInput(),
      0.6,
      config,
      terrain,
    )
    expect(strong.airborne).toBe(true)
    expect(strong.position.y).toBeGreaterThan(0.4)
  })
})

describe('landing', () => {
  it('classifies drops, slides, and tilt', () => {
    expect(landingVerdict(0.4, 0.2, 0.05, flightTuning)).toBe('none')
    expect(landingVerdict(3, 0, 0, flightTuning)).toBe('drop')
    expect(landingVerdict(0.2, 6, 0, flightTuning)).toBe('slide')
    expect(landingVerdict(0.2, 0.2, 0.5, flightTuning)).toBe('tilt')
  })

  it('accepts a level touchdown and crashes a hard one', () => {
    const config = calm()
    const soft = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 0.08, z: 0 },
        velocity: { x: 0, y: -0.45, z: 0 },
      }),
      zeroFlightInput(),
      0.25,
      config,
      terrain,
    )
    expect(soft.crashed).toBe(false)
    expect(soft.airborne).toBe(false)
    expect(soft.position.y).toBeCloseTo(0, 3)

    const hard = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 0.4, z: 0 },
        velocity: { x: 0, y: -3.2, z: 0 },
      }),
      zeroFlightInput(),
      0.3,
      config,
      terrain,
    )
    expect(hard.crashed).toBe(true)
    expect(hard.crashReason).toBe('drop')
  })

  it('does not keep integrating after a crash', () => {
    const crashed = createFlightState({
      crashed: true,
      crashReason: 'drop',
      position: { x: 1, y: 0, z: 2 },
      velocity: { x: 0, y: -4, z: 0 },
    })
    const next = stepFlight(crashed, zeroFlightInput(), flightFixedDt, flightTuning, terrain)
    expect(next).toBe(crashed)
  })
})

describe('auto-hover', () => {
  const hoverOn: FlightInput = { ...zeroFlightInput(), autoHover: true }

  it('kills a climb and holds altitude', () => {
    const config = calm()
    const next = simulateFlight(
      flying({ velocity: { x: 0, y: 3, z: 0 } }),
      hoverOn,
      5,
      config,
      terrain,
    )
    expect(next.crashed).toBe(false)
    expect(next.airborne).toBe(true)
    expect(Math.abs(next.velocity.y)).toBeLessThan(0.35)
  })

  it('bleeds forward speed by tilting the nose up', () => {
    const next = simulateFlight(
      flying({ velocity: { x: 0, y: 0, z: -5 } }),
      hoverOn,
      6,
      calm(),
      terrain,
    )
    expect(Math.hypot(next.velocity.x, next.velocity.z)).toBeLessThan(1.5)
    expect(next.airborne).toBe(true)
  })

  it('climbs when collective is raised during auto-hover', () => {
    const start = flying()
    const next = simulateFlight(start, { ...hoverOn, collective: 1 }, 3, calm(), terrain)
    expect(next.airborne).toBe(true)
    expect(next.position.y).toBeGreaterThan(start.position.y + 2)
  })

  it('holds station against the default wind', () => {
    const next = simulateFlight(flying({ position: { x: 0, y: 20, z: 0 } }), hoverOn, 12, flightTuning, terrain)
    expect(next.airborne).toBe(true)
    expect(Math.hypot(next.position.x, next.position.z)).toBeLessThan(8)
    expect(Math.hypot(next.velocity.x, next.velocity.z)).toBeLessThan(0.8)
  })
})

describe('fixed step', () => {
  it('consumes whole steps and keeps the remainder', () => {
    const config = calm()
    const started = createFlightState({ airborne: true, position: { x: 0, y: 30, z: 0 } })
    const advanced = advanceFlight(started, zeroFlightInput(), flightFixedDt * 2.5, 0, config, terrain)
    expect(advanced.accumulator).toBeCloseTo(flightFixedDt * 0.5, 8)
    expect(advanced.state.velocity.y).toBeCloseTo(-config.gravity * 2 * flightFixedDt, 3)
  })
})

describe('readout', () => {
  it('measures height, distance, and heading from the pad', () => {
    const state = createFlightState({
      yaw: -Math.PI / 2,
      position: { x: 30, y: 6, z: -40 },
    })
    const reading = flightReadout(state, flightTuning, terrain)
    expect(reading.headingDeg).toBeCloseTo(90, 5)
    expect(reading.distance).toBeCloseTo(50, 5)
    expect(reading.agl).toBeCloseTo(6 - terrainHeight(30, -40, terrainTuning), 5)
  })
})

describe('a short flight', () => {
  it('reaches 150 m in under two minutes without crashing', () => {
    let state = createFlightState()
    let reachedAt = -1
    const limit = 110
    const steps = Math.round(limit / flightFixedDt)
    for (let index = 0; index < steps; index += 1) {
      state = stepFlight(state, pilot(state), flightFixedDt, flightTuning, terrain)
      if (state.crashed) break
      if (Math.hypot(state.position.x, state.position.z) >= 150) {
        reachedAt = index * flightFixedDt
        break
      }
    }
    expect(state.crashed, flightDebug(state)).toBe(false)
    expect(reachedAt, flightDebug(state)).toBeGreaterThan(10)
    expect(reachedAt, flightDebug(state)).toBeLessThan(100)
  })
})

function pilot(state: FlightState): FlightInput {
  const input = zeroFlightInput()
  const hover = hoverRotor()
  const agl = state.position.y - terrainHeight(state.position.x, state.position.z, terrainTuning)
  const distance = Math.hypot(state.position.x, state.position.z)
  const speed = Math.hypot(state.velocity.x, state.velocity.z)

  let target = hover + (12 - agl) * 0.025 - state.velocity.y * 0.07
  if (!state.airborne) target = 0.96
  target = Math.min(1, Math.max(0.4, target))
  if (state.collective < target - 0.02) input.collective = 1
  else if (state.collective > target + 0.02) input.collective = -1

  if (!state.airborne) return input
  if (distance < 150) {
    if (speed < 3.2) input.pitch = -0.7
    else if (speed > 5.5) input.pitch = 0.45
    else input.pitch = -0.08
  } else if (speed > 1) {
    input.pitch = 0.8
  }
  if (state.velocity.x > 0.6) input.roll = -0.35
  else if (state.velocity.x < -0.6) input.roll = 0.35
  return input
}

function flightDebug(state: FlightState): string {
  return `pos (${state.position.x.toFixed(1)}, ${state.position.y.toFixed(1)}, ${state.position.z.toFixed(1)}) vel ${state.velocity.y.toFixed(2)} crashed=${state.crashed}`
}

describe('tuning panel', () => {
  it('starts from the flight config', () => {
    const view = viewConfigFromLeva(defaultFlightLeva)
    expect(view.flight.maxTilt).toBeCloseTo(flightTuning.maxTilt, 6)
    expect(view.flight.hardLandingTilt).toBeCloseTo(flightTuning.hardLandingTilt, 6)
    expect(view.flight.windAccelX).toBeCloseTo(flightTuning.windAccelX, 6)
    expect(view.flight.windX).toBeCloseTo(flightTuning.windX, 6)
    expect(view.chaseDistance).toBe(defaultFlightLeva.chaseDistance)
  })
})
