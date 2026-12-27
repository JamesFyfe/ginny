import { Vector2 } from 'three'
import { Fn, If, cameraPosition, dot, float, max, mix, normalWorldGeometry, positionWorld, smoothstep, texture, vec2, vec3, vertexColor } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { stormLook } from '../config/storm.ts'
import { wisps } from './dustNoise.ts'
import { sharedUniform } from './sharedUniform.ts'

/**
 * Dust on the move, shared by the haze (skyNodes.ts), the ground (terrainMaterial.ts) and
 * the dust near the camera (blownDust.ts). DustStorm.tsx writes it each frame.
 */
export const dustUniforms = {
  /** Horizontal unit vector the dust blows along. Only turned while no dust is up. */
  toward: sharedUniform(new Vector2(0, 1)),
  /** Metres it has blown, wrapped at `dustRunWrap`. */
  run: sharedUniform(0),
  /** 0..1 sand swept along the ground, by a gust or a storm. */
  blow: sharedUniform(0),
  /** 0..1 dust a gust has lifted off the ground. */
  gust: sharedUniform(0),
  /** 0..1 dust in the air: a storm's. */
  haze: sharedUniform(0),
  /** What a storm leaves of the light on it (airLight.ts). */
  light: sharedUniform(1),
}

/** Every pattern below repeats a whole number of times in this many metres downwind. */
export const dustRunWrap = 2520

const u = dustUniforms

/** A world point across the wind and down it, with the dust standing still, m. */
function blown(p: Node<'vec3'>): Node<'vec2'> {
  return vec2(p.x.mul(u.toward.y).sub(p.z.mul(u.toward.x)), dot(p.xz, u.toward).sub(u.run))
}

/** 1 near the camera, 0 out where moving dust would read as a pattern sliding over the ground. */
function nearby(): Node<'float'> {
  const { from, to } = stormLook.groundReach
  return float(1).sub(smoothstep(from, to, positionWorld.distance(cameraPosition)))
}

/**
 * How thick the dust in the air is toward the shaded point, round 1: clouds of it blow through, in a
 * storm or a gust. A gust's haze is too thin to hide far ground, so out there it is even.
 */
export const hazePatches = Fn(() => {
  const thick = float(1).toVar()
  If(max(u.haze, u.gust).greaterThan(0.001), () => {
    const p = blown(positionWorld).add(vec2(positionWorld.y.mul(1.7), positionWorld.y.mul(0.8)))
    const big = texture(wisps, p.div(vec2(280, 420))).r
    const small = texture(wisps, p.div(vec2(70, 126))).g
    const patch = smoothstep(0.32, 0.68, big.mul(0.62).add(small.mul(0.38)))
    thick.assign(mix(float(1), patch.mul(1.25).add(0.45), max(u.haze, u.gust.mul(nearby()))))
  })
  return thick
})

/** Snaking streamers of sand racing over the ground near the camera, laid over its colour. */
export const sandStreamers = Fn(([ground]: [Node<'vec3'>]) => {
  const color = vec3(ground).toVar()
  If(u.blow.greaterThan(0.001), () => {
    const p = blown(positionWorld)
    // Slow bends make them snake; broad patches keep them from covering the ground evenly.
    const bend = texture(wisps, p.div(vec2(210, 315))).rg.sub(0.5)
    const at = p.add(vec2(bend.x.mul(34), 0))
    const long = texture(wisps, at.div(vec2(26, 180))).r
    const fine = texture(wisps, at.div(vec2(8, 72))).g
    const stream = smoothstep(0.44, 0.66, long.mul(0.6).add(fine.mul(0.4)).add(bend.y.mul(0.35)))
    // The material multiplies its colour by the vertex colour: divide that out, so the sand is the same pale tan everywhere.
    const sand = vec3(0.42, 0.272, 0.172).div(vertexColor().xyz.max(0.03))
    // It runs over open ground; on a steep side little of it holds, and the pattern would smear down the face.
    const level = smoothstep(0.8, 0.96, normalWorldGeometry.y).mul(0.92).add(0.08)
    color.assign(mix(color, sand, stream.mul(level).mul(nearby()).mul(u.blow).mul(0.8)))
  })
  return color
})
