import { Vector4 } from 'three'
import { Fn, If, abs, cos, float, length, log2, max, mix, positionWorld, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { markLook } from '../config/flightRecord.ts'
import { feet } from '../game/craft.ts'
import { wisps } from './dustNoise.ts'
import { sharedUniform } from './sharedUniform.ts'

/** The marks nearest the camera: where (x, z), her heading, and how far they have come out, 0..1. Written by LandingMarks.tsx. */
export const drawnMarks = Array.from({ length: markLook.drawn }, () => sharedUniform(new Vector4()))

/** Her feet stand on a square, so one distance serves all four. */
const stance = feet.reduce((sum, foot) => sum + Math.abs(foot.at.x) + Math.abs(foot.at.z), 0) / (feet.length * 2)

/**
 * Where Ginny has stood: four small footprints, and round them the ground the rotors swept, darker
 * with the pale dust gone, in streaks running outward. `soft` is how much loose ground there is, 0..1,
 * and `footprint` the metres a pixel covers.
 */
export function landingMarks(ground: Node<'vec3'>, soft: Node<'float'>, footprint: Node<'float'>): Node<'vec3'> {
  return Fn(() => {
    const color = vec3(ground).toVar()
    for (const mark of drawnMarks) {
      const from = positionWorld.xz.sub(mark.xy).toVar()
      const out = length(from).toVar()
      If(mark.w.greaterThan(0.001).and(out.lessThan(markLook.swept)), () => {
        const shown = mark.w.mul(soft)
        // Streaks: the noise is read along the way out, so it stretches from the middle. Its level is picked here, since a branch has no slope to pick one from.
        const level = log2(footprint.mul(256 / 3).max(1))
        const way = from.div(out.max(0.05))
        const streak = texture(wisps, way.mul(0.21).add(from.mul(0.04)).add(mark.xy.mul(0.013))).level(level).r
        const edge = out.div(markLook.swept).add(streak.sub(0.5).mul(0.9))
        const swept = float(1).sub(smoothstep(0.35, 0.95, edge)).mul(float(1).sub(smoothstep(0.85, 1, out.div(markLook.swept))))
        color.mulAssign(float(1).sub(swept.mul(markLook.sweptDark).mul(shown)))

        // Turned to her own axes, and folded onto one foot.
        const turnCos = cos(mark.z)
        const turnSin = sin(mark.z)
        const own = vec2(from.x.mul(turnCos).sub(from.y.mul(turnSin)), from.x.mul(turnSin).add(from.y.mul(turnCos)))
        const step = length(abs(own).sub(stance)).div(markLook.foot).toVar()
        // Finer than a pixel, a print is a fainter, wider spot.
        const blur = footprint.div(markLook.foot).mul(0.7).toVar()
        const share = float(1).div(max(1, blur.mul(blur)))
        const pressed = float(1).sub(smoothstep(float(0.8).sub(blur.mul(0.5)).max(0), blur.add(1.1), step)).mul(share)
        const lip = smoothstep(1, 1.25, step).mul(float(1).sub(smoothstep(1.3, 1.9, step))).mul(share)
        color.mulAssign(mix(vec3(1), vec3(1 - markLook.footDark), pressed.mul(shown)).add(lip.mul(shown).mul(0.14)))
      })
    }
    return color
  })() as unknown as Node<'vec3'>
}
