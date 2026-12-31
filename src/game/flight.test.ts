import { describe, expect, it } from 'vitest'
import { withBoost } from './boost.ts'
import { flightConfigFor } from './upgrades.ts'
import { Euler, Vector3 } from 'three'
import { flightTuning, terrainTuning, viewConfigFromLeva, defaultFlightLeva } from '../config/tuning.ts'
import {
  aerodynamicDrag,
  bodyAxes,
  climbThrustToWeight,
  createFlightState,
  descentLimit,
  flightFixedDt,
  flightPowerWatts,
  flightReadout,
  advanceFlight,
  groundEffectFactor,
  landingDamage,
  rotorPowerWatts,
  simulateFlight,
  speedDrag,
  stepFlight,
  zeroFlightInput,
  type FlightConfig,
  type FlightInput,
  type FlightState,
} from './flight.ts'
import { rockAssets } from '../config/rocks.ts'
import { indexObstacles, rockCollider } from './obstacles.ts'
import { createPrimitiveSolids } from './physics.ts'
import { axesFromQuat } from './quat.ts'
import { createTerrain, terrainHeight, terrainNormal } from './terrain.ts'
import { angleBetween, length } from './vec.ts'

const terrain = createTerrain(terrainTuning)
const level = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }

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
    // The game speed drag sheds a little on a coast; the tilt still brakes far harder.
    expect(coastSpeed).toBeGreaterThan(6.8)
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
    expect(yawed.yaw).toBeLessThan(-0.5)
  })

  it('lets wind drift a hands-off hover, and holds still without any', () => {
    const next = simulateFlight(flying(), zeroFlightInput(), 8, { ...flightTuning, windAccelX: 0.02 }, terrain)
    expect(simulateFlight(flying(), zeroFlightInput(), 8, flightTuning, terrain).velocity.x).toBeCloseTo(0)
    expect(next.velocity.x).toBeGreaterThan(0.1)
  })
})

describe('rotor and power', () => {
  it('lags the collective instead of jumping to it', () => {
    const started = createFlightState({ airborne: true, position: { x: 0, y: 20, z: 0 } })
    const input = { ...zeroFlightInput(), collective: 1, controlMode: 'assisted' as const }
    const one = stepFlight(started, input, flightFixedDt, flightTuning, terrain)
    expect(one.rotorSpeed).toBeGreaterThan(0)
    expect(one.rotorSpeed).toBeLessThan(0.2)
    expect(started.rotorSpeed).toBe(0)

    const spooled = simulateFlight(started, input, 3, flightTuning, terrain)
    expect(spooled.rotorSpeed).toBeGreaterThan(0.9)
  })

  it.each(['assisted', 'manual'] as const)('cannot turn on the ground, even with the rotors spinning up (%s)', (controlMode) => {
    const config = calm()
    const turn = { ...zeroFlightInput(), controlMode, yaw: 1 }
    const parked = createFlightState({ position: { x: 0, y: terrain.height(0, 0), z: 0 } })
    expect(simulateFlight(parked, turn, 1, config, terrain).yaw).toBe(0)
    let state = parked
    for (let i = 0; i < 600 && !state.airborne; i++) {
      state = simulateFlight(state, { ...turn, collective: 1 }, 1 / 60, config, terrain)
      if (!state.airborne) expect(state.yaw).toBe(0)
    }
    expect(state.airborne).toBe(true)
    // Off the ground the same stick turns her.
    expect(simulateFlight(state, { ...turn, collective: 1 }, 1, config, terrain).yaw).toBeLessThan(-0.3)
  })

  it('shuts the rotors down after five seconds parked with no power held', () => {
    const config = calm()
    const parked = createFlightState({ collective: 0.5, rotorSpeed: 0.5 })
    const idle = { ...zeroFlightInput(), controlMode: 'assisted' as const }
    const early = simulateFlight(parked, idle, config.autoShutdownSeconds - 0.5, config, terrain)
    expect(early.airborne).toBe(false)
    expect(early.collective).toBeCloseTo(0.5, 6)
    const late = simulateFlight(parked, idle, config.autoShutdownSeconds + 1, config, terrain)
    expect(late.collective).toBe(0)
    expect(late.rotorSpeed).toBeLessThan(0.05)
    // Holding power up keeps them turning.
    const held = simulateFlight(parked, { ...idle, collective: 0.01 }, config.autoShutdownSeconds + 1, config, terrain)
    expect(held.collective).toBeGreaterThan(0.5)
  })

  it('needs only a short hold of power down to stop the rotors on the ground', () => {
    const config = calm()
    const parked = createFlightState({ collective: 0.75, rotorSpeed: 0.75 })
    const down = { ...zeroFlightInput(), collective: -1, controlMode: 'assisted' as const }
    expect(simulateFlight(parked, down, 0.3, config, terrain).collective).toBe(0)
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
    expect(strong.position.y).toBeGreaterThan(0.25)
  })

  it('lifts off a rigid surface once the rotor is carrying the weight', () => {
    const config = calm()
    const ground = indexObstacles([])
    const strong = simulateFlight(
      createFlightState({ collective: 1, rotorSpeed: 1 }),
      zeroFlightInput(),
      0.8,
      config,
      terrain,
      ground,
    )
    expect(strong.crashed).toBe(false)
    expect(strong.airborne).toBe(true)
    expect(strong.position.y).toBeGreaterThan(0.4)
    ground.solids?.free()
  })
})

describe('speed and power targets', () => {
  const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }
  const forward = (pitch: number, collective: number): FlightInput => ({
    pitch,
    roll: 0,
    yaw: 0,
    collective,
    controlMode: 'assisted',
  })
  const settle = (input: FlightInput) =>
    simulateFlight(flying({ position: { x: 0, y: 100, z: 0 } }), input, 60, calm(), flat)
  const groundSpeed = (state: FlightState) => Math.hypot(state.velocity.x, state.velocity.z)
  const drawRatio = (state: FlightState) =>
    flightPowerWatts(state.rotorSpeed, state.velocity, calm()) / flightTuning.hoverPowerWatts

  it('tops out at 15–20 m/s at full tilt', () => {
    const flatOut = settle(forward(-1, 1))
    expect(groundSpeed(flatOut)).toBeGreaterThan(15)
    expect(groundSpeed(flatOut)).toBeLessThan(20)
  })

  it('holds its height on full stick alone, through a run and after full power is let go', () => {
    const start = flying({ position: { x: 0, y: 100, z: 0 } })
    for (const seconds of [5, 20]) {
      expect(Math.abs(simulateFlight(start, forward(-1, 0), seconds, calm(), flat).position.y - 100)).toBeLessThan(3)
    }
    expect(Math.abs(settle(forward(-1, 0)).position.y - 100)).toBeLessThan(10)
    const fast = simulateFlight(start, forward(-1, 1), 20, calm(), flat)
    const eased = simulateFlight(fast, forward(-1, 0), 5, calm(), flat)
    expect(simulateFlight(eased, forward(-1, 0), 20, calm(), flat).position.y).toBeGreaterThan(eased.position.y - 5)
  })

  it('turns full power into speed more than height at full stick', () => {
    const flatOut = settle(forward(-1, 1))
    expect(flatOut.rotorSpeed).toBeCloseTo(flightTuning.climbRotorMax, 2)
    // Leaning less at first, she gains a little height getting up to speed, then none.
    expect(Math.abs(flatOut.velocity.y)).toBeLessThan(0.05)
    expect(flatOut.position.y - 100).toBeLessThan(6)
  })

  it('levels off with better rotors and boost too, going faster instead of higher, and sinks with power down', () => {
    const start = flying({ position: { x: 0, y: 100, z: 0 } })
    const stock = groundSpeed(settle(forward(-1, 1)))
    const better = flightConfigFor(calm(), ['rotors-1', 'rotors-motors'])
    for (const config of [better, withBoost(better, 1)]) {
      for (const direct of [false, true]) {
        const input = { ...forward(-1, 1), direct }
        const early = simulateFlight(start, input, 8, config, flat)
        const late = simulateFlight(early, input, 12, config, flat)
        expect(early.position.y - 100).toBeLessThan(32)
        expect(late.position.y - early.position.y).toBeLessThan(2)
        expect(groundSpeed(late)).toBeGreaterThan(stock + 3)
        // Space let go, she eases back to the usual lean without losing her height.
        const eased = simulateFlight(late, { ...input, collective: 0 }, 5, config, flat)
        expect(eased.pitch).toBeCloseTo(-config.maxTilt, 1)
        expect(Math.abs(eased.position.y - late.position.y)).toBeLessThan(6)
        let falling = simulateFlight(late, { ...input, collective: -0.9 }, 2, config, flat)
        for (let i = 0; i < 6; i += 1) {
          const next = simulateFlight(falling, { ...input, collective: -0.9 }, 1, config, flat)
          expect(next.position.y).toBeLessThan(falling.position.y)
          falling = next
        }
      }
    }
  })

  it('is as fast on full stick alone as with full power', () => {
    expect(groundSpeed(settle(forward(-1, 0)))).toBeGreaterThan(groundSpeed(settle(forward(-1, 1))) - 0.5)
  })

  it('slows smoothly with less tilt, with no hard cap', () => {
    const fullStick = groundSpeed(settle(forward(-1, 0)))
    const halfStick = groundSpeed(settle(forward(-0.5, 0)))
    expect(halfStick).toBeLessThan(fullStick - 3)
    const slow = length(speedDrag({ x: 0, y: 0, z: -9 }, flightTuning))
    const fast = length(speedDrag({ x: 0, y: 0, z: -18 }, flightTuning))
    expect(fast).toBeCloseTo(slow * 4, 6)
  })

  it('leaves climbs and descents to the physical drag', () => {
    expect(length(speedDrag({ x: 0, y: -4, z: 0 }, flightTuning))).toBe(0)
  })

  it('draws about 1.1× hover at a 10–12 m/s cruise', () => {
    const cruise = settle(forward(-0.53, 0))
    expect(groundSpeed(cruise)).toBeGreaterThan(10)
    expect(groundSpeed(cruise)).toBeLessThan(12)
    expect(drawRatio(cruise)).toBeGreaterThan(1.05)
    expect(drawRatio(cruise)).toBeLessThan(1.15)
  })

  it('draws about 1.7× hover flat out', () => {
    const flatOut = settle(forward(-1, 1))
    expect(drawRatio(flatOut)).toBeGreaterThan(1.6)
    expect(drawRatio(flatOut)).toBeLessThan(1.8)
  })

  it('draws exactly hover power in a still hover, and nothing with the rotor stopped', () => {
    const rotor = hoverRotor()
    expect(flightPowerWatts(rotor, { x: 0, y: 0, z: 0 }, flightTuning)).toBeCloseTo(flightTuning.hoverPowerWatts, 6)
    expect(flightPowerWatts(0, { x: 0, y: 0, z: -15 }, flightTuning)).toBe(0)
  })
})

describe('landing', () => {
  it('classifies a safe touchdown, a broken leg, and a breakup', () => {
    expect(landingDamage(0.4, 0.2, flightTuning)).toBe('none')
    // Forgiving: a firm 2 m/s drop or a 3.5 m/s skid still lands.
    expect(landingDamage(2, 0, flightTuning)).toBe('none')
    expect(landingDamage(0.2, 3.5, flightTuning)).toBe('none')
    expect(landingDamage(3, 0, flightTuning)).toBe('leg')
    expect(landingDamage(0.2, 5, flightTuning)).toBe('leg')
    expect(landingDamage(6, 0, flightTuning)).toBe('breakup')
    expect(landingDamage(0.2, 10, flightTuning)).toBe('breakup')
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
    expect(hard.crashReason).toBe('leg')
    expect(hard.damage.brokenLegs.length).toBeGreaterThan(0)
  })

  it('ignores the sticks once the airframe has failed', () => {
    const crashed = createFlightState({
      crashed: true,
      crashReason: 'leg',
      damage: { brokenLegs: ['leg_01'], apart: false, debris: [] },
      airborne: true,
      collective: 1,
      rotorSpeed: 1,
      position: { x: 1, y: 2, z: 2 },
      velocity: { x: 0, y: 0, z: 0 },
    })
    const next = stepFlight(
      crashed,
      { ...zeroFlightInput(), collective: 1 },
      flightFixedDt,
      flightTuning,
      terrain,
    )
    expect(next).not.toBe(crashed)
    expect(next.rotorSpeed).toBeLessThan(crashed.rotorSpeed)
    expect(next.position.y).toBeLessThan(crashed.position.y)
  })

  it('sits tilted with a gentle slope', () => {
    const config = calm()
    let site = { x: 0, z: 0, tilt: 0 }
    for (let x = -80; x <= 80; x += 4) {
      for (let z = -80; z <= 80; z += 4) {
        const normal = terrainNormal(x, z, terrainTuning)
        const tilt = Math.acos(Math.min(1, normal.y))
        if (tilt > (8 * Math.PI) / 180 && tilt < (18 * Math.PI) / 180 && tilt > site.tilt) {
          site = { x, z, tilt }
        }
      }
    }
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    const landed = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: site.x, y: ground + 0.35, z: site.z },
        velocity: { x: 0, y: -0.45, z: 0 },
      }),
      zeroFlightInput(),
      3,
      config,
      terrain,
    )
    const up = axesFromQuat(landed.orientation).up
    const normal = terrain.normal(landed.position.x, landed.position.z)
    expect(landed.crashed).toBe(false)
    expect(landed.airborne).toBe(false)
    expect(angleBetween(up, normal)).toBeLessThan((8 * Math.PI) / 180)
    expect(Math.acos(Math.min(1, up.y))).toBeGreaterThan((6 * Math.PI) / 180)
  })

  it('snaps a leading leg when the nose drags, then keeps rotating', () => {
    const config = calm()
    let state = createFlightState({
      airborne: true,
      position: { x: 0, y: 0.5, z: 0 },
      velocity: { x: 0, y: -0.35, z: -4.2 },
      pitch: -0.85,
    })
    const steps = Math.round(1.4 / flightFixedDt)
    for (let index = 0; index < steps; index += 1) {
      state = stepFlight(state, zeroFlightInput(), flightFixedDt, config, terrain)
    }
    const shed = state.damage.debris.map((piece) => piece.part)
    const leadingLeg = state.damage.brokenLegs.some((leg) => leg === 'leg_03' || leg === 'leg_04')
    const rotorHit = shed.some((part) => part === 'rotor_upper' || part === 'rotor_lower')
    expect(leadingLeg || rotorHit || state.damage.apart).toBe(true)
  })

  it('flips after one leg breaks off a hard landing', () => {
    const config = calm()
    let state = createFlightState({
      airborne: true,
      position: { x: 0, y: 0.4, z: 0 },
      velocity: { x: 0, y: -3.2, z: 0 },
    })
    const steps = Math.round(1.5 / flightFixedDt)
    for (let index = 0; index < steps; index += 1) {
      state = stepFlight(state, zeroFlightInput(), flightFixedDt, config, terrain)
    }
    expect(state.crashed).toBe(true)
    expect(state.damage.brokenLegs.length).toBeGreaterThan(0)
    expect(axesFromQuat(state.orientation).up.y).toBeLessThan(0.75)
  })

  it('breaks up when the rotors are in the ground', () => {
    const crashed = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 0.25, z: 0 },
        velocity: { x: 0, y: -0.4, z: 0 },
        roll: Math.PI,
      }),
      zeroFlightInput(),
      0.5,
      calm(),
      terrain,
    )
    expect(crashed.damage.apart).toBe(true)
    expect(crashed.crashCause).toBe('ground')
  })

  it('lands on a rock and stays on top of it', () => {
    const config = calm()
    const rock = indexObstacles([
      {
        kind: 'box',
        surface: 'rock',
        solid: true,
        cx: 0,
        cy: 0.35,
        cz: 0,
        hx: 2,
        hy: 0.35,
        hz: 2,
        yaw: 0,
      },
    ])
    const landed = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 0.95, z: 0 },
        velocity: { x: 0, y: -0.4, z: 0 },
      }),
      zeroFlightInput(),
      2,
      config,
      terrain,
      rock,
    )
    expect(landed.crashed).toBe(false)
    expect(landed.airborne).toBe(false)
    expect(landed.position.y).toBeGreaterThan(0.6)
    expect(landed.position.y).toBeLessThan(0.85)
  })

  it('snaps a leg on a rock while the body is still outside it', () => {
    const config = calm()
    const rock = indexObstacles([
      {
        kind: 'box',
        surface: 'rock',
        solid: true,
        cx: 0,
        cy: 0.4,
        cz: -1.5,
        hx: 0.6,
        hy: 0.4,
        hz: 0.6,
        yaw: 0,
      },
    ])
    const hit = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 0.7, z: -0.45 },
        velocity: { x: 0, y: 0.05, z: -2.6 },
        collective: 0.55,
        rotorSpeed: 0.55,
      }),
      zeroFlightInput(),
      1.4,
      config,
      terrain,
      rock,
    )
    expect(hit.crashed).toBe(true)
    expect(hit.crashCause).toBe('rock')
    expect(hit.position.z).toBeGreaterThan(-1.15)
  })

  it('sizes a stone collider to the visible rock', () => {
    const asset = rockAssets.find((item) => item.role === 'stone')
    expect(asset).toBeDefined()
    if (!asset) return
    const horizontal = asset.radius
    const obstacle = rockCollider(
      { x: 20, z: -20, yaw: 0.4, scale: 1, sink: horizontal * 0.7 * 0.2 },
      asset,
      terrainTuning,
    )
    expect(obstacle?.kind).toBe('box')
    if (!obstacle || obstacle.kind !== 'box') return
    expect(obstacle.solid).toBe(true)
    expect(obstacle.hx).toBeGreaterThan(horizontal * 0.85)
    expect(obstacle.hy * 2).toBeGreaterThan(horizontal * 0.3)
  })

  it('breaks up on a rock and on the rover', () => {
    const config = calm()
    const rock = indexObstacles([
      { kind: 'sphere', surface: 'rock', solid: true, x: 0, y: 0.8, z: -1.6, radius: 0.7 },
    ])
    const intoRock = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 1, z: 0 },
        velocity: { x: 0, y: 0.2, z: -7 },
        collective: 0.4,
        rotorSpeed: 0.4,
      }),
      zeroFlightInput(),
      1.2,
      config,
      terrain,
      rock,
    )
    expect(intoRock.crashed).toBe(true)
    expect(intoRock.crashCause).toBe('rock')

    const rover = indexObstacles([
      {
        kind: 'box',
        surface: 'rover',
        solid: true,
        cx: 0,
        cy: 0.9,
        cz: -2.4,
        hx: 1.2,
        hy: 0.9,
        hz: 1.3,
        yaw: 0,
      },
    ])
    const intoRover = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 1.1, z: 0 },
        velocity: { x: 0, y: 0, z: -6 },
        collective: 0.85,
        rotorSpeed: 0.85,
      }),
      zeroFlightInput(),
      1.2,
      config,
      terrain,
      rover,
    )
    expect(intoRover.crashed).toBe(true)
    expect(intoRover.crashCause).toBe('rover')
  })
})

describe('assisted flight', () => {
  const assisted: FlightInput = { ...zeroFlightInput(), controlMode: 'assisted' }

  it('cuts the rotor when power up is let go in a climb, lower the faster she rises, then levels off', () => {
    const config = calm()
    const release = (climb: number, pitch = 0) => {
      let state = flying({ velocity: { x: 0, y: climb, z: 0 }, assistedClimb: climb, collective: config.climbRotorMax, rotorSpeed: config.climbRotorMax })
      const start = state.position.y
      let lowest = 1
      let top = start
      for (let step = 0; step < 8 / flightFixedDt; step += 1) {
        state = stepFlight(state, { ...assisted, pitch }, flightFixedDt, config, terrain)
        lowest = Math.min(lowest, state.rotorSpeed)
        top = Math.max(top, state.position.y)
      }
      return { state, lowest, gained: top - start }
    }
    const slow = release(1)
    const fast = release(5)
    expect(slow.lowest).toBeLessThan(hoverRotor() - 0.05)
    // Low enough to hear, but she floats on up and levels off gently.
    expect(fast.lowest).toBeLessThan(0.65)
    expect(fast.lowest).toBeGreaterThan(0.5)
    expect(fast.lowest).toBeLessThan(slow.lowest - 0.1)
    // With the rotor stopped dead 5 m/s would still carry her 3.4 m.
    expect(fast.gained).toBeGreaterThan(7)
    expect(fast.gained).toBeLessThan(10)
    expect(release(5, -0.5).gained).toBeLessThan(11)
    for (const { state } of [slow, fast]) {
      expect(Math.abs(state.velocity.y)).toBeLessThan(0.1)
      expect(state.rotorSpeed).toBeCloseTo(hoverRotor(), 2)
      expect(state.position.y).toBeGreaterThan(30)
    }
  })

  it('bleeds horizontal speed without pitching into the wind', () => {
    const next = simulateFlight(
      flying({ velocity: { x: 0, y: 0, z: -6 } }),
      assisted,
      8,
      calm(),
      terrain,
    )
    const speed = Math.hypot(next.velocity.x, next.velocity.z)
    expect(speed).toBeGreaterThan(1)
    expect(speed).toBeLessThan(3.2)
    expect(Math.abs(next.pitch)).toBeLessThan(0.05)
    expect(Math.abs(next.roll)).toBeLessThan(0.05)
    expect(next.airborne).toBe(true)
  })

  it('raises collective toward full power at the manual rate', () => {
    const start = flying()
    const next = simulateFlight(start, { ...assisted, collective: 1 }, 0.1, calm(), terrain)
    expect(next.collective).toBeCloseTo(start.collective + flightTuning.collectiveRate * 0.1, 2)
    expect(next.position.y).toBeGreaterThan(start.position.y)
  })

  it('descends while power down is held, with the rotor capped at 80%', () => {
    const next = simulateFlight(
      flying({ position: { x: 0, y: 150, z: 0 } }),
      { ...assisted, collective: -1 },
      2.5,
      calm(),
      terrain,
    )
    expect(next.airborne).toBe(true)
    expect(next.velocity.y).toBeLessThan(-5)
    expect(next.collective).toBeLessThanOrEqual(flightTuning.descentRotorMax + 1e-6)
  })

  it('never passes 90% hands off and level or 80% holding power down, however fast she falls', () => {
    for (const fall of [0, 3.4, 8, 16]) {
      for (const y of [6, 30, 120]) {
        for (const [collective, most] of [[0, flightTuning.hoverRotorMax], [-1, flightTuning.descentRotorMax]] as const) {
          for (const pitch of [0, -1]) {
            let state = flying({ position: { x: 0, y, z: 0 }, velocity: { x: 0, y: -fall, z: 0 }, assistedClimb: -fall, collective: 0, rotorSpeed: 0 })
            let highest = 0
            for (let step = 0; step < 6 / flightFixedDt && state.airborne && !state.crashed; step += 1) {
              state = stepFlight(state, { ...assisted, pitch, collective }, flightFixedDt, calm(), terrain)
              highest = Math.max(highest, state.rotorSpeed)
            }
            expect(highest, `falling ${fall} at ${y} m, power ${collective}, stick ${pitch}`).toBeLessThanOrEqual((pitch !== 0 && collective === 0 ? 1 : most) + 1e-6)
          }
        }
      }
    }
  })

  it('power up opens the last of the thrust only to catch a fall', () => {
    const highest = (climb: number) => {
      let state = flying({ position: { x: 0, y: 120, z: 0 }, velocity: { x: 0, y: climb, z: 0 } })
      let most = 0
      for (let step = 0; step < 2.5 / flightFixedDt; step += 1) {
        state = stepFlight(state, { ...assisted, collective: 1 }, flightFixedDt, calm(), terrain)
        most = Math.max(most, state.rotorSpeed)
      }
      return most
    }
    expect(highest(0)).toBeLessThanOrEqual(flightTuning.climbRotorMax + 1e-6)
    expect(highest(3)).toBeLessThanOrEqual(flightTuning.climbRotorMax + 1e-6)
    expect(highest(-9)).toBeGreaterThan(0.99)
    // Full thrust is 10% over what an ordinary climb gets.
    expect(1 / flightTuning.climbRotorMax ** 2).toBeCloseTo(1.1, 6)
  })

  it('keeps descending for a while after power down is released', () => {
    const config = calm()
    const diving = simulateFlight(
      flying({ position: { x: 0, y: 250, z: 0 } }),
      { ...assisted, collective: -1 },
      1.8,
      config,
      terrain,
    )
    expect(diving.velocity.y).toBeLessThan(-3.6)
    const early = simulateFlight(diving, assisted, 1.0, config, terrain)
    expect(early.velocity.y).toBeLessThan(-0.4)
    expect(early.rotorSpeed).toBeLessThanOrEqual(config.hoverRotorMax + 0.02)
    const later = simulateFlight(diving, assisted, 20, config, terrain)
    expect(later.airborne).toBe(true)
    expect(later.crashed).toBe(false)
    expect(later.velocity.y).toBeGreaterThan(diving.velocity.y + 0.4)
    expect(later.position.y).toBeLessThan(diving.position.y - 2)
  })

  it('brings the rotor back faster only once the descent crosses 10 m', () => {
    const after = (y: number) =>
      simulateFlight(
        flying({ position: { x: 0, y, z: 0 }, velocity: { x: 0, y: -3, z: 0 }, assistedClimb: -3, collective: 0.3, rotorSpeed: 0.35 }),
        assisted, 0.5, calm(), level,
      )
    expect(after(60).rotorSpeed).toBeLessThan(0.62)
    expect(after(13).rotorSpeed).toBeCloseTo(after(60).rotorSpeed, 5)
    expect(after(8).rotorSpeed).toBeGreaterThan(after(60).rotorSpeed + 0.08)
    expect(after(60).velocity.y).toBeLessThan(after(8).velocity.y - 0.3)
  })

  it('leans as far whether power is up, off or down', () => {
    const moving = flying({ position: { x: 0, y: 140, z: 0 }, velocity: { x: 0, y: 0, z: -10 } })
    const lean = (collective: number) => simulateFlight(moving, { ...assisted, pitch: -1, collective }, 1.2, calm(), terrain).pitch
    for (const collective of [1, -1]) expect(lean(collective), `power ${collective}`).toBeCloseTo(lean(0), 1)
  })

  it('crashes with power down held to the ground from any real height, and not from a low hover', () => {
    const hold = (height: number) => {
      let state = flying({ position: { x: 0, y: height, z: 0 } })
      for (let step = 0; step < 20 / flightFixedDt && state.airborne && !state.crashed; step += 1) {
        state = stepFlight(state, { ...assisted, collective: -1 }, flightFixedDt, calm(), terrain)
      }
      return state
    }
    for (const height of [4, 8, 20, 60]) expect(hold(height).crashed, `from ${height} m`).toBe(true)
    const low = hold(1)
    expect(low.crashed).toBe(false)
    expect(low.airborne).toBe(false)
  })

  it('catches a released descent with more room needed after a long drop', () => {
    for (const height of [3, 3.5, 4, 4.5, 5, 6, 8, 10, 12, 16, 20, 25, 30]) {
      const solids = createPrimitiveSolids([])
      const world = { query: () => [], solids }
      let state = flying({ position: { x: 0, y: height, z: 0 } })
      const releaseHeight = height * (height <= 16 ? 0.6 : 0.75)
      while (state.position.y > releaseHeight) state = stepFlight(state, { ...assisted, collective: -1 }, flightFixedDt, calm(), level, world)
      state = simulateFlight(state, assisted, 10, calm(), level, world)
      solids.free()
      expect(state.crashed, `from ${height} m`).toBe(false)
    }
  })

  it('does not tip over after a touchdown the legs can take, drifting or a little tilted', () => {
    const land = (sink: number, drift: number, pitch: number, collective: number) => {
      const solids = createPrimitiveSolids([])
      const world = { query: () => [], solids }
      const start = flying({ position: { x: 0, y: 0.15, z: 0 }, velocity: { x: 0, y: -sink, z: -drift }, assistedClimb: -sink, pitch })
      const state = simulateFlight(start, { ...assisted, collective }, 6, calm(), level, world)
      solids.free()
      return state
    }
    for (const collective of [0, -1]) {
      for (const sink of [1.2, 1.8, 2.6]) {
        for (const drift of [0, 1, 2]) {
          for (const pitch of [-0.08, 0, 0.08]) {
            const state = land(sink, drift, pitch, collective)
            const name = `sink ${sink}, drift ${drift}, pitch ${pitch}, stick ${collective}`
            expect(state.crashed, name).toBe(false)
            // Hands off she may skip off again and hover; either way she is upright.
            if (collective < 0) expect(state.airborne, name).toBe(false)
            expect(bodyAxes(state.pitch, state.roll, state.yaw).up.y, name).toBeGreaterThan(0.98)
          }
        }
      }
    }
    expect(land(3.6, 0, 0, 0).crashed).toBe(true)
  })

  it('keeps descending between short taps of Shift and lands safely from 10 m', () => {
    let state = flying({ position: { x: 0, y: 10, z: 0 } })
    let seconds = 0
    for (; seconds < 20 && state.airborne && !state.touching; seconds += flightFixedDt) {
      state = stepFlight(state, { ...assisted, collective: seconds % 0.6 < 0.3 ? -1 : 0 }, flightFixedDt, calm(), level)
      if (state.position.y < 8 && state.position.y > 3) expect(state.velocity.y).toBeLessThan(-1)
    }
    expect(state.crashed).toBe(false)
    expect(seconds).toBeLessThan(9)
  })

  it('starts limiting descent just below 10 m', () => {
    for (const height of [10, 14, 20, 40]) expect(descentLimit(height, calm())).toBe(flightTuning.assistedDescentMax)
    expect(descentLimit(9.9, calm())).toBeLessThan(6)
    expect(descentLimit(0, calm())).toBeCloseTo(flightTuning.assistedDescent, 6)
    const unaided = { ...calm(), flareLift: 0 }
    const from = flying({ position: { x: 0, y: 40, z: 0 }, velocity: { x: 0, y: -8, z: 0 }, assistedClimb: -8 })
    expect(simulateFlight(from, assisted, 2, calm(), terrain).velocity.y).toBe(simulateFlight(from, assisted, 2, unaided, terrain).velocity.y)
  })

  it('letting go of power down low stops her before the ground', () => {
    let state = flying({ position: { x: 0, y: 8, z: 0 } })
    while (state.position.y > 5.8) state = stepFlight(state, { ...assisted, collective: -1 }, flightFixedDt, calm(), terrain)
    expect(state.velocity.y).toBeLessThan(-3)
    const caught = simulateFlight(state, assisted, 6, calm(), terrain)
    expect(caught.airborne).toBe(true)
    expect(caught.touchdown.closing).toBe(0)
    expect(Math.abs(caught.velocity.y)).toBeLessThan(0.3)
  })

  it('never holds a descent faster than assistedDescentMax once power down is released', () => {
    for (const height of [3, 10, 60]) {
      let state = flying({ position: { x: 0, y: height + 20, z: 0 } })
      for (let step = 0; step < 2 / flightFixedDt; step += 1) {
        state = stepFlight(state, { ...assisted, collective: -1 }, flightFixedDt, calm(), terrain)
      }
      let fastest = 0
      for (let step = 0; step < 12 / flightFixedDt && state.position.y > height && state.airborne; step += 1) {
        state = stepFlight(state, assisted, flightFixedDt, calm(), terrain)
        if (state.velocity.y < 0) fastest = Math.max(fastest, -state.velocity.y)
      }
      expect(fastest).toBeLessThan(flightTuning.assistedDescentMax)
    }
  })

  it('drops quickly from height with power down held', () => {
    let state = flying({ position: { x: 0, y: 60, z: 0 } })
    let seconds = 0
    while (state.position.y > 2 && seconds < 40) {
      state = stepFlight(state, { ...assisted, collective: -1 }, flightFixedDt, calm(), terrain)
      seconds += flightFixedDt
    }
    expect(state.velocity.y).toBeLessThan(-15)
    expect(seconds).toBeLessThan(7)
  })

  it('a tap of power down high up is only a small step down', () => {
    const tapped = simulateFlight(flying({ position: { x: 0, y: 60, z: 0 } }), { ...assisted, collective: -1 }, 0.3, calm(), terrain)
    let state = tapped
    let fastest = 0
    for (let step = 0; step < 4 / flightFixedDt; step += 1) {
      state = stepFlight(state, assisted, flightFixedDt, calm(), terrain)
      fastest = Math.max(fastest, -state.velocity.y)
    }
    expect(fastest).toBeLessThan(1.6)
  })

  it('slows a fast descent once power down is released', () => {
    const start = flying({ position: { x: 0, y: 40, z: 0 }, velocity: { x: 0, y: -3.5, z: 0 }, assistedClimb: -3.5 })
    const held = simulateFlight(start, { ...assisted, collective: -1 }, 2, calm(), terrain)
    const released = simulateFlight(start, assisted, 2, calm(), terrain)
    expect(released.velocity.y).toBeGreaterThan(held.velocity.y)
    expect(released.rotorSpeed).toBeLessThanOrEqual(flightTuning.hoverRotorMax + 0.02)
  })

  it('settles a firm touchdown quicker with shock-absorbing legs', () => {
    const start = flying({ position: { x: 0, y: 0.9, z: 0 }, velocity: { x: 0.6, y: -2.2, z: 0 }, assistedClimb: -2.2 })
    const peakAfterContact = (config: FlightConfig) => {
      let state = start
      let touched = false
      let peak = 0
      for (let step = 0; step < 600 && state.airborne; step += 1) {
        state = simulateFlight(state, { ...assisted, collective: -1 }, flightFixedDt, config, terrain)
        if (state.touching) touched = true
        if (touched) peak = Math.max(peak, state.velocity.y)
      }
      return { peak, crashed: state.crashed }
    }
    const stock = peakAfterContact(calm())
    const damped = peakAfterContact({ ...calm(), legDamping: 14 })
    expect(damped.crashed).toBe(false)
    expect(damped.peak).toBeLessThanOrEqual(stock.peak + 1e-9)
  })

  it('still crashes from a descent too fast for the rotors to stop in time', () => {
    const next = simulateFlight(
      flying({
        position: { x: 0, y: 6, z: 0 },
        velocity: { x: 0, y: -20, z: 0 },
        assistedClimb: -20,
      }),
      { ...assisted, collective: -1 },
      2.5,
      calm(),
      terrain,
    )
    // The flare needs room: she cannot be this fast this low without diving off something.
    expect(next.crashed).toBe(true)
    expect(next.crashReason).not.toBe('none')
  })

  it('levels unhurriedly after the stick is released, and does not swing past flat', () => {
    const config = calm()
    const pitched = simulateFlight(
      flying({ velocity: { x: 0, y: 0, z: -6 } }),
      { ...assisted, pitch: -1 },
      0.8,
      config,
      terrain,
    )
    expect(pitched.pitch).toBeLessThan(-0.2)
    const stillTipped = simulateFlight(pitched, assisted, 0.35, config, terrain)
    expect(stillTipped.pitch).toBeLessThan(-0.08)

    let state = pitched
    let highest = state.pitch
    const steps = Math.round(2.2 / flightFixedDt)
    for (let index = 0; index < steps; index += 1) {
      state = stepFlight(state, assisted, flightFixedDt, config, terrain)
      if (state.pitch > highest) highest = state.pitch
    }
    expect(highest).toBeLessThan(0.01)
    expect(state.pitch).toBeGreaterThan(-0.01)
  })

  it('does not swing far past level after a quick pitch or yaw tap', () => {
    const config = calm()
    const tapped = simulateFlight(flying(), { ...assisted, pitch: -1 }, 0.12, config, terrain)
    expect(tapped.pitch).toBeLessThan(-0.01)
    expect(tapped.pitch).toBeGreaterThan(-0.09)
    let state = tapped
    let highest = state.pitch
    const steps = Math.round(1.2 / flightFixedDt)
    for (let index = 0; index < steps; index += 1) {
      state = stepFlight(state, assisted, flightFixedDt, config, terrain)
      if (state.pitch > highest) highest = state.pitch
    }
    expect(highest).toBeLessThan(0.045)

    const yawed = simulateFlight(flying(), { ...assisted, yaw: 1 }, 0.12, config, terrain)
    expect(Math.abs(yawed.yaw)).toBeLessThan(0.08)
    const coast = simulateFlight(yawed, assisted, 0.7, config, terrain)
    const turned = Math.abs(coast.yaw - yawed.yaw)
    expect(turned).toBeLessThan(0.16)
  })

  it('reaches a steep pitch quickly once the stick is held', () => {
    const config = calm()
    const pitched = simulateFlight(flying(), { ...assisted, pitch: -1 }, 0.55, config, terrain)
    expect(pitched.pitch).toBeLessThan(-config.maxTilt * config.hoverTiltShare * 0.8)
  })

  it('cuts the rotor when power down is held with the feet on a slope', () => {
    const config = calm()
    let site = { x: 0, z: 0, tilt: 0 }
    for (let x = -80; x <= 80; x += 4) {
      for (let z = -80; z <= 80; z += 4) {
        const tilt = Math.acos(Math.min(1, terrainNormal(x, z, terrainTuning).y))
        if (tilt > (8 * Math.PI) / 180 && tilt < (18 * Math.PI) / 180 && tilt > site.tilt) site = { x, z, tilt }
      }
    }
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    const hovering = flying({ position: { x: site.x, y: ground + 0.6, z: site.z } })
    const down = simulateFlight(hovering, { ...assisted, collective: -1 }, 5, config, terrain)
    expect(down.crashed).toBe(false)
    expect(down.collective).toBe(0)
    expect(down.rotorSpeed).toBe(0)
    const released = simulateFlight(down, assisted, 2, config, terrain)
    expect(released.collective).toBe(0)
    expect(released.rotorSpeed).toBe(0)
  })

  it('cuts the rotor completely when power down is held for a while, and keeps it off until it is let go', () => {
    const config = calm()
    const down = { ...assisted, collective: -1 }
    let state = flying({ position: { x: 0, y: 90, z: 0 } })
    expect(simulateFlight(state, down, 0.4, config, terrain).collective).toBeGreaterThan(0)
    state = simulateFlight(state, down, config.descentCutSeconds + 0.4, config, terrain)
    expect(state.collective).toBe(0)
    const cut = state
    while (state.airborne && !state.crashed) {
      const before = state.rotorSpeed
      state = stepFlight(state, down, flightFixedDt, config, terrain)
      expect(state.rotorSpeed).toBeLessThanOrEqual(before)
    }
    expect(state.crashed).toBe(true)
    // Let go and it spins back up; a flick of the key does not.
    expect(simulateFlight(cut, assisted, 1.5, config, terrain).rotorSpeed).toBeGreaterThan(0.75)
    const flicked = simulateFlight(simulateFlight(cut, assisted, 0.05, config, terrain), down, 1, config, terrain)
    expect(flicked.collective).toBe(0)
  })

  it('leans gently from a hover, and further the faster she goes', () => {
    const config = calm()
    const start = flying({ position: { x: 0, y: 200, z: 0 } })
    const hold = (seconds: number) => (-simulateFlight(start, { ...assisted, pitch: -1 }, seconds, config, terrain).pitch * 180) / Math.PI
    expect(hold(0.8)).toBeGreaterThan(15)
    expect(hold(0.8)).toBeLessThan(19)
    expect(hold(3)).toBeGreaterThan(hold(0.8) + 4)
    expect(hold(8)).toBeCloseTo((config.maxTilt * 180) / Math.PI, 0)
  })

  it('carries a yaw a little further after the stick is released', () => {
    const config = calm()
    const yawed = simulateFlight(flying(), { ...assisted, yaw: 1 }, 0.55, config, terrain)
    expect(yawed.yawRate).toBeLessThan(-config.maxYawRate * 0.9)
    const coast = simulateFlight(yawed, assisted, 0.55, config, terrain)
    const turned = Math.abs(coast.yaw - yawed.yaw)
    expect(turned).toBeGreaterThan(config.maxYawRate * 0.09)
    expect(turned).toBeLessThan(config.maxYawRate * 0.16)
  })

  it('adds some power when pitched, so it sinks a little but less, and full power still climbs', () => {
    const config = calm()
    const start = flying({ position: { x: 0, y: 60, z: 0 } })
    const pitched = simulateFlight(start, { ...assisted, pitch: -1 }, 1.3, config, terrain)
    const unassisted = simulateFlight(start, { ...assisted, pitch: -1 }, 1.3, { ...config, tiltLiftAssist: 0, tiltSinkGain: 0 }, terrain)
    expect(pitched.collective).toBeGreaterThan(start.collective + 0.005)
    expect(unassisted.collective).toBeCloseTo(start.collective, 2)
    expect(pitched.velocity.y).toBeLessThan(0)
    expect(pitched.position.y).toBeLessThan(start.position.y)
    expect(pitched.position.y).toBeGreaterThan(unassisted.position.y + 0.02)

    const powered = simulateFlight(
      flying({ collective: 1, rotorSpeed: 1, position: { x: 0, y: 60, z: 0 } }),
      { ...assisted, pitch: -1, collective: 1 },
      1.3,
      config,
      terrain,
    )
    expect(powered.position.y).toBeGreaterThan(pitched.position.y + 0.3)
  })

  it('can still hold altitude at the tilt limit with full power', () => {
    const config = calm()
    expect(Math.cos(config.maxTilt) * climbThrustToWeight(config)).toBeGreaterThanOrEqual(1 - 1e-9)
    const input = { ...assisted, pitch: -1, collective: 1 }
    const settled = simulateFlight(
      flying({ collective: config.climbRotorMax, rotorSpeed: config.climbRotorMax, position: { x: 0, y: 140, z: 0 }, velocity: { x: 0, y: 0, z: -10 } }),
      input,
      1.15,
      config,
      terrain,
    )
    expect(settled.pitch).toBeLessThan(-config.maxTilt + 0.005)
    for (const seconds of [0.5, 2, 5]) {
      expect(simulateFlight(settled, input, seconds, config, terrain).position.y).toBeGreaterThan(settled.position.y - 0.3)
    }
  })
})

describe('assisted flight on a gamepad', () => {
  const direct: FlightInput = { ...zeroFlightInput(), controlMode: 'assisted', direct: true }
  const fly = (input: Partial<FlightInput>, height: number, seconds: number, from: Partial<FlightState> = {}) =>
    simulateFlight(flying({ position: { x: 0, y: height, z: 0 }, ...from }), { ...direct, ...input }, seconds, calm(), level)

  const tilt = (state: FlightState) => flightReadout(state, calm(), level).tiltDeg
  const most = (flightTuning.maxTilt * 180) / Math.PI
  const cruise = { velocity: { x: 0, y: 0, z: -12 } }

  it('leans her as far whatever the power', () => {
    for (const collective of [-0.5, 0, 0.5, 1]) {
      expect(tilt(fly({ pitch: -1, collective }, 200, 1.5, cruise)), `power ${collective}`).toBeCloseTo(most, 0)
    }
  })

  it('rolls no further flying fast forward than from a hover, on a gamepad and on the keyboard', () => {
    for (const isDirect of [true, false]) {
      const roll = (from: Partial<FlightState>) => Math.abs(fly({ roll: 1, direct: isDirect }, 200, 0.8, from).roll)
      expect(roll(cruise)).toBeCloseTo(roll({}), 1)
      // Whichever way she faces: sliding sideways fast is what opens roll up, and not pitch.
      expect(roll({ yaw: Math.PI / 2, ...cruise })).toBeGreaterThan(roll({}) * 1.5)
      const pitched = (from: Partial<FlightState>) => Math.abs(fly({ pitch: -1, direct: isDirect }, 200, 0.8, from).pitch)
      expect(pitched({ yaw: Math.PI / 2, ...cruise })).toBeCloseTo(pitched({}), 1)
    }
  })

  it('leans her about half as far from a hover, and all the way once she is moving', () => {
    const start = tilt(fly({ pitch: -1 }, 200, 0.8))
    expect(start).toBeGreaterThan(most * 0.45)
    expect(start).toBeLessThan(most * 0.65)
    expect(tilt(fly({ pitch: -1 }, 200, 7))).toBeCloseTo(most, 0)
  })

  it('leans her well under half as far on a stick held halfway', () => {
    expect(tilt(fly({ pitch: -0.5 }, 200, 1.5, cruise))).toBeLessThan(most * 0.35)
    expect(tilt(fly({ pitch: -0.5 }, 200, 1.5, cruise))).toBeGreaterThan(most * 0.15)
  })

  it('levels her unhurriedly once the stick is let go, and never leans her the other way', () => {
    for (const from of [cruise, {}]) {
      let state = fly({ roll: 1 }, 200, 1.5, from)
      const start = state.roll
      const after = (seconds: number) => (state = simulateFlight(state, direct, seconds, calm(), level)).roll / start
      expect(after(0.4)).toBeGreaterThan(0.5)
      for (let i = 0; i < 20; i += 1) expect(after(0.1)).toBeGreaterThan(-0.01)
      expect(after(0)).toBeLessThan(0.05)
    }
  })

  it('holds height at full stick however little power is held, and flies nearly the same as the keyboard', () => {
    for (const collective of [0, 0.1, 0.3, 0.7, 1]) {
      const low = 200 - fly({ pitch: -1, collective }, 200, 15).position.y
      expect(low, `power ${collective}`).toBeLessThan(2)
    }
    const pad = fly({ pitch: -1 }, 200, 10)
    const keys = fly({ pitch: -1, direct: false }, 200, 10)
    expect(Math.abs(pad.position.y - keys.position.y)).toBeLessThan(0.5)
    expect(Math.abs(pad.velocity.z - keys.velocity.z)).toBeLessThan(1)
  })

  it('has a weaker flare than the keyboard: let go low, she is slowed less, and more than with none', () => {
    const sink = { position: { x: 0, y: 9, z: 0 }, velocity: { x: 0, y: -6, z: 0 }, assistedClimb: -6 }
    const none = { directFlare: 0, directFlareLift: 0 }
    const fall = (input: FlightInput, config = {}) => simulateFlight(flying(sink), input, 0.8, { ...calm(), ...config }, level).velocity.y
    const pad = fall(direct)
    expect(pad).toBeGreaterThan(fall(direct, none) + 0.3)
    expect(pad).toBeLessThan(fall({ ...direct, direct: false }) - 0.3)
    // It saves her from this, where no flare would not.
    const low = { ...sink, position: { x: 0, y: 6, z: 0 } }
    expect(simulateFlight(flying(low), direct, 4, calm(), level).crashed).toBe(false)
    expect(simulateFlight(flying(low), direct, 4, { ...calm(), ...none }, level).crashed).toBe(true)
  })

  it('lands safely on a trigger held up to about 60%, and crashes on more', () => {
    for (const collective of [-0.3, -0.45, -0.6]) {
      const state = fly({ collective }, 15, 40)
      expect(state.crashed, `${collective}`).toBe(false)
      expect(state.airborne, `${collective}`).toBe(false)
    }
    expect(fly({ collective: -0.8 }, 15, 20).crashed).toBe(true)
  })

  it('cuts the rotor only on a trigger held all the way down', () => {
    for (const collective of [-0.3, -0.5, -0.7, -0.9, -0.97]) {
      let state = fly({}, 400, 0.1)
      for (let i = 0; i < 80; i += 1) {
        state = simulateFlight(state, { ...direct, collective }, 0.1, calm(), level)
        expect(state.rotorSpeed, `${collective} after ${i / 10} s`).toBeGreaterThan(flightTuning.directRotorLeast - 0.01)
      }
    }
    expect(fly({ collective: -1 }, 400, 3).rotorSpeed).toBeLessThan(0.1)
  })

  it('keeps ground effect: it slows a steady descent by the ground', () => {
    const sink = { velocity: { x: 0, y: -1.9, z: 0 }, assistedClimb: -1.9 }
    const high = fly({ collective: -0.37 }, 40, 1.2, sink)
    const low = fly({ collective: -0.37 }, 2.6, 1.2, sink)
    expect(low.airborne).toBe(true)
    expect(low.velocity.y).toBeGreaterThan(high.velocity.y + 0.05)
  })

  it('can still be caught with full power', () => {
    expect(fly({ collective: 1 }, 20, 6, { velocity: { x: 0, y: -5, z: 0 }, assistedClimb: -5 }).crashed).toBe(false)
  })
})

describe('manual flight', () => {
  it('can pitch, roll, and yaw past the assisted limits', () => {
    const config = calm()
    const pitched = simulateFlight(flying(), { ...zeroFlightInput(), pitch: -1 }, 1.5, config, terrain)
    expect(pitched.pitch).toBeLessThan(-config.maxTilt * 1.25)
    const rolled = simulateFlight(flying(), { ...zeroFlightInput(), roll: 1 }, 1.5, config, terrain)
    expect(rolled.roll).toBeLessThan(-config.maxTilt * 1.25)
    const yawed = simulateFlight(flying(), { ...zeroFlightInput(), yaw: 1 }, 1.6, config, terrain)
    expect(Math.abs(yawed.yaw)).toBeGreaterThan(Math.PI)
  })

  it('holds pitch and roll after the stick is released', () => {
    const config = calm()
    const pitched = simulateFlight(flying(), { ...zeroFlightInput(), pitch: -1 }, 0.5, config, terrain)
    expect(pitched.pitch).toBeLessThan(-0.2)
    const held = simulateFlight(pitched, zeroFlightInput(), 1.2, config, terrain)
    expect(Math.abs(held.pitch - pitched.pitch)).toBeLessThan(0.08)

    const rolled = simulateFlight(flying(), { ...zeroFlightInput(), roll: 1 }, 0.5, config, terrain)
    expect(rolled.roll).toBeLessThan(-0.2)
    const rollHeld = simulateFlight(rolled, zeroFlightInput(), 1.2, config, terrain)
    expect(Math.abs(rollHeld.roll - rolled.roll)).toBeLessThan(0.08)
  })

  it('pitches back only when the stick asks for it', () => {
    const config = calm()
    const pitched = simulateFlight(flying(), { ...zeroFlightInput(), pitch: -1 }, 0.45, config, terrain)
    const recovered = simulateFlight(pitched, { ...zeroFlightInput(), pitch: 1 }, 0.7, config, terrain)
    expect(recovered.pitch).toBeGreaterThan(pitched.pitch + 0.2)
  })

  it('moves power at a constant rate and stops when the key is released', () => {
    const config = calm()
    const start = flying({ collective: 0.4, rotorSpeed: 0.2 })
    const rising = simulateFlight(start, { ...zeroFlightInput(), collective: 1 }, 0.5, config, terrain)
    expect(rising.collective).toBeCloseTo(start.collective + config.collectiveRate * 0.5, 2)
    expect(rising.rotorSpeed).toBeCloseTo(rising.collective, 5)
    const samples = [0.1, 0.2, 0.3, 0.4].map((seconds) =>
      simulateFlight(start, { ...zeroFlightInput(), collective: 1 }, seconds, config, terrain).collective,
    )
    const steps = samples.map((value, index) => value - (index === 0 ? start.collective : samples[index - 1]))
    expect(steps[0]).toBeCloseTo(steps[1], 2)
    expect(steps[1]).toBeCloseTo(steps[2], 2)
    const stopped = simulateFlight(rising, zeroFlightInput(), 0.8, config, terrain)
    expect(stopped.collective).toBeCloseTo(rising.collective, 5)
    expect(stopped.rotorSpeed).toBeCloseTo(rising.rotorSpeed, 5)
  })

  it('leaves power where it is when the stick is released', () => {
    const next = simulateFlight(
      flying({ collective: 0.3, rotorSpeed: 0.3 }),
      zeroFlightInput(),
      1.2,
      calm(),
      terrain,
    )
    expect(next.collective).toBeCloseTo(0.3, 2)
    expect(next.velocity.y).toBeLessThan(-1)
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

describe('tuning panel', () => {
  it('starts from the flight config', () => {
    const view = viewConfigFromLeva(defaultFlightLeva)
    expect(view.flight.maxTilt).toBeCloseTo(flightTuning.maxTilt, 6)
    expect(view.flight.hardLandingTilt).toBeCloseTo(flightTuning.hardLandingTilt, 6)
    expect(view.flight.speedDrag).toBe(flightTuning.speedDrag)
    expect(view.flight.speedPowerGain).toBe(flightTuning.speedPowerGain)
    expect(view.chaseDistance).toBe(defaultFlightLeva.chaseDistance)
  })
})
