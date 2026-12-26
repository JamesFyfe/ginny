/**
 * Where Percy's tools work on Ginny while an upgrade is fitted, in Ginny's frame (metres
 * from her feet, x right, y up, z back). The arm always works on the side she turns to
 * Percy, so neither tool reaches through her; a part that belongs elsewhere goes round.
 */
import { installTuning, type InstallArea } from '../config/rover.ts'
import { feet } from './craft.ts'
import type { Vec3 } from './vec.ts'

const tuning = installTuning.work

/** Level unit direction, or straight ahead of her with none to go by. */
function level(direction: Vec3): Vec3 {
  const length = Math.hypot(direction.x, direction.z)
  return length > 1e-6 ? { x: direction.x / length, y: 0, z: direction.z / length } : { x: 0, y: 0, z: -1 }
}

/** Whether `seat` is on the wall that faces Percy square enough to work on from there. */
function facingWall(seat: Vec3, d: Vec3): boolean {
  if (Math.max(Math.abs(seat.x), Math.abs(seat.z)) < tuning.wall.half * 0.7) return false
  const across = Math.abs(seat.x) > Math.abs(seat.z) ? Math.sign(seat.x) * d.x : Math.sign(seat.z) * d.z
  return across > tuning.wall.facing
}

/**
 * Where the gripper brings the part to and holds it. `seat` is the middle of the part once it
 * is on, `toward` the way from her to Percy's shoulder, and `share` how far through the
 * install is: on the legs it does one of the two nearest, then the other.
 */
export function installHold(area: InstallArea, seat: Vec3 | null, toward: Vec3, share: number): Vec3 {
  const d = level(toward)
  if (area === 'legs') {
    const near = feet.map(({ at }) => at).sort((p, q) => q.x * d.x + q.z * d.z - (p.x * d.x + p.z * d.z))
    const foot = near[share < tuning.legSwitch ? 0 : 1]
    const { along, hipShare, hipHeight } = tuning.leg
    const out = hipShare + (1 - hipShare) * along
    return { x: foot.x * out, y: hipHeight * (1 - along), z: foot.z * out }
  }
  if (area === 'rotors') return { x: d.x * tuning.hubReach, y: tuning.hubHeight, z: d.z * tuning.hubReach }
  if (area === 'panel') {
    // Over the panel's near half, or over the part if it is nearer still.
    const lead = seat ? seat.x * d.x + seat.z * d.z : 0
    const at = seat && lead > 0 ? seat : { x: d.x * tuning.panelReach, z: d.z * tuning.panelReach }
    // A tall part is held by its middle, so its foot clears the panel.
    return { x: at.x, y: Math.max(tuning.panelHeight, seat?.y ?? 0), z: at.z }
  }
  // Just off the wall that faces Percy: at the part if it is on that wall, else in the middle of it.
  const y = Math.min(tuning.wall.top, Math.max(tuning.wall.bottom, seat?.y ?? tuning.wall.middle))
  const facing = seat != null && facingWall(seat, d)
  const from = facing && seat ? seat : { x: 0, z: 0 }
  let out = 0
  while (Math.max(Math.abs(from.x + d.x * out), Math.abs(from.z + d.z * out)) < tuning.wall.half + tuning.wall.clear) out += 0.004
  return { x: from.x + d.x * out, y, z: from.z + d.z * out }
}

/** The way from `from`, where the gripper has it, to `to`, its place on her: round the body, under the belly or over the panel. */
export function partPath(area: InstallArea, from: Vec3, to: Vec3, share: number): Vec3 {
  const mix = (a: number, b: number) => a + (b - a) * share
  const bump = Math.sin(Math.PI * share)
  const straight = { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) }
  if (area === 'panel') return { ...straight, y: straight.y + bump * tuning.lift }
  const { bottom, top, half } = tuning.wall
  if (to.y < bottom) return { ...straight, y: straight.y - bump * tuning.lift }
  if (to.y > top) return { ...straight, y: straight.y + bump * tuning.lift }
  const radius = Math.hypot(to.x, to.z)
  if (radius < half * 0.7) return straight
  const start = Math.atan2(from.x, from.z)
  const turn = Math.atan2(Math.sin(Math.atan2(to.x, to.z) - start), Math.cos(Math.atan2(to.x, to.z) - start))
  // Going round a corner it stands further off, so it clears her.
  const r = mix(Math.hypot(from.x, from.z), radius) + bump * tuning.corner * Math.min(1, Math.abs(turn))
  return { x: Math.sin(start + turn * share) * r, y: straight.y, z: Math.cos(start + turn * share) * r }
}

/** Where the torch works on its round `beat`, across from the gripper and up from it: always on its own side of the part. */
export function weldSpot(beat: number): { side: number; up: number; ahead: number } {
  const { spots } = installTuning
  return spots[((Math.floor(beat) % spots.length) + spots.length) % spots.length]
}
