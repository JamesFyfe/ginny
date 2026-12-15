import { describe, expect, it } from 'vitest'
import { Euler, Quaternion } from 'three'
import { rockAssets } from '../config/rocks.ts'
import { flightTuning, roverPlacement, terrainTuning } from '../config/tuning.ts'
import { createFlightState, flightFixedDt, simulateFlight, stepFlight, zeroFlightInput } from './flight.ts'
import { indexObstacles } from './obstacles.ts'
import { createMeshSolids, createPrimitiveSolids, loadCollisionLibrary } from './physics.ts'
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
