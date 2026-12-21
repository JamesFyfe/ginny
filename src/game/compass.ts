/** Bearings for the HUD compass. North is -z, east is +x, degrees clockwise from north. */

const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const

/** Wrap a heading or bearing into 0..360. */
export function wrapDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

/** Which way a bearing points, as one of eight compass points. */
export function compassPoint(degrees: number): string {
  return points[Math.round(wrapDegrees(degrees) / 45) % 8]
}

/** Bearing in degrees clockwise from north, from (fromX, fromZ) to (toX, toZ). North is -z, east is +x. */
export function bearingTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return wrapDegrees((Math.atan2(toX - fromX, -(toZ - fromZ)) * 180) / Math.PI)
}

/** Heading of a world look vector on the ground plane. North is -z, east is +x. */
export function headingFromLook(lookX: number, lookZ: number): number {
  return wrapDegrees((Math.atan2(lookX, -lookZ) * 180) / Math.PI)
}

/** Ginny's yaw (radians, 0 facing north, clockwise negative) as a compass heading. */
export function headingFromYaw(yaw: number): number {
  return wrapDegrees((-yaw * 180) / Math.PI)
}
