import { clamp, cos, dFdx, dFdy, float, floor, Fn, fract, hash, If, length, max, min, mix, smoothstep, uint, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { deepStarLook as deep, milkyWayLook as look } from '../config/sky.ts'
import { starZoom } from './stars.ts'

type Float = Node<'float'>
type Vec3 = Node<'vec3'>

/** Whole numbers for a cell: rows and columns below 2^14, a layer in the bits above. */
const across = 16384
/** The random numbers one star needs, each from its own run of seeds. */
const seeds = [0, 0x3c6ef372, 0x1b873593, 0x5bd1e995, 0x27d4eb2f]

/**
 * The stars too faint for the bare eye that a zoom brings out, so a close look is as full of stars as a
 * wide one. They are worked out per pixel: each layer cuts the sky into small cells with at most
 * one star in each, more of them where the Milky Way is bright, and each closer layer comes in as
 * the zoom passes the last. Always the same stars, always sharp, and nothing at all without a zoom.
 *
 * `along` and `up` are the galaxy's own longitude and latitude, radians, `cloud` the light of the
 * band there (0..1) and `direction` the pixel's direction, for its size.
 */
export function deepStars(along: Float, up: Float, cloud: Vec3, direction: Vec3): Vec3 {
  const pixel = max(length(dFdx(direction)), length(dFdy(direction)))
  const light = cloud.x.add(cloud.y).add(cloud.z).div(3)
  // Half of them take on some of the colour round them.
  const tone = cloud.div(max(max(cloud.x, cloud.y), max(cloud.z, 0.02)))
  return Fn(() => {
    const sum = vec3(0).toVar()
    deep.layers.forEach(({ cellDeg, from }, layer) => {
      If(starZoom.greaterThan(from), () => {
        const cell = (cellDeg * Math.PI) / 180
        const y = up.div(cell)
        const row = floor(y)
        // Fewer cells round toward the galaxy's poles, so they all stay about square.
        const count = floor(cos(row.add(0.5).mul(cell)).max(0.001).mul((2 * Math.PI) / cell)).add(1)
        const x = along.div(2 * Math.PI).add(0.5).mul(count)
        const id = uint(row.add(across / 2)).mul(across).add(uint(floor(x))).add(layer * across * across)
        const [a, b, chance, bright, warm] = seeds.map((seed) => hash(id.add(seed)))
        // Kept off the cell's edges, which would cut it.
        const off = vec2(fract(x).sub(a.mul(0.6).add(0.2)).mul(cos(up)).mul(2 * Math.PI).div(count), fract(y).sub(b.mul(0.6).add(0.2)).mul(cell))
        const radius = min(starZoom.pow(0.3).mul(deep.radius), float(cell * 0.2).div(pixel))
        const disc = clamp(radius.add(0.5).sub(length(off).div(pixel)), 0, 1)
        const share = clamp(light.pow(deep.crowding).mul(deep.crowd).add(deep.open), 0, 0.85)
        const there = smoothstep(0, 0.06, share.sub(chance))
        const strength = min(look.brightest, bright.oneMinus().max(0.001).pow(-look.spread).mul(deep.faintest))
        const tint = mix(mix(vec3(0.66, 0.8, 1), vec3(1, 0.74, 0.46), warm), tone, 0.4)
        sum.addAssign(tint.mul(disc.mul(there).mul(strength).mul(smoothstep(from, from * 2, starZoom))))
      })
    })
    return sum
  })()
}
