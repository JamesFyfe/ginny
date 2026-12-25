import { describe, expect, it } from 'vitest'
import { mapLayout, plan } from '../config/map.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createFlightState } from './flight.ts'
import { roverGap, spawnStart } from './rover.ts'
import { onRoverPad, padCentre } from './roverPad.ts'
import { surfaceHeight } from './terrain.ts'
import { createRescue, rescueSpawn, stepRescue } from './unstick.ts'
import { beside, boulder, getsAway, ground, idle, percyAt, play, power, spawned, start, terrain, withRescueWorld, world } from '../test/unstick.ts'

withRescueWorld()

describe('where a restart puts her', () => {
  it('is never under, in or against Percy, wherever it has stopped since', () => {
    const pose = percyAt(60)
    for (let x = -2; x <= 2; x += 1) {
      for (let z = -2.4; z <= 2.4; z += 1.2) {
        const { spot, run } = spawned({ ...beside(pose, x, z), yaw: 1 })
        expect(roverGap(pose, spot.position.x, spot.position.z), `${x}, ${z}`).toBeGreaterThan(0.6)
        expect(Math.hypot(spot.position.x - pose.x, spot.position.z - pose.z)).toBeLessThan(5)
        expect(getsAway(run), `${x}, ${z}`).toBe(true)
      }
    }
  })

  it('breaks the loop the player was in: landed on the folded deck, restarted under Percy, crashed, restarted under Percy', () => {
    const pose = percyAt(60)
    const top = padCentre(world.rover)
    const landed = play(start(createFlightState({ airborne: true, position: { ...top, y: top.y - 0.1 }, velocity: { x: 0, y: -0.3, z: 0 } })), idle, 3)
    expect(landed.state.airborne).toBe(false)
    expect(landed.state.crashed).toBe(false)
    expect(onRoverPad(world.rover, landed.state.position)).toBe(false)
    const saved = { x: landed.state.position.x, z: landed.state.position.z, yaw: landed.state.yaw }
    // As it was: her feet in the ground, and full power wrecks her on Percy's underside.
    const old = spawnStart(saved, ground)
    const stuck = play(play(start(createFlightState(old)), idle, 1, false, false), power, 6, false, false)
    expect(stuck.state.crashed).toBe(true)
    for (const spawn of [saved, { ...saved, y: landed.state.position.y }]) {
      const { spot, run } = spawned(spawn)
      expect(spot.how).toBe('near')
      expect(roverGap(pose, spot.position.x, spot.position.z)).toBeGreaterThan(0.6)
      expect(getsAway(run)).toBe(true)
    }
  })

  it('keeps a good spot exactly, on the ground, on the pad and on a new game', () => {
    const pose = percyAt(0, true)
    const fresh = spawned(null)
    expect(fresh.spot.how).toBe('kept')
    expect(fresh.spot.position.x).toBe(0)
    const near = beside(pose, 3, 1)
    const { spot } = spawned({ ...near, yaw: 0.7 })
    expect(spot).toMatchObject({ how: 'kept', yaw: 0.7 })
    expect(spot.position.x).toBeCloseTo(near.x, 6)
    const pad = spawned({ x: 900, z: 900, yaw: 0, padYaw: 0.3 })
    expect(pad.spot.how).toBe('pad')
    expect(onRoverPad(world.rover, pad.spot.position)).toBe(true)
  })

  it('puts her back on top of a rock she stood on, or beside it, never inside it', () => {
    const rock = boulder()
    // From a save with no height, and with one that is right or badly wrong.
    for (const y of [undefined, ground(rock.x, rock.z) + 0.3, 900, -900]) {
      const { run } = spawned({ x: rock.x, z: rock.z, yaw: 0, y })
      const rested = play(run, idle, 1.5)
      expect(rested.moved).toEqual([])
      expect(world.solids.embedded(rested.state, terrain)).toBe(false)
      expect(getsAway(rested), `y ${y}`).toBe(true)
    }
  })

  it('knows the plain over the lava tube from the floor of it', () => {
    const mid = plan([2785, 1074])
    const top = surfaceHeight(mid.x, mid.z, terrainTuning)
    const floor = ground(mid.x, mid.z)
    expect(top).toBeGreaterThan(floor + 5)
    const above = spawned({ x: mid.x, z: mid.z, yaw: 0, y: top })
    expect(Math.abs(above.spot.position.y - top)).toBeLessThan(2)
    expect(getsAway(above.run)).toBe(true)
    const below = spawned({ x: mid.x, z: mid.z, yaw: 0, y: floor })
    expect(Math.abs(below.spot.position.y - floor)).toBeLessThan(2)
    expect(getsAway(below.run)).toBe(true)
    // In the rock between the two, and all along the tube: always somewhere open.
    for (const at of mapLayout.tube.points.slice(1, 4)) {
      const p = plan(at)
      const inRock = { x: p.x + 11, z: p.z + 3, yaw: 0, y: (surfaceHeight(p.x, p.z, terrainTuning) + ground(p.x, p.z)) / 2 }
      const { spot, run } = spawned(inRock)
      expect(world.solids.underground({ ...spot.position, y: spot.position.y + 0.2 }, terrain)).toBe(false)
      expect(getsAway(run)).toBe(true)
    }
  })

  it('heals saves with nonsense in them, or off the map', () => {
    percyAt(60)
    for (const bad of [{ x: Number.NaN, z: 0, yaw: 0 }, { x: 1e7, z: 0, yaw: 0 }, { x: 5, z: 5, yaw: 0, padYaw: Number.NaN }]) {
      const { spot, run } = spawned(bad)
      expect(Object.values(spot.position).every(Number.isFinite)).toBe(true)
      expect(getsAway(run)).toBe(true)
    }
  })

  it('does not give her the same place twice when she could not leave it', () => {
    const pose = percyAt(60)
    const spawn = { ...beside(pose, 4, 0), yaw: 0 }
    const first = rescueSpawn(createRescue(), spawn, world)
    expect(first.spot.how).toBe('kept')
    // Just restarting, without having tried to leave, changes nothing.
    expect(rescueSpawn(first.rescue, spawn, world).spot.position).toEqual(first.spot.position)
    const crashed = stepRescue(first.rescue, createFlightState({ position: first.spot.position, crashed: true }), { dt: 0.1, power: 1, padOut: false }, world)
    const second = rescueSpawn(crashed.rescue, spawn, world)
    expect(Math.hypot(second.spot.position.x - spawn.x, second.spot.position.z - spawn.z)).toBeGreaterThan(1)
    // Once she has flown, the next crash is an ordinary one.
    const flown = createFlightState({ airborne: true, position: { ...first.spot.position, y: first.spot.position.y + 3 } })
    expect(stepRescue(crashed.rescue, flown, { dt: 0.1, power: 1, padOut: false }, world).rescue.from).toBeNull()
  })
})
