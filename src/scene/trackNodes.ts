import { Fn, If, abs, attribute, cos, float, log2, max, mix, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { freshTrackFrom } from '../game/siteGround.ts'
import { wisps } from './dustNoise.ts'
import { sharedUniform } from './sharedUniform.ts'

/** Metres of its track the mission's dust devil has left so far (devilTrackMetres). Written by DustDevil.tsx. */
export const freshTrack = sharedUniform(0)
/** Metres behind the devil over which its track comes out. */
const uncovers = 8

/**
 * Dust-devil tracks, laid over the ground's colour. From orbit real ones are dark, thin and
 * crisp: the pale dust is gone and the coarse sand under it shows. The devil spins as it
 * travels, so it leaves overlapping curved strokes, a ragged edge, and here and there a
 * thinner strand that wanders off and back. The vertices carry only where the ground lies on
 * a track (writeTrackFrame in game/siteGround.ts), so all of that can be finer than they are.
 * The one the mission's dust devil leaves is there too, uncovered as it goes.
 */
export const dustDevilTracks = Fn(([ground, footprint]: [Node<'vec3'>, Node<'float'>]) => {
  const color = vec3(ground).toVar()
  const track = attribute<'vec3'>('track', 'vec3')
  const fresh = track.y.sub(freshTrackFrom)
  const strength = track.z.mul(fresh.greaterThan(-1).select(smoothstep(0, uncovers, freshTrack.sub(fresh)), float(1))).toVar()
  If(strength.greaterThan(0.001), () => {
    const across = track.x
    const along = track.y
    // The blur of a pixel this wide. Picked by hand: sampling inside a branch cannot do it itself.
    const noise = (at: Node<'vec2'>, metres: number) => texture(wisps, at.div(metres)).level(log2(footprint.mul(256 / metres).max(1)))
    const p = positionWorld.xz

    // The middle wanders and the width swells and pinches along the way.
    const slow = noise(vec2(along, 17), 170).rg.sub(0.5)
    const quick = noise(vec2(along, 61), 47).rg.sub(0.5)
    const at = across.sub(slow.x.mul(2.6)).sub(quick.x.mul(0.9)).toVar()
    const width = slow.y.mul(1.5).add(quick.y.mul(0.9)).add(0.8).clamp(0.42, 1.3).toVar()

    // Dust left in the lee of ripples and pebbles frays the edge.
    const fray = noise(p, 13).r.sub(0.5).mul(0.9).add(noise(p, 4.7).g.sub(0.5).mul(0.6))
    const inside = abs(at).div(width).add(fray)
    const core = float(1).sub(smoothstep(0.62, 1.05, inside))

    // Curved strokes, bowed the way it went, each a little out of step with the last.
    const close = float(1).sub(smoothstep(0.25, 1.1, footprint))
    const bow = at.div(width)
    const turn = along.add(bow.mul(bow).mul(1.5)).add(bow.mul(0.5)).add(quick.y.mul(9)).add(fray.mul(0.5))
    const stroke = cos(turn.mul(2.9)).mul(0.6).add(cos(turn.mul(1.13)).mul(0.4)).mul(close)
    const swept = core.mul(stroke.mul(0.26).add(0.78))

    // Thinner strands, from smaller whirls beside it.
    const strand = (offset: Node<'float'>, wide: number) => float(1).sub(smoothstep(wide * 0.4, wide, abs(at.sub(offset)).add(fray.mul(0.3))))
    const one = strand(noise(vec2(along, 101), 96).r.sub(0.5).mul(9), 0.34).mul(smoothstep(0.42, 0.6, noise(vec2(along, 131), 83).g))
    const two = strand(noise(vec2(along, 151), 71).g.sub(0.5).mul(7), 0.22).mul(smoothstep(0.5, 0.62, noise(vec2(along, 181), 109).r))
    const shade = max(swept, max(one.mul(0.75), two.mul(0.6))).mul(strength)

    // Some of the lifted dust drops just outside, a little paler than the ground.
    const rim = smoothstep(0.85, 1.25, inside).mul(float(1).sub(smoothstep(1.3, 2.3, inside))).mul(strength)
    const bare = color.mul(vec3(0.34, 0.36, 0.4))
    color.assign(mix(color.mul(rim.mul(0.22).add(1)), bare, shade.mul(1.65).clamp(0, 0.92)))
  })
  return color
})
