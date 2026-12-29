import { describe, expect, it } from 'vitest'
import { Euler, Quaternion } from 'three'
import { mapLayout } from '../config/map.ts'
import { rockAssets, rockPatch } from '../config/rocks.ts'
import { flightTuning, roverPlacement, spawnKeepOuts, terrainTuning } from '../config/tuning.ts'
import { createFlightState, flightFixedDt, simulateFlight, stepFlight, zeroFlightInput } from './flight.ts'
import { createWorldObstacles, indexObstacles } from './obstacles.ts'
import { createMeshSolids, createPrimitiveSolids, loadCollisionLibrary, rockCellSize, type SolidWorld } from './physics.ts'
import { rockField, rocksInRect } from './rockChunks.ts'
import { eulerXYZToQuat } from './quat.ts'
import { rockHeightRatio } from './rocks.ts'
import { createTerrain, terrainHeight } from './terrain.ts'
import type { Vec3 } from './vec.ts'

const terrain = createTerrain(terrainTuning)

describe('rigid surfaces', () => {
  it('uses the same XYZ rotation as the rock meshes', () => {
    const tilt = 0.17
    const yaw = 1.2
    const roll = -0.4
    const expected = new Quaternion().setFromEuler(new Euler(tilt, yaw, roll, 'XYZ'))
    const quat = eulerXYZToQuat(tilt, yaw, roll)
    expect(quat.x).toBeCloseTo(expected.x, 6)
    expect(quat.y).toBeCloseTo(expected.y, 6)
    expect(quat.z).toBeCloseTo(expected.z, 6)
    expect(quat.w).toBeCloseTo(expected.w, 6)
  })

  it('reads the terrain height under each foot', () => {
    const solids = createPrimitiveSolids([])
    const state = createFlightState({ position: { x: 2, y: 3, z: -1 } })
    for (const gap of solids.footGaps(state, terrain)) expect(gap).toBeCloseTo(3, 2)
    const site = { x: 36, z: -18 }
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    const sloped = createFlightState({ position: { x: site.x, y: ground + 2, z: site.z } })
    for (const gap of solids.footGaps(sloped, terrain)) expect(gap).toBeCloseTo(2, 1)
    solids.free()
  })

  it('reads height above a crater floor that sits below the world datum', () => {
    const solids = createPrimitiveSolids([])
    const site = { x: -1415, z: -515 }
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    expect(ground).toBeLessThan(-20)
    const state = createFlightState({ position: { x: site.x, y: ground + 5, z: site.z } })
    for (const gap of solids.footGaps(state, terrain)) expect(gap).toBeCloseTo(5, 0)
    expect(solids.clearance(state, terrain)).toBeGreaterThan(4)
    solids.free()
  })

  it('does not treat crater air below the datum as ground contact', () => {
    const solids = createPrimitiveSolids([])
    const site = { x: -1415, z: -515 }
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    const hover = Math.sqrt(1 / flightTuning.thrustToWeight)
    let state = createFlightState({
      airborne: true,
      collective: hover,
      rotorSpeed: hover,
      position: { x: site.x, y: ground + 8, z: site.z },
    })
    const world = { query: () => [], solids }
    const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    for (let step = 0; step < Math.round(0.6 / flightFixedDt); step += 1) {
      state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, collective: -1, controlMode: 'assisted' }, flightFixedDt, config, terrain, world)
    }
    expect(state.collective).toBeGreaterThan(0.3)
    expect(state.rotorSpeed).toBeGreaterThan(0.3)
    expect(state.airborne).toBe(true)
    solids.free()
  })

  it('finds the ground kilometres from the pad', () => {
    const solids = createPrimitiveSolids([])
    for (const site of [
      { x: -640, z: -910 },
      { x: 480, z: -1500 },
      { x: -1500, z: -1800 },
    ]) {
      const ground = terrainHeight(site.x, site.z, terrainTuning)
      const state = createFlightState({ position: { x: site.x, y: ground + 3, z: site.z } })
      for (const gap of solids.footGaps(state, terrain)) expect(gap).toBeCloseTo(3, 0)
    }
    solids.free()
  })

  it('lands and rests on far ground instead of falling through', () => {
    const solids = createPrimitiveSolids([])
    const site = { x: -720, z: -1180 }
    const ground = terrainHeight(site.x, site.z, terrainTuning)
    let state = createFlightState({
      airborne: true,
      position: { x: site.x, y: ground + 0.32, z: site.z },
      velocity: { x: 0, y: -0.2, z: 0 },
    })
    const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    const world = { query: () => [], solids }
    for (let step = 0; step < Math.round(3 / flightFixedDt); step += 1) {
      state = stepFlight(state, zeroFlightInput(), flightFixedDt, config, terrain, world)
    }
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
    expect(state.position.y).toBeGreaterThan(ground - 0.3)
    for (const gap of solids.footGaps(state, terrain)) expect(Math.abs(gap)).toBeLessThan(0.06)
    solids.free()
  })

  it('plants two feet on a rock and two on the ground', () => {
    const rock = indexObstacles([
      {
        kind: 'box',
        surface: 'rock',
        solid: true,
        cx: 0.55,
        cy: 0.08,
        cz: 0,
        hx: 0.5,
        hy: 0.08,
        hz: 0.7,
        yaw: 0,
      },
    ])
    const landed = simulateFlight(
      createFlightState({
        airborne: true,
        position: { x: 0, y: 0.32, z: 0 },
        velocity: { x: 0, y: -0.2, z: 0 },
      }),
      zeroFlightInput(),
      2.5,
      { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 },
      terrain,
      rock,
    )
    expect(landed.crashed).toBe(false)
    expect(landed.airborne).toBe(false)
    const gaps = rock.solids?.footGaps(landed, terrain) ?? []
    expect(gaps).toHaveLength(4)
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(-0.02)
      expect(gap).toBeLessThan(0.03)
    }
    expect(Math.abs(landed.roll)).toBeGreaterThan(0.12)
    rock.solids?.free()
  })
})

describe('mesh colliders', () => {
  it('keeps feet on a real rock and leaves the air beside the rover empty', async () => {
    const library = await loadCollisionLibrary()
    const slab = rockAssets.findIndex((asset) => asset.file === 'models/rocks/slab_wide.glb')
    expect(slab).toBeGreaterThanOrEqual(0)
    const asset = rockAssets[slab]
    const scale = 1
    const sink = asset.radius * scale * rockHeightRatio.slab * 0.2
    const world = createMeshSolids(
      terrain,
      [
        {
          asset: slab,
          x: 0.48,
          z: 0,
          yaw: Math.PI / 2,
          tilt: 0.02,
          roll: -0.01,
          scale,
          sink,
        },
      ],
      rockAssets,
      roverPlacement,
      library,
    )
    const surface = (x: number, z: number) => {
      for (let y = 1.2; y >= 0; y -= 0.01) {
        if (world.signedDistance({ x, y, z }) < 0.02) return y
      }
      return 0
    }
    const top = Math.max(surface(0.29, 0.29), surface(0.29, -0.29))
    let state = createFlightState({
      airborne: true,
      position: { x: 0, y: top + 0.16, z: 0 },
      velocity: { x: 0, y: -0.2, z: 0 },
    })
    const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    const steps = Math.round(2.5 / flightFixedDt)
    for (let index = 0; index < steps; index += 1) {
      state = stepFlight(state, zeroFlightInput(), flightFixedDt, config, terrain, {
        query: () => [],
        solids: world,
      })
    }
    expect(state.crashed).toBe(false)
    expect(state.airborne).toBe(false)
    const gaps = world.footGaps(state, terrain)
    expect(gaps, `y ${state.position.y.toFixed(3)} roll ${state.roll.toFixed(3)}`).toHaveLength(4)
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(-0.025)
      expect(gap).toBeLessThan(0.03)
    }
    expect(Math.abs(state.roll)).toBeGreaterThan(0.08)

    const roverGround = terrainHeight(roverPlacement.x, roverPlacement.z, terrainTuning)
    const samples: Vec3[] = []
    for (let x = -1.3; x <= 1.3; x += 0.35) {
      for (let z = -1.4; z <= 1.4; z += 0.35) {
        samples.push({
          x: roverPlacement.x + x,
          y: roverGround + 1.7,
          z: roverPlacement.z + z,
        })
      }
    }
    const outside = samples.filter((point) => world.signedDistance(point) > 0.08)
    expect(outside.length).toBeGreaterThan(8)
    world.free()
  }, 30000)
})

describe('streamed rock colliders', () => {
  const wideArea = mapLayout.bounds
  const site = { x: -720, z: -1180 }

  /** The rock with the most height above the ground near the site. */
  function tallRock() {
    const field = rockField(terrainTuning, rockAssets, spawnKeepOuts, wideArea)
    const rocks = rocksInRect(field, { minX: site.x - 60, maxX: site.x + 60, minZ: site.z - 60, maxZ: site.z + 60 })
    let best = rocks[0]
    let bestTop = -Infinity
    for (const rock of rocks) {
      const asset = rockAssets[rock.asset]
      if (asset.role !== 'stone' && asset.role !== 'boulder' && asset.role !== 'cobble') continue
      const top = asset.radius * rock.scale * rockHeightRatio[asset.role] - rock.sink
      if (top > bestTop) {
        best = rock
        bestTop = top
      }
    }
    return { rock: best, top: bestTop }
  }

  function surfaceAbove(solids: SolidWorld, x: number, z: number, from: number): number {
    for (let y = from; y >= from - 4; y -= 0.01) {
      if (solids.signedDistance({ x, y, z }) < 0.02) return y
    }
    return -Infinity
  }

  it('loads rocks around the craft far from the pad and drops them behind it', async () => {
    const { rock, top } = tallRock()
    expect(top).toBeGreaterThan(0.12)
    const ground = terrainHeight(rock.x, rock.z, terrainTuning)
    const index = await createWorldObstacles(terrainTuning, rockAssets, roverPlacement, spawnKeepOuts, wideArea)
    const solids = index.solids!
    const streamed = solids as unknown as { rockCellKeys(): string[] }
    expect(streamed.rockCellKeys()).toEqual([])

    const state = createFlightState({ position: { x: rock.x, y: ground + 3, z: rock.z } })
    solids.footGaps(state, terrain)
    const key = `${Math.floor(rock.x / rockCellSize)},${Math.floor(rock.z / rockCellSize)}`
    expect(streamed.rockCellKeys()).toContain(key)
    expect(surfaceAbove(solids, rock.x, rock.z, ground + 2)).toBeGreaterThan(ground + top * 0.5)

    // The same spot with rocks kept to the pad patch is bare ground.
    const bare = await createWorldObstacles(terrainTuning, rockAssets, roverPlacement, spawnKeepOuts, rockPatch)
    bare.solids!.footGaps(state, terrain)
    expect(surfaceAbove(bare.solids!, rock.x, rock.z, ground + 2)).toBeLessThan(ground + 0.05)
    bare.solids!.free()

    const away = createFlightState({ position: { x: rock.x + 300, y: ground + 3, z: rock.z } })
    solids.footGaps(away, terrain)
    expect(streamed.rockCellKeys()).not.toContain(key)
    solids.free()
  })

  it('streams rocks a few at a time, so no single step builds a whole tile of hulls', async () => {
    const index = await createWorldObstacles(terrainTuning, rockAssets, roverPlacement, spawnKeepOuts, wideArea)
    const solids = index.solids!
    const streamed = solids as unknown as { rockCellKeys(): string[] }
    const at = (x: number) => createFlightState({ position: { x, y: terrainHeight(x, site.z, terrainTuning) + 3, z: site.z } })
    solids.footGaps(at(site.x), terrain)
    let known = new Set(streamed.rockCellKeys())
    for (let x = site.x; x < site.x + 70; x += 0.5) {
      solids.footGaps(at(x), terrain)
      const now = streamed.rockCellKeys()
      const added = now.filter((key) => !known.has(key)).length
      expect(added * rockCellSize ** 2).toBeLessThan(64 * 64 / 8)
      // The rocks under the craft are always there.
      expect(now).toContain(`${Math.floor(x / rockCellSize)},${Math.floor(site.z / rockCellSize)}`)
      known = new Set(now)
    }
    solids.free()
  })

  it('builds rocks further out one cell at a time in flight, and those close by at once', async () => {
    const index = await createWorldObstacles(terrainTuning, rockAssets, roverPlacement, spawnKeepOuts, wideArea)
    const solids = index.solids!
    const streamed = solids as unknown as { rockCellKeys(): string[] }
    const fly = (x: number) => {
      const state = createFlightState({ position: { x, y: terrainHeight(x, site.z, terrainTuning) + 6, z: site.z } })
      solids.step(state, flightFixedDt, flightTuning, terrain, 'locked')
      solids.clearance(state, terrain)
      return streamed.rockCellKeys()
    }
    let known = new Set(fly(site.x))
    for (let i = 0; i < 120; i += 1) known = new Set(fly(site.x))
    const speed = 20
    let most = 0
    for (let x = site.x; x < site.x + 60; x += speed * flightFixedDt) {
      const now = fly(x)
      most = Math.max(most, now.filter((key) => !known.has(key)).length)
      for (const dx of [-7, 0, 7]) {
        for (const dz of [-7, 0, 7]) {
          expect(now).toContain(`${Math.floor((x + dx) / rockCellSize)},${Math.floor((site.z + dz) / rockCellSize)}`)
        }
      }
      known = new Set(now)
    }
    expect(most).toBe(1)
    solids.free()
  })

  it('lands on a streamed rock instead of the ground under it', async () => {
    const { rock, top } = tallRock()
    const ground = terrainHeight(rock.x, rock.z, terrainTuning)
    const index = await createWorldObstacles(terrainTuning, rockAssets, roverPlacement, spawnKeepOuts, wideArea)
    let state = createFlightState({
      airborne: true,
      position: { x: rock.x, y: ground + top + 0.6, z: rock.z },
      velocity: { x: 0, y: -0.3, z: 0 },
    })
    const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
    for (let step = 0; step < Math.round(3 / flightFixedDt); step += 1) {
      state = stepFlight(state, zeroFlightInput(), flightFixedDt, config, terrain, index)
    }
    // Something under the craft held it up: the lowest foot is not on bare ground.
    const gaps = index.solids!.footGaps(state, terrain)
    expect(gaps.length).toBe(4)
    expect(state.position.y).toBeGreaterThan(ground + 0.05)
    index.solids!.free()
  })
})
