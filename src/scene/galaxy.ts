import { MathUtils, Matrix4, Vector3 } from 'three'
import { milkyWayLook } from '../config/sky.ts'
import { starDirection } from './stars.ts'

/** The galaxy's middle and its north pole on the star chart, degrees. */
const middle = starDirection(266.405, -28.936)
const north = starDirection(192.859, 27.128)
/** A quarter of the way round from the middle, toward Cygnus. */
const quarter = starDirection(318.004, 48.33)

/** The galaxy's axes in the stars' own frame (stars.ts): middle, quarter way round, north. */
export const galaxyAxes = new Matrix4().makeBasis(middle, quarter, north)

const half = MathUtils.degToRad(milkyWayLook.halfWidth)

/** The direction, in the stars' frame, of a spot on the picture of the band: 0..1 across from the left and up from the bottom. */
export function galacticDirection(u: number, v: number, out: Vector3): Vector3 {
  const along = (0.5 - u) * 2 * Math.PI
  const up = (v - 0.5) * 2 * half
  return out.set(Math.cos(up) * Math.cos(along), Math.cos(up) * Math.sin(along), Math.sin(up)).applyMatrix4(galaxyAxes)
}

/** The other way about: where on the picture a direction is. */
export function galacticSpot(direction: Vector3): [number, number] {
  const at = direction.clone().applyMatrix4(galaxyAxes.clone().transpose())
  return [0.5 - Math.atan2(at.y, at.x) / (2 * Math.PI), 0.5 + Math.asin(at.z) / (2 * half)]
}
