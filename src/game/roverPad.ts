/**
 * Ginny's landing pad on Percy's rear deck (roverPadTuning): whether she sits on it,
 * where it is in the world, and carrying her with it as Percy drives and turns.
 * Plain data in and out; the rover's pose is its body on the wheels (roverSuspensionPose).
 */

import { roverPadTuning } from '../config/rover.ts'
import { quatInv, quatMul, quatNormalize, quatRotate, quatToEuler, eulerToQuat, type Quat } from './quat.ts'
import { add, sub, type Vec3 } from './vec.ts'

/** Percy's body: the point between its wheels on the ground, and its attitude. */
export type RoverBody = { position: Vec3; orientation: Quat }

type PadTuning = Pick<
  typeof roverPadTuning,
  'x' | 'y' | 'z' | 'halfX' | 'halfZ' | 'edgeMargin' | 'heightBelow' | 'heightAbove'
>

/** A world point in Percy's frame (x right, y up from the wheels' contact, z back). */
export function inRoverFrame(rover: RoverBody, point: Vec3): Vec3 {
  return quatRotate(quatInv(rover.orientation), sub(point, rover.position))
}

/** A point in Percy's frame in the world. */
export function fromRoverFrame(rover: RoverBody, local: Vec3): Vec3 {
  return add(rover.position, quatRotate(rover.orientation, local))
}

/**
 * Ginny's origin (between her feet) is on the pad: over the plate, give or take
 * edgeMargin, and within a few centimetres of its top. Landed or not: callers add that.
 */
export function onRoverPad(rover: RoverBody, craft: Vec3, tuning: PadTuning = roverPadTuning): boolean {
  const local = inRoverFrame(rover, craft)
  return (
    Math.abs(local.x - tuning.x) <= tuning.halfX + tuning.edgeMargin &&
    Math.abs(local.z - tuning.z) <= tuning.halfZ + tuning.edgeMargin &&
    local.y >= tuning.y - tuning.heightBelow &&
    local.y <= tuning.y + tuning.heightAbove
  )
}

/** The middle of the pad's top in the world. */
export function padCentre(rover: RoverBody, tuning: PadTuning = roverPadTuning): Vec3 {
  return fromRoverFrame(rover, { x: tuning.x, y: tuning.y, z: tuning.z })
}

/** Ginny's yaw as seen from Percy: her heading less its own. Saved with a resume point on the pad. */
export function yawOnPad(rover: RoverBody, craftYaw: number): number {
  const roverYaw = quatToEuler(rover.orientation).yaw
  return Math.atan2(Math.sin(craftYaw - roverYaw), Math.cos(craftYaw - roverYaw))
}

/** Where Ginny sits on the pad with `yaw` relative to Percy: on the plate's centre, tilted with the deck. */
export function padSeat(rover: RoverBody, yaw: number, tuning: PadTuning = roverPadTuning): { position: Vec3; orientation: Quat } {
  return {
    position: padCentre(rover, tuning),
    orientation: quatNormalize(quatMul(rover.orientation, eulerToQuat(0, yaw, 0))),
  }
}

/**
 * Moves a body riding on Percy from where it sat at `from` to the same place on Percy
 * at `to`: position and attitude follow the rover rigidly, turns and tilt included.
 */
export function carryWithRover(
  body: { position: Vec3; orientation: Quat },
  from: RoverBody,
  to: RoverBody,
): { position: Vec3; orientation: Quat } {
  const local = inRoverFrame(from, body.position)
  const turn = quatMul(to.orientation, quatInv(from.orientation))
  return {
    position: fromRoverFrame(to, local),
    orientation: quatNormalize(quatMul(turn, body.orientation)),
  }
}
