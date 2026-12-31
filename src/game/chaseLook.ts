import { dot, type Vec3 } from './vec.ts'

/** Where the chase camera orbits to: yaw from behind the craft, and pitch, radians (FlightWorld.tsx). */
export type ChaseLook = { yaw: number; pitch: number }

/** Radians off level by which the chase view looks fully along the onboard camera. */
const levelBand = 0.35

/**
 * The orbit that has the chase camera look the way the onboard camera did, for leaving it.
 * `look` is the onboard camera's direction and `craftYaw` the craft's yaw; `pan` stands in
 * when it looks straight up or down. `distance` is the orbit's radius and `height` how far
 * the camera sits above what it aims at. Near level it keeps the chase view's usual height:
 * exactly level would put it on the ground behind Ginny.
 */
export function chaseLook(look: { x: number; y: number; z: number }, craftYaw: number, pan: number, distance: number, height: number): ChaseLook {
  const flat = Math.hypot(look.x, look.z)
  const turn = flat > 0.05 ? Math.atan2(-look.x, -look.z) - craftYaw : -pan
  return { yaw: Math.atan2(Math.sin(turn), Math.cos(turn)), pitch: orbitPitch(Math.atan2(-look.y, flat), distance, height) }
}

/** The orbit's pitch for an onboard camera looking `down` below level. */
function orbitPitch(down: number, distance: number, height: number): number {
  const share = Math.min(1, Math.abs(down) / levelBand)
  const drop = Math.asin(Math.min(1, (height * Math.cos(down)) / distance))
  return down - drop * share * share * (3 - 2 * share)
}

/** How far below level the chase camera looks from an orbit clear of the ground. */
function chaseDown(pitch: number, distance: number, height: number): number {
  return Math.atan2(height + distance * Math.sin(pitch), distance * Math.cos(pitch))
}

/**
 * The orbit's pitch once the ground has its say: it lifts a low camera and draws it in, which then
 * looks farther up than `pitch` meant. `downAt` is how far below level the camera really looks at a pitch.
 */
export function heldPitch(pitch: number, distance: number, height: number, downAt: (pitch: number) => number): number {
  const wanted = chaseDown(pitch, distance, height)
  if (Math.abs(downAt(pitch) - wanted) < 1e-3) return pitch
  let [low, high] = [-Math.PI / 2, Math.PI / 2]
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2
    if (downAt(middle) < wanted) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/**
 * The way the onboard camera looks on entering it from the chase view: where that was looking.
 * `look` is the chase camera's direction. The other way about from chaseLook, so going in and out
 * changes nothing: near level the chase view looks down on Ginny from its usual height, and the
 * onboard camera that goes with it is that much nearer level.
 */
export function onboardLook(look: { x: number; y: number; z: number }, distance: number, height: number): { x: number; y: number; z: number } {
  const flat = Math.hypot(look.x, look.z)
  const seen = Math.atan2(-look.y, flat)
  if (flat < 1e-6 || Math.abs(seen) >= levelBand) return look
  let [low, high] = [-levelBand, levelBand]
  for (let i = 0; i < 24; i += 1) {
    const down = (low + high) / 2
    if (chaseDown(orbitPitch(down, distance, height), distance, height) < seen) low = down
    else high = down
  }
  const down = (low + high) / 2
  return { x: (look.x / flat) * Math.cos(down), y: -Math.sin(down), z: (look.z / flat) * Math.cos(down) }
}

/**
 * How much of Ginny's travel the chase camera makes with her, 0..1, before it eases to its place. Behind her
 * it trails, which shows her speed. Beside or ahead of her the same lag would leave it on top of her, looking
 * nowhere, so there it goes along. `out` is from her to the camera's place, `moved` her travel.
 */
export function carriedShare(outX: number, outZ: number, movedX: number, movedZ: number): number {
  const size = Math.hypot(outX, outZ) * Math.hypot(movedX, movedZ)
  if (size < 1e-9) return 1
  const behind = Math.max(0, -(outX * movedX + outZ * movedZ) / size)
  return 1 - behind ** 4
}

/** The gimbal's pan (right of the nose) and tilt (below it), radians, that point the onboard camera along `look` from a craft with these axes. */
export function gimbalToward(look: Vec3, body: { forward: Vec3; right: Vec3; up: Vec3 }): { pan: number; tilt: number } {
  const ahead = dot(look, body.forward)
  const right = dot(look, body.right)
  return { pan: Math.atan2(right, ahead), tilt: Math.atan2(-dot(look, body.up), Math.hypot(ahead, right)) }
}
