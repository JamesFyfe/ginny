import { Fn, If, abs, attribute, cross, dot, float, max, mix, normalWorld, positionWorld, sign, sin, smoothstep, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { rutReach, wheelRuts } from '../game/wheelTracks.ts'
import { sharedUniform } from './sharedUniform.ts'

/** Metres along Percy's line that have ruts so far (rutsUntil). */
export const rutsEnd = sharedUniform(0)

/** Look of the ruts: how much light the packed ground keeps, how steep their sides are, and how much is left of an old one. */
const look = { packed: vec3(0.6, 0.6, 0.63), sides: 0.75, tread: 0.13, treadMetres: 0.11, old: 0.72, oldAfter: 1500 } as const

/**
 * Percy's wheel tracks. `soft` is how much loose ground there is to press into, 0..1, and
 * `footprint` the metres a pixel covers. From above they are two thin dark lines, which widen into
 * one faint band as they get finer than a pixel instead of breaking up into dots.
 */
export function wheelTracks(ground: Node<'vec3'>, soft: Node<'float'>, footprint: Node<'float'>) {
  const frame = attribute<'vec3'>('wheels', 'vec3')
  const across = frame.x
  const along = frame.y
  const p = positionWorld
  // Which way is across, on the ground. Outside the branch: derivatives are not allowed in one.
  const dx = p.dFdx()
  const dy = p.dFdy()
  const right = cross(dy, normalWorld)
  const ahead = cross(normalWorld, dx)
  const area = dot(dx, right)
  const sideways = right.mul(across.dFdx()).add(ahead.mul(across.dFdy())).div(mix(float(-1e-6), area, abs(area).greaterThan(1e-9).select(1, 0)))

  const half = wheelRuts.halfWidth
  const blur = footprint.mul(0.7)
  // -1 and 1 at the rut's sides; inner and outer rut alike.
  const u = abs(across).sub(wheelRuts.offset).div(half)
  const made = smoothstep(0, 0.3, rutsEnd.sub(along)).mul(frame.z).mul(soft).mul(abs(across).lessThan(rutReach + 0.5).select(1, 0))
  const age = mix(float(1), look.old, smoothstep(0, look.oldAfter, rutsEnd.sub(along)))
  const shown = made.mul(age)

  const color = Fn(() => {
    const out = vec3(ground).toVar()
    If(shown.greaterThan(0.001), () => {
      // A pixel wider than the rut sees only its share of dark ground.
      const wide = blur.div(half)
      const share = float(1).div(max(1, wide.mul(1.4)))
      const inside = float(1).sub(smoothstep(float(0.82).sub(wide.mul(0.5)).max(0), wide.add(1.12), abs(u))).mul(share)
      // Cleats: bars across the tread, bowed like the real wheels'.
      const close = float(1).sub(smoothstep(0.015, 0.05, footprint))
      const bars = sin(along.add(u.mul(u).mul(0.03)).mul((Math.PI * 2) / look.treadMetres)).mul(look.tread).mul(close)
      // Soil squeezed out beside it stands a little proud, and paler.
      const lip = smoothstep(1, 1.25, abs(u)).mul(float(1).sub(smoothstep(1.3, 2, abs(u)))).mul(float(1).sub(smoothstep(0.1, 0.4, footprint)))
      out.mulAssign(mix(vec3(1), look.packed.mul(bars.add(1)), inside.mul(shown)).add(lip.mul(shown).mul(0.1)))
    })
    return out
  })()

  // The sides fall into the rut: tilt the light there. Downhill is toward the rut's middle.
  const wall = smoothstep(0.55, 0.9, abs(u)).mul(float(1).sub(smoothstep(0.95, 1.3, abs(u)))).mul(float(1).sub(smoothstep(0.06, 0.2, footprint)))
  const slope = sideways.mul(sign(across)).mul(sign(u)).mul(wall.mul(shown).mul(-look.sides))
  return { color, slope }
}
