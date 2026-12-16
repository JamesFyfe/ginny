/** Bearings for the HUD compass. North is -z, east is +x, degrees clockwise from north. */

const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const

/** Which way a bearing points, as one of eight compass points. */
export function compassPoint(degrees: number): string {
  return points[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]
}

/** Bearing in degrees clockwise from north, from (fromX, fromZ) to (toX, toZ). North is -z, east is +x. */
export function bearingTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const deg = (Math.atan2(toX - fromX, -(toZ - fromZ)) * 180) / Math.PI
  return ((deg % 360) + 360) % 360
}
