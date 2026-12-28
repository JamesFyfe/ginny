import { describe, expect, it } from 'vitest'
import { roverPadTuning } from '../config/rover.ts'
import { flightTuning, roverPlacement, terrainTuning } from '../config/tuning.ts'
import { createFlightState, flightFixedDt, stepFlight, zeroFlightInput, type FlightState } from './flight.ts'
import { createMeshSolids, loadCollisionLibrary } from './physics.ts'
import { eulerToQuat, quatToEuler } from './quat.ts'
import { rockAssets } from '../config/rocks.ts'
import { carryWithRover, fromRoverFrame, onRoverPad, overRoverPad, padCentre, padDistance, padSeat, yawOnPad, type RoverBody } from './roverPad.ts'
import { roverPoseAt, spawnStart, yieldLimit } from './rover.ts'
import { createTerrain, terrainHeight } from './terrain.ts'

const terrain = createTerrain(terrainTuning)
const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }

function body(x: number, z: number, yaw: number, y = terrainHeight(x, z, terrainTuning)): RoverBody {
  return { position: { x, y, z }, orientation: eulerToQuat(0, yaw, 0) }
}

describe("Percy's deck pad, as geometry", () => {
  const rover = body(10, -4, 0.7, 2)

  it('knows when a point sits on the pad, and not beside or under it', () => {
    const top = padCentre(rover)
    expect(onRoverPad(rover, top)).toBe(true)
    // Round: inside the radius at the side, outside it toward a corner of the old square plate.
    const side = fromRoverFrame(rover, { x: roverPadTuning.radius, y: roverPadTuning.y, z: roverPadTuning.z })
    const corner = fromRoverFrame(rover, { x: roverPadTuning.radius, y: roverPadTuning.y, z: roverPadTuning.z + roverPadTuning.radius })
    expect(onRoverPad(rover, side)).toBe(true)
    expect(onRoverPad(rover, corner)).toBe(false)
    expect(overRoverPad(rover, { ...top, y: top.y + 0.25 })).toBe(true)
    expect(onRoverPad(rover, { ...top, y: top.y + 0.25 })).toBe(false)
    expect(onRoverPad(rover, { ...top, y: top.y - 0.5 })).toBe(false)
    expect(onRoverPad(rover, { ...top, y: top.y + 0.5 })).toBe(false)
    expect(onRoverPad(rover, { x: 10, y: 2, z: -4 + 3 })).toBe(false)
  })

  it('measures deploy distance from the pad centre in 3D, altitude included', () => {
    const top = padCentre(rover)
    expect(padDistance(rover, top)).toBeCloseTo(0, 6)
    expect(padDistance(rover, { ...top, x: top.x + 3 })).toBeCloseTo(3, 6)
    expect(padDistance(rover, { ...top, y: top.y + 4 })).toBeCloseTo(4, 6)
    expect(padDistance(rover, { x: top.x + 3, y: top.y + 4, z: top.z })).toBeCloseTo(5, 6)
  })

  it('carries a body rigidly as the rover moves and turns, and seats her by her heading on it', () => {
    const seat = padSeat(rover, 0.4)
    expect(yawOnPad(rover, quatToEuler(seat.orientation).yaw)).toBeCloseTo(0.4, 6)
    const later = body(13, -6, 1.2, 2.3)
    const moved = carryWithRover(seat, rover, later)
    expect(onRoverPad(later, moved.position)).toBe(true)
    expect(yawOnPad(later, quatToEuler(moved.orientation).yaw)).toBeCloseTo(0.4, 6)
  })

  it('puts a spot saved on the pad back on the pad wherever Percy is, and a new game on the ground beside it', () => {
    const height = () => 0
    expect(onRoverPad(rover, spawnStart({ x: 0, z: 0, yaw: 0, padYaw: 0.2 }, height, rover).position)).toBe(true)
    expect(onRoverPad(rover, spawnStart(null, height, rover).position)).toBe(false)
    expect(spawnStart(null, height, rover).position).toEqual({ x: 0, y: 0, z: 0 })
    // A spot on the ground stays on the ground.
    expect(spawnStart({ x: 40, z: -12, yaw: 1.2 }, height, rover).position).toEqual({ x: 40, y: 0, z: -12 })
  })

  it('never yields to Ginny riding on it', () => {
    const rover = { distance: 30, stop: 0 }
    const pose = roverPoseAt(30)
    expect(yieldLimit(rover, { x: pose.x, z: pose.z, agl: 1.9 })).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('landing on the pad and riding it', () => {
  async function world() {
    const library = await loadCollisionLibrary()
    const solids = createMeshSolids(terrain, [], rockAssets, roverPlacement, library)
    return { query: () => [], solids }
  }

  function step(state: FlightState, index: Awaited<ReturnType<typeof world>>, input = zeroFlightInput()) {
    return stepFlight(state, input, flightFixedDt, config, terrain, index)
  }

  it('lands on it, rides as Percy drives and turns, and lifts off again', async () => {
    const index = await world()
    let rover = body(roverPlacement.x, roverPlacement.z, roverPlacement.yaw)
    index.solids.setRover(rover.position, rover.orientation)
    const top = padCentre(rover)
    let state = createFlightState({
      airborne: true,
      position: { ...top, y: top.y + 0.25 },
      yaw: roverPlacement.yaw,
      velocity: { x: 0, y: -0.3, z: 0 },
    })
    for (let i = 0; i < Math.round(3 / flightFixedDt); i += 1) state = step(state, index)
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
    expect(onRoverPad(rover, state.position)).toBe(true)
    const headingOnPad = yawOnPad(rover, state.yaw)

    // Percy drives about 6 m and turns half a radian, a little each frame.
    for (let frame = 0; frame < 240; frame += 1) {
      const yaw = roverPlacement.yaw + (0.5 * frame) / 240
      const x = rover.position.x - Math.sin(yaw) * 0.025
      const z = rover.position.z - Math.cos(yaw) * 0.025
      rover = body(x, z, yaw)
      index.solids.setRover(rover.position, rover.orientation)
      state = step(state, index)
      state = step(state, index)
    }
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
    expect(onRoverPad(rover, state.position)).toBe(true)
    expect(yawOnPad(rover, state.yaw)).toBeCloseTo(headingOnPad, 2)

    // Full power: off she goes, clear of the mast.
    const up = { ...zeroFlightInput(), collective: 1 }
    for (let i = 0; i < Math.round(5 / flightFixedDt); i += 1) state = step(state, index, up)
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(true)
    expect(state.position.y).toBeGreaterThan(padCentre(rover).y + 1)
    index.solids.free()
  }, 30000)

  it.each([1, 2, 4])("takes Percy's speed with her when she lifts off on the move, at %i steps a frame", async (steps) => {
    const index = await world()
    const { yaw } = roverPlacement
    const nose = { x: -Math.sin(yaw), z: -Math.cos(yaw) }
    // Level ground for Percy, so only the drive moves the pad.
    const height = terrainHeight(roverPlacement.x, roverPlacement.z, terrainTuning) + 1
    const speed = 1.5
    let rover = body(roverPlacement.x, roverPlacement.z, yaw, height)
    index.solids.setRover(rover.position, rover.orientation)
    let state = createFlightState({ position: padCentre(rover), yaw })
    const forward = () => state.velocity.x * nose.x + state.velocity.z * nose.z
    const frame = (collective: number) => {
      const metres = speed * steps * flightFixedDt
      rover = body(rover.position.x + nose.x * metres, rover.position.z + nose.z * metres, yaw, height)
      index.solids.setRover(rover.position, rover.orientation)
      for (let i = 0; i < steps; i += 1) state = step(state, index, { ...zeroFlightInput(), collective })
    }
    for (let t = 0; t < 1; t += steps * flightFixedDt) frame(0)
    expect(state.airborne).toBe(false)
    expect(forward()).toBeCloseTo(0, 6)

    let liftoff: number | null = null
    let t = 0
    while (state.position.y < padCentre(rover).y + 1 && t < 8) {
      frame(1)
      t += steps * flightFixedDt
      if (state.airborne) liftoff ??= forward()
    }
    expect(state.crashed).toBe(false)
    expect(liftoff).toBeCloseTo(speed, 1)
    // A metre up she is still over the pad, going along with Percy.
    expect(forward()).toBeGreaterThan(speed * 0.7)
    expect(forward()).toBeLessThan(speed * 1.05)
    const pad = padCentre(rover)
    expect(Math.hypot(state.position.x - pad.x, state.position.z - pad.z)).toBeLessThan(0.5)

    // Back down on it while Percy drives on: it is still a gentle landing.
    state = { ...state, position: { ...pad, y: pad.y + 0.25 }, velocity: { x: nose.x * speed, y: -0.3, z: nose.z * speed }, collective: 0, rotorSpeed: 0 }
    for (let s = 0; s < 3; s += steps * flightFixedDt) frame(0)
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
    expect(state.touchdown.slide).toBeLessThan(0.2)
    expect(onRoverPad(rover, state.position)).toBe(true)
    index.solids.free()
  }, 30000)

  it('judges a hard landing on it like any other', async () => {
    const index = await world()
    const rover = body(roverPlacement.x, roverPlacement.z, roverPlacement.yaw)
    index.solids.setRover(rover.position, rover.orientation)
    const top = padCentre(rover)
    let state = createFlightState({ airborne: true, position: { ...top, y: top.y + 0.3 }, velocity: { x: 0, y: -6, z: 0 } })
    for (let i = 0; i < Math.round(1 / flightFixedDt); i += 1) state = step(state, index)
    expect(state.crashed || state.damage.brokenLegs.length > 0).toBe(true)
    index.solids.free()
  }, 30000)

  it('has a pad big enough for her feet with room to spare', () => {
    expect(roverPadTuning.radius * 2).toBeGreaterThan(0.58 + 0.8)
  })

  it('is not there to land on while folded away', async () => {
    const index = await world()
    const rover = body(roverPlacement.x, roverPlacement.z, roverPlacement.yaw)
    index.solids.setRover(rover.position, rover.orientation)
    index.solids.setPadOpen(false)
    const top = padCentre(rover)
    let state = createFlightState({ airborne: true, position: { ...top, y: top.y + 0.25 }, velocity: { x: 0, y: -0.3, z: 0 } })
    for (let i = 0; i < Math.round(2 / flightFixedDt); i += 1) state = step(state, index)
    expect(onRoverPad(rover, state.position)).toBe(false)
    expect(state.position.y).toBeLessThan(top.y - 0.15)
    index.solids.free()
  }, 30000)
})
