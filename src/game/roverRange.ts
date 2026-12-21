import { terrainTuning } from '../config/tuning.ts'
import { inCanyon } from './map.ts'
import { hiddenByGround } from './mission.ts'
import { terrainHeight } from './terrain.ts'

/** A longer-range antenna cannot see through the walls of Inlet Vallis. */
export function roverRange(position: { x: number; y: number; z: number }, rover: { x: number; z: number }) {
  const horizontal = Math.hypot(position.x - rover.x, position.z - rover.z)
  const ground = terrainHeight(rover.x, rover.z, terrainTuning)
  const shadow = terrainTuning.map && inCanyon(position, terrainTuning.map) &&
    hiddenByGround(position, { ...rover, y: ground + 2 }, 0)
  return { radio: shadow ? Infinity : Math.hypot(horizontal, position.y - ground), horizontal }
}
