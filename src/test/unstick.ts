import { afterAll, beforeAll } from 'vitest'
import { rockKeepOuts } from '../config/keepOuts.ts'
import { rockArea, rockAssets } from '../config/rocks.ts'
import { siteRocks } from '../config/sites.ts'
import { flightTuning, roverPlacement, terrainTuning } from '../config/tuning.ts'
import { createFlightState, flightFixedDt, stepFlight, zeroFlightInput, type FlightState } from '../game/flight.ts'
import { createWorldObstacles, type ObstacleIndex } from '../game/obstacles.ts'
import { rockField, rocksInRect } from '../game/rockChunks.ts'
import { rockHeightRatio } from '../game/rocks.ts'
import { roverPoseAt, roverSuspensionPose, type RoverPose, type SpawnPose } from '../game/rover.ts'
import { type RoverBody } from '../game/roverPad.ts'
import { createTerrain, terrainHeight, terrainNormal } from '../game/terrain.ts'
import { createRescue, padMayClose, safeSpawn, stepRescue, type Rescue, type RescueWorld } from '../game/unstick.ts'

/**
 * Ginny can always get away. The real collision world, rocks and Percy included, with
 * the same loop the scene runs: the rescue looks first, then the flight model steps.
 */

export const terrain = createTerrain(terrainTuning)
export const ground = (x: number, z: number) => terrainHeight(x, z, terrainTuning)
export const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }
export const idle = { ...zeroFlightInput(), controlMode: 'assisted' as const }
export const power = { ...idle, collective: 1 }

export let index: ObstacleIndex
export let world: RescueWorld

export function putPercy(pose: RoverPose): RoverBody {
  const body = roverSuspensionPose(pose, ground)
  world.solids.setRover(body.position, body.orientation)
  world.rover = body
  return body
}

export function percyAt(distance: number, padOpen = false): RoverPose {
  const pose = roverPoseAt(distance)
  world.solids.setPadOpen(padOpen)
  putPercy(pose)
  return pose
}

/** Call at the top of a test file: builds the world with its rocks, and frees it after. */
export function withRescueWorld() {
  beforeAll(async () => {
    index = await createWorldObstacles(terrainTuning, rockAssets, roverPlacement, rockKeepOuts, rockArea, siteRocks)
    world = { solids: index.solids!, terrain, rover: { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, padUnlocked: true }
    percyAt(60)
  })
  afterAll(() => index.solids?.free())
}

export type Run = { state: FlightState; rescue: Rescue; moved: string[] }
export const start = (state: FlightState): Run => ({ state, rescue: createRescue(), moved: [] })

/** Plays `seconds`, at the 60 frames a second of the scene. */
export function play(run: Run, input: typeof idle, seconds: number, padOut = false, watched = true): Run {
  let { state, rescue } = run
  const moved = [...run.moved]
  for (let t = 0; t < seconds; t += flightFixedDt * 2) {
    if (watched) {
      world.solids.setPadOpen(padOut && padMayClose(state, world.rover))
      const step = stepRescue(rescue, state, { dt: flightFixedDt * 2, power: input.collective, padOut }, world)
      rescue = step.rescue
      if (step.began) moved.push(step.began.reason)
      if (step.state) {
        state = step.state
        continue
      }
    }
    for (let i = 0; i < 2; i += 1) state = stepFlight(state, input, flightFixedDt, config, terrain, index)
  }
  return { state, rescue, moved }
}

/** Full power until she is well up, wrecked, or out of time. */
export function takeOff(run: Run, seconds = 12): 'away' | 'wrecked' | 'stuck' {
  let now = run
  for (let t = 0; t < seconds; t += 0.25) {
    now = play(now, power, 0.25)
    if (now.state.crashed) return 'wrecked'
    const up = now.state.position.y - Math.max(run.state.position.y, now.rescue.at?.y ?? -Infinity)
    if (now.state.airborne && !now.state.touching && up > 1) return 'away'
  }
  return 'stuck'
}

export const getsAway = (run: Run) => takeOff(run) === 'away'

/** The same, but a wreck on the way up is a crash like any other: she restarts from where she lifted off, and gets away then. */
export function getsAwayInTheEnd(run: Run): boolean {
  const { x, y, z } = run.state.position
  const first = takeOff(run)
  return first === 'away' || (first === 'wrecked' && getsAway(spawned({ x, y, z, yaw: run.state.yaw }).run))
}

export const spawned = (spawn: SpawnPose | null, skip = 0) => {
  const spot = safeSpawn(spawn, world, skip)
  const lift = spot.how === 'pad' ? 0.25 : 0
  return { spot, run: start(createFlightState({ position: { ...spot.position, y: spot.position.y + lift }, yaw: spot.yaw })) }
}

/** A point in Percy's frame: x to its right, z behind it. */
export function beside(pose: RoverPose, x: number, z: number) {
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  return { x: pose.x + x * cos + z * sin, z: pose.z - x * sin + z * cos }
}

export function boulder() {
  const at = { x: -720, z: -1180 }
  const field = rockField(terrainTuning, rockAssets, rockKeepOuts, rockArea)
  const top = (rock: { asset: number; scale: number; sink: number }) =>
    rockAssets[rock.asset].radius * rock.scale * rockHeightRatio[rockAssets[rock.asset].role] - rock.sink
  return rocksInRect(field, { minX: at.x - 90, maxX: at.x + 90, minZ: at.z - 90, maxZ: at.z + 90 })
    .filter((rock) => ['stone', 'boulder'].includes(rockAssets[rock.asset].role))
    .sort((a, b) => top(b) - top(a))[0]
}

/** A slope steeper than she can lift off, on the canyon's or crater's sides. */
export function steepPlace(degrees: number) {
  const wanted = Math.cos((degrees * Math.PI) / 180)
  for (let x = -1900; x < -700; x += 7) {
    for (let z = -1100; z < 0; z += 7) {
      const even = (dx: number, dz: number) => Math.abs(terrainNormal(x + dx, z + dz, terrainTuning).y - wanted) < 0.02
      if (even(0, 0) && even(1.5, 0) && even(-1.5, 0) && even(0, 1.5) && even(0, -1.5)) return { x, z }
    }
  }
  throw new Error('no slope found')
}
