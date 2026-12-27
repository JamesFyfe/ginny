/** Where Ginny and the camera behind her start, from the campaign. The scene and the head start on loading both read it. */
import { skyTuning } from '../config/sky.ts'
import { cameraTuning, terrainTuning } from '../config/tuning.ts'
import { createFlightState, type FlightState } from '../game/flight.ts'
import { roverPose, roverSuspensionPose, spawnStart } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { startRocks } from './rockStreamer.ts'
import { startTerrain } from './terrainStreamer.ts'

const groundAt = (x: number, z: number) => terrainHeight(x, z, terrainTuning)

/** Lifted this far over the pad on a restart, so she settles down onto it whatever rocks Percy sits on. */
export const padSpawnLift = 0.25

/**
 * Where the campaign says Ginny is parked: on Percy's deck pad when the last
 * takeoff (or resume) was from it, wherever Percy is now; otherwise the ground
 * spot she left, or the landing pad beside Percy on a new game.
 */
export function craftAtSpawn(): FlightState {
  const live = useCampaign.getState().live
  const body = live.spawn?.padYaw != null ? roverSuspensionPose(roverPose(live.rover), groundAt) : undefined
  const start = spawnStart(live.spawn, groundAt, body)
  const position = body ? { ...start.position, y: start.position.y + padSpawnLift } : start.position
  return createFlightState({ position, yaw: start.yaw })
}

/** The chase camera's place straight behind the craft. */
export function chaseStart({ position, yaw }: Pick<FlightState, 'position' | 'yaw'>) {
  return {
    x: position.x + Math.sin(yaw) * cameraTuning.chaseDistance,
    y: position.y + cameraTuning.chaseHeight,
    z: position.z + Math.cos(yaw) * cameraTuning.chaseDistance,
  }
}

/**
 * Puts the workers onto the ground and rocks round the start before React builds the scene.
 * That holds the main thread for seconds, and the workers can be busy all the while.
 */
export function startGround(): void {
  const eye = chaseStart(craftAtSpawn())
  startTerrain(eye, skyTuning.fogFar)
  startRocks(eye)
}
