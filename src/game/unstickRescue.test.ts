import { describe, expect, it } from 'vitest'
import { roverPadTuning, roverTuning } from '../config/rover.ts'
import { terrainTuning } from '../config/tuning.ts'
import { unstickTuning } from '../config/unstick.ts'
import { createFlightState, flightFixedDt, stepFlight } from './flight.ts'
import { roverGap, roverPoseAt, yieldLimit, type SpawnPose } from './rover.ts'
import { onRoverPad, padCentre, yawOnPad } from './roverPad.ts'
import { terrainNormal } from './terrain.ts'
import { askRescue, createRescue, nearestFree } from './unstick.ts'
import { beside, boulder, config, getsAway, getsAwayInTheEnd, ground, idle, index, percyAt, play, power, putPercy, spawned, start, steepPlace, terrain, withRescueWorld, world } from '../test/unstick.ts'

withRescueWorld()

describe('getting her out', () => {
  it('frees her from under Percy, sunk in the ground, and from below it', () => {
    const pose = percyAt(60)
    const under = beside(pose, 0.3, 0.4)
    const open = beside(pose, 6, 0)
    for (const at of [under, open]) {
      for (const depth of [0, 0.15, 0.3, 0.6, 5]) {
        if (at === open && depth === 0) continue
        const state = createFlightState({ position: { ...at, y: ground(at.x, at.z) - depth } })
        const run = play(start(state), idle, 3)
        expect(run.moved, `depth ${depth}`).toEqual(['sunk'])
        expect(run.state.crashed).toBe(false)
        expect(run.state.position.y).toBeGreaterThan(ground(run.state.position.x, run.state.position.z) - 0.05)
        expect(getsAway(run)).toBe(true)
      }
    }
  })

  it('moves her off a slope too steep to lift off from, once full power has not', () => {
    const at = steepPlace(38)
    const up = terrainNormal(at.x, at.z, terrainTuning)
    const state = createFlightState({ position: { ...at, y: ground(at.x, at.z) + 0.05 }, pitch: Math.atan2(up.z, up.y), roll: Math.asin(-up.x) })
    const rested = play(start(state), idle, 2)
    expect(rested.moved).toEqual([])
    const old = play(rested, power, 6, false, false)
    expect(old.state.airborne).toBe(false)
    const run = play(rested, power, 6)
    expect(run.moved).toEqual(['pinned'])
    expect(getsAway(run)).toBe(true)
  })

  it('rights her when she has come down tipped against something and cannot settle', () => {
    // On a straight: how she catches depends on just how Percy stands.
    percyAt(50)
    const top = padCentre(world.rover)
    const state = createFlightState({ airborne: true, position: { x: top.x, y: top.y - 0.1, z: top.z + 0.6 }, velocity: { x: 0, y: -0.3, z: 0 } })
    // On the edge of the RTG: two feet down, for ever, so no charge, no sleep and no save.
    const rotorsOff = { ...idle, collective: -1 }
    const old = play(start(state), rotorsOff, 10, false, false)
    expect(old.state.airborne).toBe(true)
    expect(old.state.crashed).toBe(false)
    const run = play(start(state), rotorsOff, 8)
    expect(run.moved).toEqual(['tipped'])
    expect(run.state.airborne).toBe(false)
    expect(getsAway(run)).toBe(true)
  })

  it('lifts her onto the pad when it opens over her on the deck, instead of closing on her', () => {
    percyAt(60)
    const top = padCentre(world.rover)
    const landed = play(start(createFlightState({ airborne: true, position: { ...top, y: top.y - 0.1 }, velocity: { x: 0, y: -0.3, z: 0 } })), idle, 2)
    const run = play(landed, idle, 3, true)
    expect(run.moved).toEqual(['under-pad'])
    expect(run.state.crashed).toBe(false)
    expect(onRoverPad(world.rover, run.state.position)).toBe(true)
    const heading = yawOnPad(world.rover, run.state.yaw)
    expect(Math.abs(heading - yawOnPad(world.rover, landed.state.yaw))).toBeLessThan(0.1)
  })

  it('on request moves her a little way, each time somewhere new, and never far or from the air', () => {
    const pose = percyAt(60)
    const at = beside(pose, 8, 0)
    let run = start(createFlightState({ position: { ...at, y: ground(at.x, at.z) } }))
    const places: { x: number; z: number }[] = []
    for (let i = 0; i < 12; i += 1) {
      const asked = askRescue(run.rescue, run.state, world)
      expect(asked.ok).toBe(true)
      run = play({ ...run, rescue: asked.rescue }, idle, 1.5)
      expect(Math.hypot(run.state.position.x - at.x, run.state.position.z - at.z)).toBeLessThan(unstickTuning.nearRadius + 1)
      expect(Math.hypot(run.state.position.x - at.x, run.state.position.z - at.z)).toBeGreaterThan(1)
      places.push(run.state.position)
    }
    expect(Math.hypot(places[0].x - places[1].x, places[0].z - places[1].z)).toBeGreaterThan(0.5)
    expect(getsAway(run)).toBe(true)
    const flying = createFlightState({ airborne: true, position: { ...at, y: ground(at.x, at.z) + 5 } })
    expect(askRescue(createRescue(), flying, world).ok).toBe(false)
  })

  it('goes beside Percy only when there is nothing in reach', () => {
    const pose = percyAt(60)
    const nowhere = nearestFree({ x: Number.NaN, z: 0 }, 0, world)
    expect(nowhere.how).toBe('percy')
    expect(Math.hypot(nowhere.position.x - pose.x, nowhere.position.z - pose.z)).toBeLessThan(6)
  })

  it('leaves ordinary landings, waits and takeoffs alone', () => {
    percyAt(60)
    const rock = boulder()
    let settled = 0
    for (const at of [{ x: 40, z: 40 }, { x: 0, z: 0 }, { x: rock.x, z: rock.z }, { x: rock.x + 0.9, z: rock.z }]) {
      const y = Math.max(ground(at.x, at.z), world.solids.surfaceUnder({ ...at, y: ground(at.x, at.z) + 3.4 }, 8, terrain)?.y ?? 0)
      let run = start(createFlightState({ airborne: true, position: { ...at, y: y + 0.4 }, velocity: { x: 0, y: -0.3, z: 0 } }))
      run = play(run, idle, 4)
      // Come to rest across the edge of a rock she never settles, and does need help.
      if (run.state.crashed || run.moved.includes('tipped')) continue
      settled += 1
      run = play(run, power, 5)
      expect(run.moved).toEqual([])
    }
    expect(settled).toBeGreaterThan(1)
  })
})

describe('Percy and Ginny on the ground', () => {
  /** A turn sharp enough to swing its corners: the metres along the route of a bend's middle. */
  function bend(): number {
    let best = 0
    let most = 0
    for (let s = 20; s < 900; s += 1) {
      const turn = Math.abs(Math.sin(roverPoseAt(s + 3).yaw - roverPoseAt(s - 3).yaw))
      if (turn > most) {
        most = turn
        best = s
      }
    }
    return best
  }

  it('never turns or drives any part of itself into her, from any side', () => {
    const corner = bend()
    let held = 0
    for (const from of [corner - 5, corner - 2, corner, 200]) {
      for (let side = -3; side <= 3; side += 0.5) {
        for (let along = -4; along <= 6; along += 0.5) {
          const craft = { ...beside(roverPoseAt(from), side, -along), agl: 0, grounded: true }
          const before = roverGap(roverPoseAt(from), craft.x, craft.z)
          let s = from
          for (let step = 0; step < 100; step += 1) {
            const limit = yieldLimit({ distance: s, stop: 0 }, craft)
            s = Math.max(s, Math.min(s + 0.1, limit))
            const gap = roverGap(roverPoseAt(s), craft.x, craft.z)
            expect(gap, `from ${from} side ${side} along ${along}`).toBeGreaterThan(Math.min(before, 0.7) - 0.05)
          }
          if (s < from + 9) held += 1
        }
      }
    }
    expect(held).toBeGreaterThan(20)
  })

  it('stays put with her under it or on its deck, and looks far enough ahead in a sleep', () => {
    const rover = { distance: 60, stop: 0 }
    const pose = roverPoseAt(60)
    expect(yieldLimit(rover, { x: pose.x, z: pose.z, agl: 0 })).toBe(60)
    expect(yieldLimit(rover, { x: pose.x, z: pose.z, agl: 1.5, grounded: true })).toBe(60)
    const far = roverPoseAt(60 + 60)
    const craft = { x: far.x, z: far.z, agl: 0, grounded: true }
    expect(yieldLimit(rover, craft)).toBe(Infinity)
    expect(yieldLimit(rover, craft, undefined, roverTuning, 100)).toBeCloseTo(120 - roverTuning.yieldGap, 0)
  })

  it('leaves her able to take off after any landing or shove round a moving Percy', () => {
    let seed = 20261224
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const corner = bend()
    let landings = 0
    for (let round = 0; round < 40; round += 1) {
      let distance = round % 2 === 0 ? corner - 4 + random() * 4 : 60 + random() * 300
      const pose = roverPoseAt(distance)
      const padOut = random() < 0.5
      percyAt(distance, padOut)
      const at = beside(pose, (random() - 0.5) * 7, (random() - 0.5) * 8)
      const over = world.solids.surfaceUnder({ ...at, y: ground(at.x, at.z) + 3.4 }, 8, terrain)
      // Some are put down gently wherever they are, some start pushed into whatever is there.
      const shoved = random() < 0.3
      const y = shoved ? ground(at.x, at.z) - random() * 0.4 : (over?.y ?? ground(at.x, at.z)) + 0.1
      let run = start(createFlightState({ airborne: !shoved, position: { ...at, y }, velocity: { x: 0, y: shoved ? 0 : -0.4, z: 0 }, yaw: random() * 6 }))
      let saved: SpawnPose = { ...at, yaw: 0 }
      for (let t = 0; t < 5; t += 0.1) {
        const { position, airborne } = run.state
        const onPad = !airborne && onRoverPad(world.rover, position)
        const craft = { x: position.x, z: position.z, agl: position.y - ground(position.x, position.z), grounded: !airborne }
        // Faster than Percy ever drives.
        const limit = run.rescue.move ? distance : onPad ? Infinity : yieldLimit({ distance, stop: 0 }, craft)
        distance = Math.max(distance, Math.min(distance + 0.25, limit))
        putPercy(roverPoseAt(distance))
        run = play(run, idle, 0.1, padOut)
        if (!run.state.airborne) {
          landings += 1
          saved = { x: run.state.position.x, y: run.state.position.y, z: run.state.position.z, yaw: run.state.yaw }
          if (onPad) saved.padYaw = yawOnPad(world.rover, run.state.yaw)
        }
      }
      // A wreck starts again from the last spot she was parked on, with Percy where it is now.
      if (run.state.crashed) run = spawned(saved).run
      expect(getsAwayInTheEnd(run), `round ${round}`).toBe(true)
    }
    expect(landings).toBeGreaterThan(400)
  })

  it('has the pad clear of her when it opens beside her', () => {
    expect(roverTuning.footprint.back).toBeGreaterThan(roverPadTuning.z + roverPadTuning.radius)
    expect(roverTuning.footprint.side).toBeGreaterThan(Math.abs(roverPadTuning.x) + roverPadTuning.radius)
  })
})

describe('numbers that are not numbers, and falls', () => {
  it('never lets one into her state or the physics', () => {
    percyAt(60)
    const at = { x: 40, y: ground(40, 40) + 6, z: 40 }
    let state = createFlightState({ airborne: true, position: at, collective: 0.9, rotorSpeed: 0.9 })
    state = stepFlight(state, idle, flightFixedDt, { ...config, windAccelX: Number.NaN }, terrain, index)
    state = stepFlight(state, { ...idle, pitch: Number.NaN }, flightFixedDt, config, terrain, index)
    state = stepFlight(state, { ...power, collective: Number.NaN }, flightFixedDt, config, terrain, index)
    expect(state.position.y).toBeCloseTo(at.y, 3)
    expect(state.position.x).toBeCloseTo(at.x, 3)
    const after = play(start(state), power, 2)
    expect(after.state.position.y).toBeGreaterThan(at.y - 1)
    expect(Number.isFinite(after.state.position.x)).toBe(true)
  })

  it('does not fall through the ground at any speed', () => {
    for (const speed of [15, 40, 90, 200]) {
      const at = { x: 40, y: ground(40, 40) + 20, z: 40 }
      const run = play(start(createFlightState({ airborne: true, position: at, velocity: { x: speed / 4, y: -speed, z: 0 } })), idle, 2)
      expect(run.state.position.y, `${speed}`).toBeGreaterThan(ground(run.state.position.x, run.state.position.z) - 0.6)
    }
  })
})
