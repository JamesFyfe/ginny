import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rockAssets } from '../config/rocks.ts'
import { flightTuning, roverPlacement, terrainTuning } from '../config/tuning.ts'
import { autoLandInput, crossingHeight, noAutoLand, stepAutoLand, type AutoLand } from './autoLand.ts'
import { createFlightState, flightFixedDt, stepFlight, type FlightConfig, type FlightState } from './flight.ts'
import { zeroStick } from './input.ts'
import { createMeshSolids, loadCollisionLibrary, type SolidWorld } from './physics.ts'
import { eulerToQuat } from './quat.ts'
import { onRoverPad, padCentre, type RoverBody } from './roverPad.ts'
import { createTerrain, terrainHeight } from './terrain.ts'

const terrain = createTerrain(terrainTuning)
const calm: FlightConfig = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
const { x, z, yaw } = roverPlacement
const rover: RoverBody = { position: { x, y: terrainHeight(x, z, terrainTuning), z }, orientation: eulerToQuat(0, yaw, 0) }
const pad = padCentre(rover)

let solids: SolidWorld
beforeAll(async () => {
  solids = createMeshSolids(terrain, [], rockAssets, roverPlacement, await loadCollisionLibrary())
})
afterAll(() => solids.free())

const free = { pad, allowed: true, returning: true, low: false, pressed: false, stick: zeroStick, boost: false }
const near = (dx: number, dy: number, dz: number, more: Partial<FlightState> = {}) =>
  createFlightState({ airborne: true, rotorSpeed: 0.85, collective: 0.85, position: { x: pad.x + dx, y: pad.y + dy, z: pad.z + dz }, ...more })
const flying: AutoLand = { ...noAutoLand, active: true }

/** Flies it to a stop. `opensAt`: seconds until the pad is out. `drive`: Percy's speed, m/s, for the first two seconds. */
type LandRun = { config?: FlightConfig; opensAt?: number; drive?: number; seconds?: number; watch?: (state: FlightState) => void }
function land(state: FlightState, { config = calm, opensAt = 0, drive = 0, seconds = 40, watch }: LandRun = {}) {
  let auto = flying
  let body = rover
  solids.setRover(body.position, body.orientation)
  let t = 0
  for (; t < seconds && auto.active; t += flightFixedDt * 2) {
    if (drive > 0 && t < 2) {
      const metres = drive * flightFixedDt * 2
      body = { ...body, position: { ...body.position, x: body.position.x - Math.sin(yaw) * metres, z: body.position.z - Math.cos(yaw) * metres } }
      solids.setRover(body.position, body.orientation)
    }
    solids.setPadOpen(t >= opensAt)
    const centre = padCentre(body)
    auto = stepAutoLand(auto, { ...free, pad: centre, state })
    if (!auto.active) break
    const crossing = crossingHeight(state.position, centre, (from) => solids.surfaceUnder(from, 60, terrain)?.y ?? null)
    const input = autoLandInput(auto, { state, pad: centre, crossing, open: t >= opensAt, config })
    for (let i = 0; i < 2; i += 1) state = stepFlight(state, input, flightFixedDt, config, terrain, { query: () => [], solids })
    watch?.(state)
    if (state.crashed) break
  }
  const centre = padCentre(body)
  return { state, t, off: Math.hypot(state.position.x - centre.x, state.position.z - centre.z), onPad: onRoverPad(body, state.position) }
}

function expectLanded(run: ReturnType<typeof land>) {
  expect(run.state.crashed).toBe(false)
  expect(run.state.damage.brokenLegs).toEqual([])
  expect(run.onPad).toBe(true)
  expect(run.state.airborne).toBe(false)
  expect(run.state.rotorSpeed).toBe(0)
  expect(run.off).toBeLessThan(0.25)
  expect(run.state.touchdown.closing).toBeLessThan(1.5)
}

describe('the automatic landing', () => {
  it.each([
    ['from over the pad', near(0.5, 3, 0)],
    ['from in front, over the mast', near(Math.sin(yaw) * -7, 1, Math.cos(yaw) * -7)],
    ['from behind', near(Math.sin(yaw) * 7, 2, Math.cos(yaw) * 7, { yaw: 2.4 })],
    ['from low down beside Percy', near(5, -1.3, 0, { yaw: -1 })],
    ['from high up', near(2, 9, 2)],
    ['going past at speed', near(-6, 2, 3, { velocity: { x: 5, y: -1, z: 1 } })],
  ])('puts her down in the middle and stops the rotors, %s', (_, state) => {
    const run = land(state)
    expectLanded(run)
    expect(run.t).toBeLessThan(30)
  }, 30000)

  it('comes down once: from above it never sinks low and climbs back', () => {
    for (const [dx, dy, dz] of [[1.5, 3, 0], [5, 4, -4], [-2, 8, 1]]) {
      let lowest = Infinity
      let climbed = 0
      expectLanded(land(near(dx, dy, dz, { velocity: { x: 0, y: -0.5, z: 1 } }), {
        watch: (state) => {
          lowest = Math.min(lowest, state.position.y)
          climbed = Math.max(climbed, state.position.y - lowest)
        },
      }))
      expect(climbed).toBeLessThan(0.35)
    }
  }, 30000)

  it('waits above for the pad to open', () => {
    expectLanded(land(near(1, 2, 1), { opensAt: 12 }))
  }, 30000)

  it('follows Percy easing to a stop', () => {
    expectLanded(land(near(3, 2, -3), { drive: 0.5 }))
  }, 30000)

  it('leans against wind, and lands with a heavier load', () => {
    expectLanded(land(near(4, 2, 4), { config: { ...calm, windX: 6, windAccelX: 0.35, windAccelZ: -0.2 } }))
    expectLanded(land(near(4, 2, 4), { config: { ...calm, mass: 2.0, thrustToWeight: (calm.thrustToWeight * 1.8) / 2 } }))
  }, 30000)

  it('climbs over what is in the way', () => {
    const at = { ...pad, x: pad.x + 8 }
    expect(crossingHeight(at, pad, (from) => (from.x > pad.x + 3.5 && from.x < pad.x + 4.5 ? pad.y + 3 : pad.y - 2))).toBeGreaterThan(pad.y + 3.5)
    // Inside a hill: higher than where she looked from.
    expect(crossingHeight(at, pad, () => null)).toBeGreaterThan(pad.y + 2)
  })
})

describe('offering it', () => {
  it('comes up close to the pad and starts when pressed', () => {
    const offered = stepAutoLand(noAutoLand, { ...free, state: near(6, 1, 0) })
    expect(offered).toMatchObject({ offered: true, active: false })
    expect(stepAutoLand(offered, { ...free, state: near(6, 1, 0), pressed: true }).active).toBe(true)
  })

  it.each([
    ['far off', { state: near(16, 1, 0) }],
    ['parked', { state: near(0, 0, 0, { airborne: false }) }],
    ['under the pad', { state: near(0.5, -1, 0) }],
    ['going fast', { state: near(6, 1, 0, { velocity: { x: 12, y: 0, z: 0 } }) }],
    ['not allowed', { state: near(6, 1, 0), allowed: false }],
    ['taking off', { state: near(0, 5, 0), returning: false }],
    ['near the ground', { state: near(6, -1.8, 0), low: true }],
  ])('stays away %s, and a press does nothing', (_, more) => {
    expect(stepAutoLand(noAutoLand, { ...free, pressed: true, ...more })).toMatchObject({ offered: false, active: false })
  })

  it('gives her back when a control is moved, but not for one still held from before', () => {
    const held = { ...free, state: near(4, 2, 0), stick: { ...zeroStick, pitch: -1 } }
    let auto = stepAutoLand(flying, held)
    expect(auto.active).toBe(true)
    auto = stepAutoLand(auto, { ...held, stick: zeroStick })
    expect(auto.active).toBe(true)
    expect(stepAutoLand(auto, held).active).toBe(false)
    expect(stepAutoLand(auto, { ...held, stick: zeroStick, pressed: true }).active).toBe(false)
  })
})
